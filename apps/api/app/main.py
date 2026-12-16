import logging
import os
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from decimal import Decimal
from threading import Lock
from time import monotonic
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import SQLAlchemyError

from app.ai import AIConfigurationError, AIProviderError
from app.config import get_readiness, log_startup_configuration
from app.db import get_engine
from app.evals import get_eval_summary
from app.ml import FeatureContractError, ModelUnavailableError
from app.schemas import (
    AIInvestigationEventResponse,
    ActionDecisionRequest,
    ActionExecutionResponse,
    EvalSummaryResponse,
    ActionProposalCreate,
    ActionProposalResponse,
    HealthResponse,
    ReadinessResponse,
    WorkOrderInvestigationResponse,
    WorkOrderListResponse,
    WorkOrderSummaryResponse,
    WorkOrderRiskResponse,
    WorkOrderTrackingResponse,
    WorkOrderAIInvestigationResponse,
    ChangeOrderResponse,
    ProjectDetailResponse,
    ProjectListResponse,
    SubcontractorSummaryResponse,
)
from app.repositories.projects import ProjectRepository
from app.repositories.observability import AIInvestigationEventRepository
from app.services.actions import (
    ActionProposalNotFoundError,
    ActionProposalService,
    InvalidActionTransitionError,
    WorkOrderNotFoundError,
    get_action_proposal_service,
)
from app.services.executions import (
    ActionExecutionService,
    ActionNotApprovedError,
    DuplicateExecutionError,
    ExecutionActionNotFoundError,
    UnsupportedExecutableActionError,
    get_action_execution_service,
)
from app.services.work_orders import WorkOrderService, get_work_order_service


logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    log_startup_configuration()
    yield


app = FastAPI(title="AtlasOps API", lifespan=lifespan)
configured_origins = os.getenv(
    "CORS_ALLOWED_ORIGINS", os.getenv("FRONTEND_ORIGIN", "http://localhost:3001")
)
allowed_frontend_origins = list(
    dict.fromkeys(
        origin.strip()
        for origin in configured_origins.split(",")
        if origin.strip()
    )
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_frontend_origins,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

_ai_request_times: defaultdict[str, deque[float]] = defaultdict(deque)
_ai_rate_limit_lock = Lock()


def _enforce_ai_rate_limit(request: Request) -> None:
    try:
        limit = int(os.getenv("AI_INVESTIGATION_RATE_LIMIT_PER_HOUR", "0"))
    except ValueError:
        limit = 0
    if limit <= 0:
        return

    forwarded_for = request.headers.get("x-forwarded-for", "")
    client_key = forwarded_for.split(",", 1)[0].strip()
    if not client_key:
        client_key = request.client.host if request.client else "unknown"
    cutoff = monotonic() - 3600
    with _ai_rate_limit_lock:
        request_times = _ai_request_times[client_key]
        while request_times and request_times[0] <= cutoff:
            request_times.popleft()
        if len(request_times) >= limit:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="AI investigation request limit reached; try again later",
                headers={"Retry-After": "3600"},
            )
        request_times.append(monotonic())


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(status="ok", service="atlasops-api")


@app.get("/ready", response_model=ReadinessResponse)
def readiness(response: Response) -> ReadinessResponse:
    result = get_readiness()
    if result["status"] == "not_ready":
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return ReadinessResponse.model_validate(result)


@app.get("/api/v1/evals/summary", response_model=EvalSummaryResponse)
def eval_summary() -> EvalSummaryResponse:
    try:
        return get_eval_summary()
    except (OSError, ValueError, KeyError):
        raise HTTPException(
            status_code=503, detail="Evaluation summary is temporarily unavailable"
        ) from None


def get_observability_repository() -> AIInvestigationEventRepository:
    return AIInvestigationEventRepository(get_engine())


@app.get(
    "/api/v1/ai-investigations/{investigation_id}/observability",
    response_model=AIInvestigationEventResponse,
)
def get_ai_investigation_observability(
    investigation_id: str,
    repository: AIInvestigationEventRepository = Depends(
        get_observability_repository
    ),
) -> AIInvestigationEventResponse:
    try:
        record = repository.get(investigation_id)
    except SQLAlchemyError:
        raise HTTPException(
            status_code=503,
            detail="Investigation observability is temporarily unavailable",
        ) from None
    if record is None:
        raise HTTPException(status_code=404, detail="Investigation not found")
    return AIInvestigationEventResponse.model_validate(record)


@app.post(
    "/api/v1/work-orders/{work_order_id}/actions",
    response_model=ActionProposalResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_action_proposal(
    work_order_id: str,
    proposal: ActionProposalCreate,
    service: ActionProposalService = Depends(get_action_proposal_service),
) -> ActionProposalResponse:
    try:
        return service.create(work_order_id, proposal)
    except WorkOrderNotFoundError:
        raise HTTPException(status_code=404, detail="Work order not found") from None
    except SQLAlchemyError:
        raise HTTPException(status_code=503, detail="Action proposals are temporarily unavailable") from None


@app.get(
    "/api/v1/work-orders/{work_order_id}/actions",
    response_model=list[ActionProposalResponse],
)
def list_action_proposals(
    work_order_id: str,
    service: ActionProposalService = Depends(get_action_proposal_service),
) -> list[ActionProposalResponse]:
    try:
        return service.list(work_order_id)
    except SQLAlchemyError:
        raise HTTPException(status_code=503, detail="Action proposals are temporarily unavailable") from None


def _decide_action(
    action_id: str, decision: Literal["approved", "rejected"],
    request: ActionDecisionRequest, service: ActionProposalService,
) -> ActionProposalResponse:
    try:
        return service.decide(action_id, decision, request)
    except ActionProposalNotFoundError:
        raise HTTPException(status_code=404, detail="Action proposal not found") from None
    except InvalidActionTransitionError:
        raise HTTPException(status_code=409, detail="Action proposal has already been reviewed") from None
    except SQLAlchemyError:
        raise HTTPException(status_code=503, detail="Action proposals are temporarily unavailable") from None


@app.post("/api/v1/actions/{action_id}/approve", response_model=ActionProposalResponse)
def approve_action(
    action_id: str, request: ActionDecisionRequest,
    service: ActionProposalService = Depends(get_action_proposal_service),
) -> ActionProposalResponse:
    return _decide_action(action_id, "approved", request, service)


@app.post("/api/v1/actions/{action_id}/reject", response_model=ActionProposalResponse)
def reject_action(
    action_id: str, request: ActionDecisionRequest,
    service: ActionProposalService = Depends(get_action_proposal_service),
) -> ActionProposalResponse:
    return _decide_action(action_id, "rejected", request, service)


@app.post(
    "/api/v1/actions/{action_id}/execute",
    response_model=ActionExecutionResponse,
)
def execute_action(
    action_id: str,
    service: ActionExecutionService = Depends(get_action_execution_service),
) -> ActionExecutionResponse:
    try:
        return service.execute(action_id)
    except ExecutionActionNotFoundError:
        raise HTTPException(status_code=404, detail="Action proposal not found") from None
    except ActionNotApprovedError:
        raise HTTPException(status_code=409, detail="Action proposal is not approved") from None
    except UnsupportedExecutableActionError:
        raise HTTPException(status_code=409, detail="Action type is not executable") from None
    except DuplicateExecutionError:
        raise HTTPException(status_code=409, detail="Action has already been executed") from None
    except SQLAlchemyError:
        raise HTTPException(status_code=503, detail="Action execution is temporarily unavailable") from None


@app.get("/api/v1/work-orders", response_model=WorkOrderListResponse)
def list_work_orders(
    status_filter: Annotated[
        Literal["planned", "scheduled", "in_progress", "completed", "cancelled"] | None,
        Query(alias="status"),
    ] = None,
    priority: Literal["low", "normal", "high", "urgent"] | None = None,
    work_type: Literal["punch_list", "base_scope", "rework", "change_order"] | None = None,
    significant_cost_overrun: bool | None = None,
    material_shortage_flag: bool | None = None,
    asset_condition: Literal["good", "fair", "poor"] | None = None,
    crew_experience_level: Literal["developing", "experienced", "expert"] | None = None,
    region: str | None = Query(default=None, min_length=1, max_length=80),
    min_cost_variance_pct: Decimal | None = None,
    sort_by: Literal[
        "cost_variance_pct", "actual_cost", "estimated_cost", "work_order_id"
    ] = "cost_variance_pct",
    sort_order: Literal["asc", "desc"] = "desc",
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 25,
    service: WorkOrderService = Depends(get_work_order_service),
) -> WorkOrderListResponse:
    filters = {
        "status": status_filter,
        "priority": priority,
        "work_type": work_type,
        "significant_cost_overrun": significant_cost_overrun,
        "material_shortage_flag": material_shortage_flag,
        "asset_condition": asset_condition,
        "crew_experience_level": crew_experience_level,
        "region": region,
        "min_cost_variance_pct": min_cost_variance_pct,
    }
    try:
        return service.list_work_orders(
            filters=filters,
            sort_by=sort_by,
            sort_order=sort_order,
            page=page,
            page_size=page_size,
        )
    except (RuntimeError, SQLAlchemyError):
        logger.error("Database request failed while listing work orders")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Work order data is temporarily unavailable",
        ) from None


@app.get("/api/v1/work-orders/summary", response_model=WorkOrderSummaryResponse)
def get_work_order_summary(
    service: WorkOrderService = Depends(get_work_order_service),
) -> WorkOrderSummaryResponse:
    try:
        return service.get_summary()
    except (RuntimeError, SQLAlchemyError):
        logger.error("Database request failed while summarizing work orders")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Work order summary is temporarily unavailable",
        ) from None


@app.get(
    "/api/v1/work-orders/{work_order_id}/risk",
    response_model=WorkOrderRiskResponse,
)
def get_work_order_risk(
    work_order_id: str,
    service: WorkOrderService = Depends(get_work_order_service),
) -> WorkOrderRiskResponse:
    try:
        risk = service.get_risk(work_order_id)
    except (ModelUnavailableError, FeatureContractError, ValueError, SQLAlchemyError):
        logger.error("Risk prediction failed for a work order")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Risk prediction is temporarily unavailable",
        ) from None
    if risk is None:
        raise HTTPException(status_code=404, detail="Work order not found")
    return risk


@app.get(
    "/api/v1/work-orders/{work_order_id}/tracking",
    response_model=WorkOrderTrackingResponse,
)
def get_work_order_tracking(
    work_order_id: str,
    service: WorkOrderService = Depends(get_work_order_service),
) -> WorkOrderTrackingResponse:
    try:
        tracking = service.get_tracking(work_order_id)
    except (RuntimeError, SQLAlchemyError):
        logger.error("Database request failed while loading work-order tracking")
        raise HTTPException(status_code=503, detail="Work order tracking is temporarily unavailable") from None
    if tracking is None:
        raise HTTPException(status_code=404, detail="Work order not found")
    return tracking


@app.post(
    "/api/v1/work-orders/{work_order_id}/ai-investigation",
    response_model=WorkOrderAIInvestigationResponse,
)
def create_ai_investigation(
    work_order_id: str,
    request: Request,
    service: WorkOrderService = Depends(get_work_order_service),
) -> WorkOrderAIInvestigationResponse:
    _enforce_ai_rate_limit(request)
    try:
        investigation = service.get_ai_investigation(work_order_id)
    except AIConfigurationError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI investigation is not configured",
            headers=_investigation_headers(error),
        ) from None
    except (AIProviderError, ModelUnavailableError, FeatureContractError, SQLAlchemyError) as error:
        logger.error("AI investigation failed for a work order")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI investigation is temporarily unavailable",
            headers=_investigation_headers(error),
        ) from None
    if investigation is None:
        raise HTTPException(status_code=404, detail="Work order not found")
    return investigation


def _investigation_headers(error: Exception) -> dict[str, str] | None:
    investigation_id = getattr(error, "investigation_id", None)
    return {"X-Investigation-ID": investigation_id} if investigation_id else None


@app.get(
    "/api/v1/work-orders/{work_order_id}/investigation",
    response_model=WorkOrderInvestigationResponse,
)
def get_work_order_investigation(
    work_order_id: str,
    service: WorkOrderService = Depends(get_work_order_service),
) -> WorkOrderInvestigationResponse:
    try:
        investigation = service.get_investigation(work_order_id)
    except (RuntimeError, SQLAlchemyError):
        logger.error("Database request failed while retrieving a work order")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Investigation data is temporarily unavailable",
        ) from None

    if investigation is None:
        raise HTTPException(status_code=404, detail="Work order not found")

    return investigation


def get_project_repository() -> ProjectRepository:
    return ProjectRepository(get_engine())


def _unavailable(what: str) -> HTTPException:
    logger.error("Database request failed while reading %s", what)
    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail=f"{what.capitalize()} data is temporarily unavailable",
    )


@app.get(
    "/api/v1/work-orders/{work_order_id}/change-orders",
    response_model=list[ChangeOrderResponse],
)
def list_work_order_change_orders(
    work_order_id: str,
    service: WorkOrderService = Depends(get_work_order_service),
) -> list[ChangeOrderResponse]:
    try:
        change_orders = service.list_change_orders(work_order_id)
    except (RuntimeError, SQLAlchemyError):
        raise _unavailable("change order") from None
    if change_orders is None:
        raise HTTPException(status_code=404, detail="Work order not found")
    return change_orders


@app.get("/api/v1/projects", response_model=ProjectListResponse)
def list_projects(
    repository: ProjectRepository = Depends(get_project_repository),
) -> ProjectListResponse:
    try:
        items = repository.list_projects()
    except (RuntimeError, SQLAlchemyError):
        raise _unavailable("project") from None
    total = lambda key: sum((Decimal(str(item[key])) for item in items), Decimal("0"))  # noqa: E731
    return ProjectListResponse(
        items=items,
        totals={
            "project_count": len(items),
            **{key: total(key) for key in (
                "original_budget", "approved_change_order_amount", "pending_change_order_amount",
                "revised_budget", "actual_cost_to_date", "forecast_final_cost", "forecast_variance",
            )},
        },
    )


@app.get("/api/v1/projects/{project_id}", response_model=ProjectDetailResponse)
def get_project(
    project_id: str,
    repository: ProjectRepository = Depends(get_project_repository),
) -> ProjectDetailResponse:
    try:
        project = repository.get_project(project_id)
        if project is None:
            raise HTTPException(status_code=404, detail="Project not found")
        return ProjectDetailResponse(
            project=project,
            change_orders_by_reason=repository.change_orders_by_reason(project_id),
            recent_change_orders=repository.recent_change_orders(project_id),
        )
    except (RuntimeError, SQLAlchemyError):
        raise _unavailable("project") from None


@app.get("/api/v1/subcontractors/summary", response_model=SubcontractorSummaryResponse)
def get_subcontractor_summary(
    repository: ProjectRepository = Depends(get_project_repository),
) -> SubcontractorSummaryResponse:
    try:
        return SubcontractorSummaryResponse(items=repository.subcontractor_summary())
    except (RuntimeError, SQLAlchemyError):
        raise _unavailable("subcontractor") from None
