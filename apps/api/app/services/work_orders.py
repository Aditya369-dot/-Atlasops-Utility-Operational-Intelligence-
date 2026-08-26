from typing import Any

from app.ai import AIProviderResult, OpenAIInvestigator, get_ai_investigator
from app.db import get_engine
from app.ml import get_cost_overrun_predictor
from app.repositories.work_orders import WorkOrderRepository
from app.schemas import (
    WorkOrderInvestigationResponse,
    WorkOrderListItem,
    WorkOrderListResponse,
    WorkOrderSummaryResponse,
    WorkOrderRiskResponse,
    WorkOrderAIInvestigationResponse,
)


class WorkOrderService:
    def __init__(
        self,
        repository: WorkOrderRepository,
        ai_investigator: OpenAIInvestigator | None = None,
    ) -> None:
        self.repository = repository
        self.ai_investigator = ai_investigator

    def get_investigation(
        self, work_order_id: str
    ) -> WorkOrderInvestigationResponse | None:
        record = self.repository.get_investigation(work_order_id)
        if record is None:
            return None
        return self._to_response(record)

    def list_work_orders(
        self,
        *,
        filters: dict[str, Any],
        sort_by: str,
        sort_order: str,
        page: int,
        page_size: int,
    ) -> WorkOrderListResponse:
        records, total_items = self.repository.list_work_orders(
            filters=filters,
            sort_by=sort_by,
            sort_order=sort_order,
            limit=page_size,
            offset=(page - 1) * page_size,
        )
        return WorkOrderListResponse(
            items=[WorkOrderListItem(**record) for record in records],
            pagination={
                "page": page,
                "page_size": page_size,
                "total_items": total_items,
                "total_pages": (total_items + page_size - 1) // page_size,
            },
        )

    def get_summary(self) -> WorkOrderSummaryResponse:
        return WorkOrderSummaryResponse(**self.repository.get_summary())

    def get_risk(self, work_order_id: str) -> WorkOrderRiskResponse | None:
        predictor = get_cost_overrun_predictor()
        record = self.repository.get_risk_features(
            work_order_id, predictor.feature_names
        )
        if record is None:
            return None
        prediction = predictor.predict(
            {name: record[name] for name in predictor.feature_names}
        )
        probability = prediction.probability
        risk_band = "low" if probability < 0.35 else "medium" if probability < 0.65 else "high"
        return WorkOrderRiskResponse(
            work_order_id=record["work_order_id"],
            cost_overrun_probability=probability,
            risk_band=risk_band,
            model={
                "model_type": prediction.model_type,
                "model_version": prediction.model_version,
            },
        )

    def get_ai_investigation(
        self, work_order_id: str
    ) -> WorkOrderAIInvestigationResponse | None:
        investigation = self.get_investigation(work_order_id)
        if investigation is None:
            return None
        risk = self.get_risk(work_order_id)
        if risk is None:
            return None
        evidence = self._build_ai_evidence(investigation, risk)
        provider = self.ai_investigator or get_ai_investigator()
        provider_result = provider.investigate(evidence)
        return self._to_ai_response(work_order_id, provider_result)

    @staticmethod
    def _build_ai_evidence(
        investigation: WorkOrderInvestigationResponse,
        risk: WorkOrderRiskResponse,
    ) -> dict[str, Any]:
        return {
            "work_order": investigation.work_order.model_dump(exclude={"description"}),
            "cost": investigation.cost.model_dump(mode="json"),
            "labor": investigation.labor.model_dump(
                mode="json", exclude={"crew_name"}
            ),
            "materials": investigation.materials.model_dump(),
            "asset": investigation.asset.model_dump(exclude={"asset_id"}),
            "ml": {
                "cost_overrun_probability": risk.cost_overrun_probability,
                "risk_band": risk.risk_band,
            },
        }

    @staticmethod
    def _to_ai_response(
        work_order_id: str, result: AIProviderResult
    ) -> WorkOrderAIInvestigationResponse:
        return WorkOrderAIInvestigationResponse(
            work_order_id=work_order_id,
            **result.investigation.model_dump(),
            model={
                "name": result.model_name,
                "input_tokens": result.input_tokens,
                "output_tokens": result.output_tokens,
                "total_tokens": result.total_tokens,
            },
        )

    @staticmethod
    def _to_response(record: dict[str, Any]) -> WorkOrderInvestigationResponse:
        return WorkOrderInvestigationResponse(
            work_order={
                "work_order_id": record["work_order_id"],
                "work_type": record["work_type"],
                "priority": record["priority"],
                "status": record["status"],
                "description": record["description"],
            },
            cost={key: record[key] for key in (
                "estimated_cost", "committed_cost", "actual_cost",
                "cost_variance", "cost_variance_pct",
                "significant_cost_overrun",
            )},
            labor={key: record[key] for key in (
                "estimated_hours", "actual_hours", "labor_variance_hours",
                "labor_variance_pct", "crew_name", "experience_level",
            )},
            materials={key: record[key] for key in (
                "material_line_count", "material_shortage_flag",
                "shortage_line_count",
            )},
            asset={key: record[key] for key in (
                "asset_id", "asset_type", "condition", "criticality",
                "failure_count", "asset_age_years", "maintenance_event_count",
                "incident_count",
            )},
            location={key: record[key] for key in ("location_id", "region")},
        )


def get_work_order_service() -> WorkOrderService:
    return WorkOrderService(WorkOrderRepository(get_engine()))
