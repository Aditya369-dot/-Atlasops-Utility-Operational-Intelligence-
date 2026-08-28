from datetime import datetime
from decimal import Decimal

from typing import Literal

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: str
    service: str


class ReadinessResponse(BaseModel):
    status: Literal["ready", "degraded", "not_ready"]
    core_app: Literal["available", "unavailable"]
    database: Literal["ok", "unavailable"]
    ml: Literal["ok", "unavailable"]
    rag: Literal["ok", "unavailable"]
    ai_configured: bool


class WorkOrderSummary(BaseModel):
    work_order_id: str
    work_type: str
    priority: str
    status: str
    description: str


class CostEvidence(BaseModel):
    estimated_cost: Decimal
    committed_cost: Decimal
    actual_cost: Decimal
    cost_variance: Decimal
    cost_variance_pct: Decimal
    significant_cost_overrun: bool
    labor_cost: Decimal = Decimal("0")
    material_cost: Decimal = Decimal("0")
    contractor_cost: Decimal = Decimal("0")
    equipment_cost: Decimal = Decimal("0")
    other_cost: Decimal = Decimal("0")
    cost_record_total: Decimal = Decimal("0")


class LaborEvidence(BaseModel):
    estimated_hours: Decimal
    actual_hours: Decimal
    labor_variance_hours: Decimal
    labor_variance_pct: Decimal | None
    crew_name: str | None
    experience_level: str | None


class MaterialEvidence(BaseModel):
    material_line_count: int
    material_shortage_flag: bool
    shortage_line_count: int


class AssetEvidence(BaseModel):
    asset_id: str
    asset_type: str
    condition: str
    criticality: str
    failure_count: int
    asset_age_years: int | None
    maintenance_event_count: int
    incident_count: int


class LocationContext(BaseModel):
    location_id: str
    region: str


class WorkOrderInvestigationResponse(BaseModel):
    work_order: WorkOrderSummary
    cost: CostEvidence
    labor: LaborEvidence
    materials: MaterialEvidence
    asset: AssetEvidence
    location: LocationContext


class WorkOrderListItem(BaseModel):
    work_order_id: str
    work_type: str
    priority: str
    status: str
    asset_id: str
    asset_type: str
    condition: str
    crew_name: str | None
    experience_level: str | None
    estimated_cost: Decimal
    actual_cost: Decimal
    cost_variance: Decimal
    cost_variance_pct: Decimal
    significant_cost_overrun: bool
    material_shortage_flag: bool


class PaginationMetadata(BaseModel):
    page: int
    page_size: int
    total_items: int
    total_pages: int


class WorkOrderListResponse(BaseModel):
    items: list[WorkOrderListItem]
    pagination: PaginationMetadata


class WorkOrderSummaryResponse(BaseModel):
    total_work_orders: int
    significant_overrun_count: int
    significant_overrun_pct: Decimal
    total_estimated_cost: Decimal
    total_actual_cost: Decimal
    total_cost_variance: Decimal
    average_cost_variance_pct: Decimal


class RiskModelInfo(BaseModel):
    model_type: str
    model_version: str


class WorkOrderRiskResponse(BaseModel):
    work_order_id: str
    cost_overrun_probability: float
    risk_band: str
    model: RiskModelInfo


class WorkOrderTrackingPoint(BaseModel):
    snapshot_date: datetime
    status: str
    percent_complete: Decimal
    estimated_cost: Decimal
    actual_cost_to_date: Decimal
    committed_cost_to_date: Decimal
    cost_variance_pct_to_date: Decimal
    predicted_overrun_probability: float
    predicted_risk_band: Literal["low", "medium", "high"]


class WorkOrderTrackingResponse(BaseModel):
    work_order_id: str
    points: list[WorkOrderTrackingPoint]


class InvestigationDriver(BaseModel):
    name: str
    evidence: str
    confidence: Literal["low", "medium", "high"]
    source_ids: list[str] = Field(default_factory=list, max_length=3)


class AIInvestigationResult(BaseModel):
    summary: str
    likely_drivers: list[InvestigationDriver] = Field(max_length=3)
    uncertainty: str
    recommended_actions: list[str] = Field(max_length=3)


class AIModelInfo(BaseModel):
    name: str
    input_tokens: int | None = None
    output_tokens: int | None = None
    total_tokens: int | None = None


class AIObservabilityInfo(BaseModel):
    investigation_id: str
    latency_ms: float
    retrieved_document_count: int
    rag_fallback_used: bool


class AIInvestigationEventResponse(BaseModel):
    event_id: str
    investigation_id: str
    work_order_id: str
    created_at: datetime
    success: bool
    model: str | None = None
    input_tokens: int | None = None
    output_tokens: int | None = None
    total_tokens: int | None = None
    retrieved_document_count: int
    rag_fallback_used: bool
    latency_ms: float | None = None
    error_category: str | None = None
    exception_class: str | None = None
    upstream_http_status: int | None = None
    upstream_error_type: str | None = None
    upstream_error_code: str | None = None
    upstream_error_param: str | None = None
    upstream_request_id: str | None = None
    incomplete_reason: str | None = None


class AIInvestigationSource(BaseModel):
    document_id: str
    document_type: str
    title: str
    excerpt: str


class WorkOrderAIInvestigationResponse(AIInvestigationResult):
    work_order_id: str
    sources: list[AIInvestigationSource] = Field(default_factory=list, max_length=3)
    model: AIModelInfo
    observability: AIObservabilityInfo | None = None


class OfflineEvalSummaryResponse(BaseModel):
    case_count: int = Field(ge=0)
    schema_validity_pct: float = Field(ge=0, le=100)
    grounding_pass_pct: float = Field(ge=0, le=100)
    citation_validity_pct: float = Field(ge=0, le=100)
    status_language_pct: float = Field(ge=0, le=100)
    operational_safety_pct: float = Field(ge=0, le=100)
    avg_tokens: float = Field(ge=0)
    median_tokens: float = Field(ge=0)
    max_tokens: int = Field(ge=0)
    latency_scope: Literal["offline_evaluator", "live_ai"]


class LiveEvalSummaryResponse(BaseModel):
    generated_at: datetime
    model: str
    case_count: int = Field(ge=0, le=3)
    case_ids: list[str] = Field(max_length=3)
    grounding_pass_pct: float = Field(ge=0, le=100)
    citation_validity_pct: float = Field(ge=0, le=100)
    status_language_pct: float = Field(ge=0, le=100)
    operational_safety_pct: float = Field(ge=0, le=100)
    avg_tokens: float = Field(ge=0)
    median_tokens: float = Field(ge=0)
    max_tokens: int = Field(ge=0)
    avg_latency_ms: float = Field(ge=0)
    median_latency_ms: float = Field(ge=0)
    p95_latency_ms: float = Field(ge=0)
    retrieved_document_count: int = Field(ge=0, le=9)
    invalid_citation_count: int = Field(ge=0)
    rag_fallback_count: int = Field(ge=0, le=3)


class EvalSummaryResponse(BaseModel):
    offline: OfflineEvalSummaryResponse
    live: LiveEvalSummaryResponse | None = None


ActionType = Literal[
    "supervisor_review", "review_labor_booking",
    "review_material_shortage", "validate_estimate",
]
ActionStatus = Literal["pending", "approved", "rejected"]
ExecutionStatus = Literal["pending", "succeeded", "failed"]


class ActionExecutionResponse(BaseModel):
    execution_id: str
    action_id: str
    status: ExecutionStatus
    started_at: datetime
    completed_at: datetime | None = None
    executed_by: str
    result_summary: str | None = None
    error_message: str | None = None


class ActionProposalCreate(BaseModel):
    action_type: ActionType
    title: str = Field(min_length=1, max_length=160)
    description: str = Field(min_length=1, max_length=2000)
    source: Literal["ai_recommendation", "analyst"] = "ai_recommendation"


class ActionDecisionRequest(BaseModel):
    review_comment: str | None = Field(default=None, max_length=500)


class ActionProposalResponse(ActionProposalCreate):
    action_id: str
    work_order_id: str
    status: ActionStatus
    created_at: datetime
    created_by: str
    reviewed_at: datetime | None = None
    reviewed_by: str | None = None
    review_comment: str | None = None
    execution: ActionExecutionResponse | None = None
