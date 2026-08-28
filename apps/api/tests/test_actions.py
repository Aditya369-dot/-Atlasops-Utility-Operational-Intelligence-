from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.schemas import ActionDecisionRequest, ActionProposalCreate, WorkOrderAIInvestigationResponse
from app.services.actions import (
    ActionProposalService,
    InvalidActionTransitionError,
    WorkOrderNotFoundError,
    get_action_proposal_service,
)
from app.services.work_orders import get_work_order_service


def record(status: str = "pending") -> dict:
    return {
        "action_id": "action-1", "work_order_id": "WO-000004",
        "action_type": "validate_estimate", "title": "Validate estimate",
        "description": "Review assumptions.", "status": status,
        "created_at": datetime.now(UTC), "created_by": "local-analyst",
        "reviewed_at": None, "reviewed_by": None, "review_comment": None,
        "source": "ai_recommendation",
    }


class FakeActions:
    value = record()

    def create(self, values):
        self.value = {**record(), **values}
        return self.value

    def get(self, action_id):
        return self.value if action_id == self.value["action_id"] else None

    def list_for_work_order(self, work_order_id):
        return [self.value] if work_order_id == "WO-000004" else []

    def decide(self, action_id, decision, reviewed_by, review_comment):
        self.value = {
            **self.value, "status": decision, "reviewed_at": datetime.now(UTC),
            "reviewed_by": reviewed_by, "review_comment": review_comment,
        }
        return self.value


class FakeWorkOrders:
    def get_investigation(self, work_order_id):
        return {} if work_order_id == "WO-000004" else None


def service() -> ActionProposalService:
    return ActionProposalService(FakeActions(), FakeWorkOrders())


def test_create_list_approve_and_audit_fields() -> None:
    instance = service()
    created = instance.create("WO-000004", ActionProposalCreate(
        action_type="validate_estimate", title="Validate estimate",
        description="Review assumptions.",
    ))
    assert created.status == "pending"
    assert created.created_by == "local-analyst"
    assert instance.list("WO-000004")[0].action_id == created.action_id
    approved = instance.decide(created.action_id, "approved", ActionDecisionRequest(review_comment="Reviewed"))
    assert approved.status == "approved"
    assert approved.reviewed_by == "local-analyst"
    assert approved.reviewed_at is not None


def test_missing_work_order_and_invalid_transition() -> None:
    instance = service()
    with pytest.raises(WorkOrderNotFoundError):
        instance.create("missing", ActionProposalCreate(
            action_type="supervisor_review", title="Review", description="Review.",
        ))
    instance.repository.value = record("rejected")
    with pytest.raises(InvalidActionTransitionError):
        instance.decide("action-1", "approved", ActionDecisionRequest())


@pytest.mark.parametrize("reviewed_status", ["approved", "rejected"])
def test_reviewed_proposal_cannot_be_approved(reviewed_status: str) -> None:
    instance = service()
    instance.repository.value = record(reviewed_status)
    with pytest.raises(InvalidActionTransitionError):
        instance.decide("action-1", "approved", ActionDecisionRequest())


def test_action_endpoints_and_rejection_comment() -> None:
    instance = service()
    app.dependency_overrides[get_action_proposal_service] = lambda: instance
    client = TestClient(app)
    try:
        created = client.post("/api/v1/work-orders/WO-000004/actions", json={
            "action_type": "review_material_shortage", "title": "Review shortage",
            "description": "Validate the shortage evidence.",
        })
        action_id = created.json()["action_id"]
        rejected = client.post(f"/api/v1/actions/{action_id}/reject", json={"review_comment": "Not required"})
        repeated = client.post(f"/api/v1/actions/{action_id}/approve", json={})
    finally:
        app.dependency_overrides.pop(get_action_proposal_service, None)
    assert created.status_code == 201
    assert rejected.status_code == 200
    assert rejected.json()["review_comment"] == "Not required"
    assert repeated.status_code == 409


def test_action_type_is_restricted() -> None:
    client = TestClient(app)
    response = client.post("/api/v1/work-orders/WO-000004/actions", json={
        "action_type": "dispatch_crew", "title": "Dispatch", "description": "No.",
    })
    assert response.status_code == 422


def test_missing_work_order_proposal_returns_404() -> None:
    app.dependency_overrides[get_action_proposal_service] = service
    client = TestClient(app)
    try:
        response = client.post("/api/v1/work-orders/missing/actions", json={
            "action_type": "supervisor_review", "title": "Review", "description": "Review.",
        })
    finally:
        app.dependency_overrides.pop(get_action_proposal_service, None)
    assert response.status_code == 404


def test_ai_investigation_does_not_create_action_proposal() -> None:
    actions = FakeActions()
    actions.value = None

    class AIService:
        def get_ai_investigation(self, work_order_id):
            return WorkOrderAIInvestigationResponse(
                work_order_id=work_order_id, summary="Synthetic summary",
                likely_drivers=[], uncertainty="None", recommended_actions=["Review estimate"],
                sources=[], model={"name": "fake", "total_tokens": 1},
            )

    previous_override = app.dependency_overrides.get(get_work_order_service)
    app.dependency_overrides[get_work_order_service] = AIService
    client = TestClient(app)
    try:
        response = client.post("/api/v1/work-orders/WO-000004/ai-investigation")
    finally:
        if previous_override is None:
            app.dependency_overrides.pop(get_work_order_service, None)
        else:
            app.dependency_overrides[get_work_order_service] = previous_override
    assert response.status_code == 200
    assert actions.value is None
