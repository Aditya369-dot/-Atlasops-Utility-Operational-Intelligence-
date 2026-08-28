from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.executions import (
    ActionExecutionService,
    ActionNotApprovedError,
    DuplicateExecutionError,
    UnsupportedExecutableActionError,
    get_action_execution_service,
)


class FakeActions:
    def __init__(self, status="approved", action_type="supervisor_review"):
        self.value = {
            "action_id": "action-1", "work_order_id": "WO-001756",
            "status": status, "action_type": action_type,
        }

    def get(self, action_id):
        return self.value if action_id == "action-1" else None


class FakeExecutions:
    def __init__(self):
        self.value = None

    def get_for_action(self, action_id):
        return self.value

    def create_pending(self, values):
        self.value = {
            **values, "status": "pending", "started_at": datetime.now(UTC),
            "completed_at": None, "result_summary": None, "error_message": None,
        }
        return self.value

    def complete(self, execution_id, result_summary):
        self.value = {
            **self.value, "status": "succeeded", "completed_at": datetime.now(UTC),
            "result_summary": result_summary,
        }
        return self.value


def make_service(status="approved", action_type="supervisor_review"):
    actions = FakeActions(status, action_type)
    executions = FakeExecutions()
    return ActionExecutionService(actions, executions), actions, executions


def test_approved_action_executes_and_persists_without_changing_approval() -> None:
    service, actions, executions = make_service()
    result = service.execute("action-1")
    assert result.status == "succeeded"
    assert result.result_summary == (
        "SIMULATED: Supervisor review task recorded for WO-001756; "
        "no external action was executed"
    )
    assert executions.get_for_action("action-1")["execution_id"] == result.execution_id
    assert actions.value["status"] == "approved"


@pytest.mark.parametrize("status", ["pending", "rejected"])
def test_unapproved_action_cannot_execute(status: str) -> None:
    service, _, executions = make_service(status=status)
    with pytest.raises(ActionNotApprovedError):
        service.execute("action-1")
    assert executions.value is None


def test_unsupported_action_cannot_execute() -> None:
    service, _, executions = make_service(action_type="validate_estimate")
    with pytest.raises(UnsupportedExecutableActionError):
        service.execute("action-1")
    assert executions.value is None


def test_duplicate_execution_is_prevented() -> None:
    service, _, _ = make_service()
    service.execute("action-1")
    with pytest.raises(DuplicateExecutionError):
        service.execute("action-1")


def test_execute_endpoint() -> None:
    service, _, _ = make_service()
    app.dependency_overrides[get_action_execution_service] = lambda: service
    client = TestClient(app)
    try:
        first = client.post("/api/v1/actions/action-1/execute")
        second = client.post("/api/v1/actions/action-1/execute")
    finally:
        app.dependency_overrides.pop(get_action_execution_service, None)
    assert first.status_code == 200
    assert first.json()["status"] == "succeeded"
    assert second.status_code == 409
