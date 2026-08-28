from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from app.ai import AIProviderError, AIProviderResult
from app.main import app, get_observability_repository
from app.schemas import AIInvestigationResult
from app.services.work_orders import WorkOrderService, get_work_order_service
from tests.test_ai_investigation import RISK
from tests.test_work_orders import RECORD


RESULT = AIInvestigationResult(
    summary="Synthetic summary", likely_drivers=[],
    uncertainty="Synthetic uncertainty", recommended_actions=[],
)


class StubService(WorkOrderService):
    def get_investigation(self, work_order_id):
        return RECORD
    def get_risk(self, work_order_id):
        return RISK


class Telemetry:
    def __init__(self, fail=False):
        self.values = None
        self.fail = fail
    def record(self, values):
        if self.fail:
            raise RuntimeError("telemetry unavailable")
        self.values = values
        return values


class SuccessfulProvider:
    def investigate(self, evidence):
        return AIProviderResult(RESULT, "test-model", 100, 50, 150)


class FailingProvider:
    def investigate(self, evidence):
        raise AIProviderError("provider failed", {
            "model": "test-model", "exception_class": "RateLimitError",
            "upstream_http_status": 429, "upstream_error_type": "rate_limit_error",
            "upstream_error_code": "rate_limit", "upstream_error_param": "requests",
            "upstream_request_id": "req_safe", "incomplete_reason": None,
        })


def test_successful_investigation_telemetry_is_persisted() -> None:
    telemetry = Telemetry()
    service = StubService(object(), SuccessfulProvider(), None, telemetry)
    response = service.get_ai_investigation("WO-000004")
    assert response is not None
    assert telemetry.values["success"] is True
    assert telemetry.values["investigation_id"] == response.observability.investigation_id
    assert telemetry.values["total_tokens"] == 150


def test_failed_telemetry_contains_safe_provider_diagnostics() -> None:
    telemetry = Telemetry()
    service = StubService(object(), FailingProvider(), None, telemetry)
    with pytest.raises(AIProviderError) as captured:
        service.get_ai_investigation("WO-000004")
    assert captured.value.investigation_id == telemetry.values["investigation_id"]
    assert telemetry.values["success"] is False
    assert telemetry.values["exception_class"] == "RateLimitError"
    assert telemetry.values["upstream_http_status"] == 429
    assert telemetry.values["upstream_error_code"] == "rate_limit"
    assert telemetry.values["upstream_error_param"] == "requests"
    assert telemetry.values["upstream_request_id"] == "req_safe"
    persisted = str(telemetry.values).lower()
    assert "api_key" not in persisted and "database_url" not in persisted


def test_telemetry_failure_does_not_replace_primary_result_or_error() -> None:
    success = StubService(object(), SuccessfulProvider(), None, Telemetry(fail=True))
    assert success.get_ai_investigation("WO-000004") is not None
    failure = StubService(object(), FailingProvider(), None, Telemetry(fail=True))
    with pytest.raises(AIProviderError, match="provider failed"):
        failure.get_ai_investigation("WO-000004")


def event_record():
    return {
        "event_id": "event-1", "investigation_id": "investigation-1",
        "work_order_id": "WO-000004", "created_at": datetime.now(UTC),
        "success": False, "model": "test-model", "input_tokens": None,
        "output_tokens": None, "total_tokens": None,
        "retrieved_document_count": 0, "rag_fallback_used": True,
        "latency_ms": 123.4, "error_category": "AIProviderError",
        "exception_class": "RateLimitError", "upstream_http_status": 429,
        "upstream_error_type": "rate_limit_error", "upstream_error_code": "rate_limit",
        "upstream_error_param": "requests", "upstream_request_id": "req_safe",
        "incomplete_reason": None,
    }


def test_observability_endpoint_returns_only_safe_schema() -> None:
    class Repository:
        def get(self, investigation_id):
            return event_record() if investigation_id == "investigation-1" else None

    app.dependency_overrides[get_observability_repository] = Repository
    try:
        response = TestClient(app).get(
            "/api/v1/ai-investigations/investigation-1/observability"
        )
    finally:
        app.dependency_overrides.pop(get_observability_repository, None)
    assert response.status_code == 200
    assert set(response.json()) == set(event_record())
    assert "prompt" not in response.text.lower()


def test_failed_ai_response_remains_sanitized_and_returns_investigation_id() -> None:
    class Service:
        def get_ai_investigation(self, work_order_id):
            error = AIProviderError("private provider failure")
            error.investigation_id = "investigation-1"
            raise error

    previous = app.dependency_overrides.get(get_work_order_service)
    app.dependency_overrides[get_work_order_service] = Service
    try:
        response = TestClient(app).post(
            "/api/v1/work-orders/WO-000004/ai-investigation"
        )
    finally:
        if previous is None:
            app.dependency_overrides.pop(get_work_order_service, None)
        else:
            app.dependency_overrides[get_work_order_service] = previous
    assert response.status_code == 503
    assert response.json() == {"detail": "AI investigation is temporarily unavailable"}
    assert response.headers["X-Investigation-ID"] == "investigation-1"
