import logging
import os
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import SQLAlchemyError

from app.ai import AIConfigurationError, AIProviderError
from app.ml import FeatureContractError, ModelUnavailableError
from app.schemas import (
    HealthResponse,
    WorkOrderInvestigationResponse,
    WorkOrderListResponse,
    WorkOrderSummaryResponse,
    WorkOrderRiskResponse,
    WorkOrderAIInvestigationResponse,
)
from app.services.work_orders import WorkOrderService, get_work_order_service


logger = logging.getLogger(__name__)


app = FastAPI(title="AtlasOps API")
frontend_origin = os.getenv("FRONTEND_ORIGIN", "http://localhost:3001")
allowed_frontend_origins = list(
    dict.fromkeys([frontend_origin, "http://localhost:3001", "http://localhost:3000"])
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_frontend_origins,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(status="ok", service="atlasops-api")


@app.get("/api/v1/work-orders", response_model=WorkOrderListResponse)
def list_work_orders(
    status_filter: Annotated[
        Literal["planned", "scheduled", "in_progress", "completed", "cancelled"] | None,
        Query(alias="status"),
    ] = None,
    priority: Literal["low", "normal", "high", "urgent"] | None = None,
    work_type: Literal["inspection", "preventive", "corrective", "emergency"] | None = None,
    significant_cost_overrun: bool | None = None,
    material_shortage_flag: bool | None = None,
    asset_condition: Literal["good", "fair", "poor"] | None = None,
    crew_experience_level: Literal["developing", "experienced", "expert"] | None = None,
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


@app.post(
    "/api/v1/work-orders/{work_order_id}/ai-investigation",
    response_model=WorkOrderAIInvestigationResponse,
)
def create_ai_investigation(
    work_order_id: str,
    service: WorkOrderService = Depends(get_work_order_service),
) -> WorkOrderAIInvestigationResponse:
    try:
        investigation = service.get_ai_investigation(work_order_id)
    except AIConfigurationError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI investigation is not configured",
        ) from None
    except (AIProviderError, ModelUnavailableError, FeatureContractError, SQLAlchemyError):
        logger.error("AI investigation failed for a work order")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI investigation is temporarily unavailable",
        ) from None
    if investigation is None:
        raise HTTPException(status_code=404, detail="Work order not found")
    return investigation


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
