import logging
from dataclasses import replace
from time import perf_counter
from typing import Any
from uuid import uuid4

from app.ai import AIProviderError, AIProviderResult, OpenAIInvestigator, get_ai_investigator
from app.db import get_engine
from app.ml import get_cost_overrun_predictor
from app.repositories.work_orders import WorkOrderRepository
from app.repositories.observability import AIInvestigationEventRepository
from app.retrieval import (
    DocumentRetriever,
    RetrievedChunk,
    RetrievalError,
    get_document_retriever,
)
from app.schemas import (
    AssetEvidence,
    ChangeOrderResponse,
    WorkOrderInvestigationResponse,
    WorkOrderListItem,
    WorkOrderListResponse,
    WorkOrderSummaryResponse,
    WorkOrderRiskResponse,
    WorkOrderTrackingPoint,
    WorkOrderTrackingResponse,
    WorkOrderAIInvestigationResponse,
)


logger = logging.getLogger(__name__)


class WorkOrderService:
    def __init__(
        self,
        repository: WorkOrderRepository,
        ai_investigator: OpenAIInvestigator | None = None,
        document_retriever: DocumentRetriever | None = None,
        observability_repository: AIInvestigationEventRepository | None = None,
    ) -> None:
        self.repository = repository
        self.ai_investigator = ai_investigator
        self.document_retriever = document_retriever
        self.observability_repository = observability_repository

    def get_investigation(
        self, work_order_id: str
    ) -> WorkOrderInvestigationResponse | None:
        record = self.repository.get_investigation(work_order_id)
        if record is None:
            return None
        return self._to_response(record)

    def get_asset_history(self, asset_id: str) -> AssetEvidence | None:
        record = self.repository.get_asset_history(asset_id)
        return AssetEvidence(**record) if record is not None else None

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

    def list_change_orders(self, work_order_id: str) -> list[ChangeOrderResponse] | None:
        records = self.repository.list_change_orders(work_order_id)
        if records is None:
            return None
        return [ChangeOrderResponse(**record) for record in records]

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

    def get_tracking(self, work_order_id: str) -> WorkOrderTrackingResponse | None:
        records = self.repository.get_tracking(work_order_id)
        if records is None:
            return None
        return WorkOrderTrackingResponse(
            work_order_id=work_order_id,
            points=[WorkOrderTrackingPoint(**record) for record in records],
        )

    def get_ai_investigation(
        self, work_order_id: str
    ) -> WorkOrderAIInvestigationResponse | None:
        investigation_id = str(uuid4())
        started = perf_counter()
        retrieved_count = 0
        model_name: str | None = None
        try:
            investigation = self.get_investigation(work_order_id)
            if investigation is None:
                return None
            risk = self.get_risk(work_order_id)
            if risk is None:
                return None
            evidence = self._build_ai_evidence(investigation, risk)
            retrieved_chunks = self._retrieve_documents(investigation)
            retrieved_count = len(retrieved_chunks)
            if retrieved_chunks:
                evidence["retrieved_documents"] = [{
                    "id": chunk.document_id,
                    "type": chunk.document_type,
                    "text": chunk.content,
                    "relationship": chunk.relationship,
                } for chunk in retrieved_chunks]
            provider = self.ai_investigator or get_ai_investigator()
            provider_result = provider.investigate(evidence)
            model_name = provider_result.model_name
            provider_result = self._filter_source_ids(provider_result, retrieved_chunks)
            latency_ms = round((perf_counter() - started) * 1000, 2)
            response = self._to_ai_response(
                work_order_id, provider_result, retrieved_chunks,
                investigation_id, latency_ms,
            )
            self._record_observability({
                "event_id": str(uuid4()), "investigation_id": investigation_id,
                "work_order_id": work_order_id, "success": True,
                "model": model_name, "input_tokens": provider_result.input_tokens,
                "output_tokens": provider_result.output_tokens,
                "total_tokens": provider_result.total_tokens,
                "retrieved_document_count": retrieved_count,
                "rag_fallback_used": retrieved_count == 0,
                "latency_ms": latency_ms, "error_category": None,
                "exception_class": None, "upstream_http_status": None,
                "upstream_error_type": None, "upstream_error_code": None,
                "upstream_error_param": None, "upstream_request_id": None,
                "incomplete_reason": None,
            })
            logger.info("AI investigation completed", extra={
                "investigation_id": investigation_id, "work_order_id": work_order_id,
                "ai_model": model_name, "input_tokens": provider_result.input_tokens,
                "output_tokens": provider_result.output_tokens, "total_tokens": provider_result.total_tokens,
                "retrieved_document_count": retrieved_count,
                "latency_ms": latency_ms,
                "success": True, "error_category": None,
            })
            return response
        except Exception as error:
            diagnostics = (
                error.diagnostics if isinstance(error, AIProviderError) else {}
            )
            latency_ms = round((perf_counter() - started) * 1000, 2)
            self._record_observability({
                "event_id": str(uuid4()), "investigation_id": investigation_id,
                "work_order_id": work_order_id, "success": False,
                "model": diagnostics.get("model") or model_name,
                "input_tokens": None, "output_tokens": None,
                "total_tokens": None,
                "retrieved_document_count": retrieved_count,
                "rag_fallback_used": retrieved_count == 0,
                "latency_ms": latency_ms,
                "error_category": type(error).__name__,
                "exception_class": diagnostics.get("exception_class") or type(error).__name__,
                "upstream_http_status": diagnostics.get("upstream_http_status"),
                "upstream_error_type": diagnostics.get("upstream_error_type"),
                "upstream_error_code": diagnostics.get("upstream_error_code"),
                "upstream_error_param": diagnostics.get("upstream_error_param"),
                "upstream_request_id": diagnostics.get("upstream_request_id"),
                "incomplete_reason": diagnostics.get("incomplete_reason"),
            })
            try:
                error.investigation_id = investigation_id
            except AttributeError:
                pass
            logger.error("AI investigation failed", extra={
                "investigation_id": investigation_id, "work_order_id": work_order_id,
                "ai_model": model_name, "input_tokens": None, "output_tokens": None,
                "total_tokens": None, "retrieved_document_count": retrieved_count,
                "latency_ms": latency_ms,
                "success": False, "error_category": type(error).__name__,
            })
            raise

    def _record_observability(self, values: dict[str, Any]) -> None:
        if self.observability_repository is None:
            return
        try:
            self.observability_repository.record(values)
        except Exception:
            logger.error("AI observability persistence failed")

    def _retrieve_documents(
        self, investigation: WorkOrderInvestigationResponse
    ) -> list[RetrievedChunk]:
        if self.document_retriever is None:
            return []
        try:
            chunks = self.document_retriever.retrieve(
                work_order_id=investigation.work_order.work_order_id,
                asset_id=investigation.asset.asset_id,
                query=(
                    f"cost overrun {investigation.work_order.work_type} "
                    f"{investigation.asset.asset_type} "
                    f"{investigation.asset.condition} condition labor materials"
                ),
                top_k=3,
            )
            return chunks
        except RetrievalError:
            logger.warning("RAG retrieval failed; continuing with structured evidence")
            return []

    @staticmethod
    def _filter_source_ids(
        result: AIProviderResult,
        documents: list[RetrievedChunk],
    ) -> AIProviderResult:
        allowed = {"STRUCTURED_WORK_ORDER", "ML_RISK"}
        allowed.update(document.document_id for document in documents)
        drivers = [
            driver.model_copy(update={
                "source_ids": [
                    source_id for source_id in driver.source_ids
                    if source_id in allowed
                ]
            })
            for driver in result.investigation.likely_drivers
        ]
        investigation = result.investigation.model_copy(
            update={"likely_drivers": drivers}
        )
        return replace(result, investigation=investigation)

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
        work_order_id: str,
        result: AIProviderResult,
        sources: list[RetrievedChunk],
        investigation_id: str,
        latency_ms: float,
    ) -> WorkOrderAIInvestigationResponse:
        return WorkOrderAIInvestigationResponse(
            work_order_id=work_order_id,
            **result.investigation.model_dump(),
            sources=[{
                "document_id": source.document_id,
                "document_type": source.document_type,
                "title": source.title,
                "excerpt": source.content[:240],
            } for source in sources[:3]],
            model={
                "name": result.model_name,
                "input_tokens": result.input_tokens,
                "output_tokens": result.output_tokens,
                "total_tokens": result.total_tokens,
            },
            observability={
                "investigation_id": investigation_id,
                "latency_ms": latency_ms,
                "retrieved_document_count": len(sources),
                "rag_fallback_used": len(sources) == 0,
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
            cost={
                **{key: record[key] for key in (
                    "estimated_cost", "committed_cost", "actual_cost",
                    "cost_variance", "cost_variance_pct",
                    "significant_cost_overrun",
                )},
                **{key: record.get(key, 0) for key in (
                    "labor_cost", "material_cost", "contractor_cost",
                    "equipment_cost", "other_cost", "cost_record_total",
                )},
            },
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
            location={
                "location_id": record["location_id"],
                "region": record["region"],
                "job_site_name": record.get("job_site_name"),
            },
            project=(
                {"project_id": record["project_id"], "project_name": record["project_name"]}
                if record.get("project_id") else None
            ),
            subcontractor=(
                {
                    "subcontractor_id": record["subcontractor_id"],
                    "subcontractor_name": record["subcontractor_name"],
                    "trade": record["subcontractor_trade"],
                    "contract_type": record["subcontractor_contract_type"],
                }
                if record.get("subcontractor_id") else None
            ),
            change_orders=(
                {key: record[key] for key in (
                    "change_order_count", "approved_change_order_count",
                    "approved_change_order_amount", "pending_change_order_count",
                    "pending_change_order_amount", "revised_budget",
                )}
                if record.get("change_order_count") is not None else None
            ),
        )


def get_work_order_service() -> WorkOrderService:
    try:
        retriever = get_document_retriever()
    except RetrievalError:
        retriever = None
    engine = get_engine()
    return WorkOrderService(
        WorkOrderRepository(engine), document_retriever=retriever,
        observability_repository=AIInvestigationEventRepository(engine),
    )
