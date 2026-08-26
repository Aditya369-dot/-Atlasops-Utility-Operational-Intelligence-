from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.ai import (
    AIConfigurationError,
    AIProviderError,
    AIProviderResult,
)
from app.main import app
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
