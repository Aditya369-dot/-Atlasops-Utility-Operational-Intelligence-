from typing import Any
from types import SimpleNamespace

import pytest
from fastapi import HTTPException, Request
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.ai import (
    AIConfigurationError,
    AIProviderError,
    AIProviderResult,
    OpenAIInvestigator,
)
from app.main import app
from app.main import _ai_request_times, _enforce_ai_rate_limit
from app.retrieval import RetrievedChunk, RetrievalError
from app.schemas import (
    AIInvestigationResult,
    WorkOrderAIInvestigationResponse,
    WorkOrderInvestigationResponse,
    WorkOrderRiskResponse,
)
from app.services.work_orders import WorkOrderService, get_work_order_service
from tests.test_work_orders import RECORD


RESULT = AIInvestigationResult(
    summary="Cost and labor are above plan, with a material shortage observed.",
    likely_drivers=[{
        "name": "Labor utilization",
        "evidence": "Actual hours exceed estimated hours by 2.0.",
        "confidence": "high",
    }],
    uncertainty="The evidence does not establish a single cause.",
    recommended_actions=["Review labor and material records."],
)
RISK = WorkOrderRiskResponse(
    work_order_id="WO-000004",
    cost_overrun_probability=0.82,
    risk_band="high",
    model={"model_type": "LogisticRegression", "model_version": "v1"},
)


def test_ai_observability_logs_safe_metadata(caplog) -> None:
    provider = CapturingProvider()
    service = AIService(object(), ai_investigator=provider)  # type: ignore[arg-type]
    with caplog.at_level("INFO", logger="app.services.work_orders"):
        response = service.get_ai_investigation("WO-000004")
    assert response is not None
    record = next(item for item in caplog.records if item.message == "AI investigation completed")
    assert record.investigation_id
    assert record.work_order_id == "WO-000004"
    assert record.total_tokens == 200
    assert record.retrieved_document_count == 0
    assert record.success is True
    assert response.observability is not None
    assert response.observability.investigation_id == record.investigation_id
    assert response.observability.retrieved_document_count == 0
    assert response.observability.rag_fallback_used is True
    logged = caplog.text.lower()
    assert "database_url" not in logged
    assert "api_key" not in logged
    assert "synthetic change-order rework" not in logged


def test_ai_observability_logs_safe_failure_category(caplog) -> None:
    class FailingProvider:
        def investigate(self, evidence):
            raise AIProviderError("private prompt payload")

    service = AIService(object(), ai_investigator=FailingProvider())  # type: ignore[arg-type]
    with caplog.at_level("ERROR", logger="app.services.work_orders"):
        with pytest.raises(AIProviderError):
            service.get_ai_investigation("WO-000004")
    record = next(item for item in caplog.records if item.message == "AI investigation failed")
    assert record.error_category == "AIProviderError"
    assert record.success is False
    assert "private prompt payload" not in caplog.text


class CapturingProvider:
    def __init__(self) -> None:
        self.calls = 0
        self.evidence: dict[str, Any] | None = None

    def investigate(self, evidence: dict[str, Any]) -> AIProviderResult:
        self.calls += 1
        self.evidence = evidence
        return AIProviderResult(RESULT, "test-model", 120, 80, 200)


class AIService(WorkOrderService):
    def get_investigation(
        self, work_order_id: str
    ) -> WorkOrderInvestigationResponse | None:
        return RECORD if work_order_id == "WO-000004" else None

    def get_risk(self, work_order_id: str) -> WorkOrderRiskResponse | None:
        return RISK if work_order_id == "WO-000004" else None


def test_service_passes_compact_deterministic_and_ml_evidence() -> None:
    provider = CapturingProvider()
    service = AIService(object(), provider)  # type: ignore[arg-type]

    response = service.get_ai_investigation("WO-000004")

    assert response is not None
    assert provider.calls == 1
    assert provider.evidence is not None
    assert provider.evidence["cost"]["cost_variance_pct"] == "0.40"
    assert provider.evidence["labor"]["labor_variance_hours"] == "2.0"
    assert provider.evidence["materials"]["material_shortage_flag"] is True
    assert provider.evidence["ml"] == {
        "cost_overrun_probability": 0.82, "risk_band": "high"
    }
    assert "description" not in provider.evidence["work_order"]
    assert "crew_name" not in provider.evidence["labor"]


class CapturingRetriever:
    def __init__(self, fail: bool = False) -> None:
        self.fail = fail
        self.parameters: dict[str, Any] = {}

    def retrieve(self, **kwargs):
        self.parameters = kwargs
        if self.fail:
            raise RetrievalError("test retrieval failure")
        return [RetrievedChunk(
            document_id="DOC-TEST",
            document_type="work_order_note",
            title="Synthetic test note",
            content="Synthetic labor access note.",
            relationship="work_order",
        )]


def test_service_passes_at_most_three_retrieved_chunks() -> None:
    provider = CapturingProvider()
    retriever = CapturingRetriever()
    service = AIService(object(), provider, retriever)  # type: ignore[arg-type]

    response = service.get_ai_investigation("WO-000004")

    assert retriever.parameters["work_order_id"] == "WO-000004"
    assert retriever.parameters["asset_id"] == "EQP-0001"
    assert retriever.parameters["top_k"] == 3
    assert provider.evidence["retrieved_documents"] == [{
        "id": "DOC-TEST",
        "type": "work_order_note",
        "text": "Synthetic labor access note.",
        "relationship": "work_order",
    }]
    assert response.sources[0].model_dump() == {
        "document_id": "DOC-TEST",
        "document_type": "work_order_note",
        "title": "Synthetic test note",
        "excerpt": "Synthetic labor access note.",
    }


def test_rag_failure_falls_back_to_structured_evidence() -> None:
    provider = CapturingProvider()
    service = AIService(  # type: ignore[arg-type]
        object(), provider, CapturingRetriever(fail=True)
    )

    response = service.get_ai_investigation("WO-000004")

    assert response is not None
    assert provider.calls == 1
    assert "retrieved_documents" not in provider.evidence
    assert response.sources == []


def test_unsupported_document_ids_are_removed() -> None:
    cited_result = AIInvestigationResult(
        summary="Synthetic summary.",
        likely_drivers=[{
            "name": "Labor access",
            "evidence": "The supplied note reports added access time.",
            "confidence": "medium",
            "source_ids": ["DOC-TEST", "DOC-INVENTED", "ML_RISK"],
        }],
        uncertainty="Cause remains uncertain.",
        recommended_actions=["Review the cited note."],
    )
    provider = CapturingProvider()
    provider.investigate = lambda evidence: AIProviderResult(  # type: ignore[method-assign]
        cited_result, "test-model", 100, 50, 150
    )
    service = AIService(  # type: ignore[arg-type]
        object(), provider, CapturingRetriever()
    )

    response = service.get_ai_investigation("WO-000004")

    assert response.likely_drivers[0].source_ids == ["DOC-TEST", "ML_RISK"]
    assert {source.document_id for source in response.sources} == {"DOC-TEST"}


def test_response_limits_retrieved_sources_to_three() -> None:
    class ManyRetriever(CapturingRetriever):
        def retrieve(self, **kwargs):
            return [RetrievedChunk(
                document_id=f"DOC-{index}",
                document_type="work_order_note",
                title=f"Synthetic note {index}",
                content="Synthetic excerpt. " * 20,
                relationship="work_order",
            ) for index in range(4)]

    response = AIService(  # type: ignore[arg-type]
        object(), CapturingProvider(), ManyRetriever()
    ).get_ai_investigation("WO-000004")

    assert response is not None
    assert len(response.sources) == 3
    assert len(response.sources[0].excerpt) == 240


def test_structured_output_limits_drivers_and_actions() -> None:
    driver = {
        "name": "Driver", "evidence": "Evidence", "confidence": "low"
    }
    with pytest.raises(ValidationError):
        AIInvestigationResult(
            summary="Summary",
            likely_drivers=[driver] * 4,
            uncertainty="Uncertain",
            recommended_actions=["Review"] * 4,
        )


class EndpointService:
    def get_ai_investigation(
        self, work_order_id: str
    ) -> WorkOrderAIInvestigationResponse | None:
        if work_order_id != "WO-000004":
            return None
        return WorkOrderAIInvestigationResponse(
            work_order_id=work_order_id,
            **RESULT.model_dump(),
            model={
                "name": "test-model", "input_tokens": 120,
                "output_tokens": 80, "total_tokens": 200,
            },
        )


def _post_with(service: Any, work_order_id: str = "WO-000004"):
    previous_override = app.dependency_overrides.get(get_work_order_service)
    app.dependency_overrides[get_work_order_service] = lambda: service
    try:
        return TestClient(app).post(
            f"/api/v1/work-orders/{work_order_id}/ai-investigation"
        )
    finally:
        if previous_override is None:
            app.dependency_overrides.pop(get_work_order_service, None)
        else:
            app.dependency_overrides[get_work_order_service] = previous_override


def test_successful_structured_ai_investigation() -> None:
    response = _post_with(EndpointService())

    assert response.status_code == 200
    assert response.json()["model"]["total_tokens"] == 200
    assert len(response.json()["likely_drivers"]) <= 3
    assert len(response.json()["recommended_actions"]) <= 3


def test_missing_work_order_returns_404() -> None:
    response = _post_with(EndpointService(), "DOES-NOT-EXIST")

    assert response.status_code == 404
    assert response.json() == {"detail": "Work order not found"}


def test_missing_openai_configuration_is_sanitized() -> None:
    class MissingConfigurationService:
        def get_ai_investigation(self, work_order_id: str) -> None:
            raise AIConfigurationError("secret configuration detail")

    response = _post_with(MissingConfigurationService())

    assert response.status_code == 503
    assert response.json() == {"detail": "AI investigation is not configured"}
    assert "secret" not in response.text


def test_provider_failure_is_sanitized() -> None:
    class FailedProviderService:
        def get_ai_investigation(self, work_order_id: str) -> None:
            raise AIProviderError("raw provider exception and credential detail")

    response = _post_with(FailedProviderService())

    assert response.status_code == 503
    assert response.json() == {
        "detail": "AI investigation is temporarily unavailable"
    }
    assert "credential" not in response.text


def test_openai_exception_records_only_safe_diagnostics(caplog) -> None:
    class SafeTestError(Exception):
        status_code = 429
        request_id = "req_test"
        body = {"error": {
            "type": "rate_limit_error",
            "code": "rate_limit",
            "param": "verbosity",
            "message": "Unsupported parameter: verbosity",
        }}

    class FailedResponses:
        def parse(self, **kwargs):
            raise SafeTestError("secret provider detail")

    provider = OpenAIInvestigator(
        SimpleNamespace(responses=FailedResponses()), "test-model"
    )
    with caplog.at_level("ERROR", logger="app.ai"), pytest.raises(AIProviderError):
        provider.investigate({"safe": "evidence"})

    record = caplog.records[-1]
    assert record.ai_exception_class == "SafeTestError"
    assert record.ai_http_status == 429
    assert record.ai_error_type == "rate_limit_error"
    assert record.ai_error_code == "rate_limit"
    assert record.ai_error_param == "verbosity"
    assert record.ai_error_message == "Unsupported parameter: verbosity"
    assert record.ai_request_id == "req_test"
    assert "secret" not in record.getMessage()


def test_incomplete_response_records_reason_and_fails_safely(caplog) -> None:
    response = SimpleNamespace(
        status="incomplete",
        incomplete_details=SimpleNamespace(reason="max_output_tokens"),
        error=None,
        output_parsed=None,
        _request_id="req_incomplete",
    )

    class IncompleteResponses:
        def parse(self, **kwargs):
            return response

    provider = OpenAIInvestigator(
        SimpleNamespace(responses=IncompleteResponses()), "test-model"
    )
    with caplog.at_level("ERROR", logger="app.ai"), pytest.raises(AIProviderError):
        provider.investigate({"safe": "evidence"})

    record = caplog.records[-1]
    assert record.ai_response_status == "incomplete"
    assert record.ai_incomplete_reason == "max_output_tokens"
    assert record.ai_request_id == "req_incomplete"


def test_investigation_request_omits_top_level_verbosity() -> None:
    captured: dict[str, Any] = {}

    class SuccessfulResponses:
        def parse(self, **kwargs):
            captured.update(kwargs)
            return SimpleNamespace(
                status="completed",
                incomplete_details=None,
                error=None,
                output_parsed=RESULT,
                usage=SimpleNamespace(
                    input_tokens=120, output_tokens=80, total_tokens=200
                ),
                model="test-model",
                _request_id="req_success",
            )

    provider = OpenAIInvestigator(
        SimpleNamespace(responses=SuccessfulResponses()), "test-model"
    )
    provider.investigate({"safe": "evidence"})

    assert set(captured) == {
        "model", "instructions", "input", "text_format",
        "max_output_tokens", "store",
    }
def test_ai_investigation_rate_limit(monkeypatch):
    monkeypatch.setenv("AI_INVESTIGATION_RATE_LIMIT_PER_HOUR", "1")
    _ai_request_times.clear()
    request = Request({
        "type": "http",
        "method": "POST",
        "path": "/api/v1/work-orders/WO-000004/ai-investigation",
        "headers": [],
        "client": ("203.0.113.10", 12345),
    })
    try:
        _enforce_ai_rate_limit(request)
        with pytest.raises(HTTPException) as captured:
            _enforce_ai_rate_limit(request)
        assert captured.value.status_code == 429
        assert captured.value.headers == {"Retry-After": "3600"}
    finally:
        _ai_request_times.clear()
