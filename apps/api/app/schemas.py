from decimal import Decimal

from typing import Literal

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: str
    service: str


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


class InvestigationDriver(BaseModel):
    name: str
    evidence: str
    confidence: Literal["low", "medium", "high"]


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


class WorkOrderAIInvestigationResponse(AIInvestigationResult):
    work_order_id: str
    model: AIModelInfo
