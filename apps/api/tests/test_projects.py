from datetime import date, datetime
from decimal import Decimal

from fastapi.testclient import TestClient

from app.main import app, get_project_repository
from app.services.work_orders import get_work_order_service


PROJECT = {
    "project_id": "PRJ-006", "project_name": "Westfield Logistics Hub", "location_id": "LOC-006",
    "region": "central", "client_name": "Westfield Logistics Partners (synthetic)", "contract_type": "gmp",
    "project_status": "active", "start_date": date(2023, 1, 2), "planned_finish_date": date(2026, 3, 1),
    "contract_value": Decimal("17500000"), "original_budget": Decimal("15709000"),
    "approved_change_order_count": 120, "approved_change_order_amount": Decimal("910592.68"),
    "pending_change_order_count": 9, "pending_change_order_amount": Decimal("80000"),
    "rejected_change_order_count": 30, "revised_budget": Decimal("16619592.68"),
    "work_order_count": 420, "open_work_order_count": 40, "overrun_work_order_count": 110,
    "estimated_cost_total": Decimal("15200000"), "committed_cost": Decimal("15000000"),
    "actual_cost_to_date": Decimal("14283389.49"), "forecast_final_cost": Decimal("17498881.00"),
    "percent_complete": Decimal("82.3"), "forecast_variance": Decimal("879288.32"),
    "forecast_variance_pct": Decimal("0.0529"),
}
CHANGE_ORDER = {
    "change_order_id": "CO-00727", "work_order_id": "WO-001776", "project_id": "PRJ-006",
    "amount": Decimal("17143.54"), "status": "approved", "reason": "owner_request",
    "submitted_at": datetime(2024, 4, 7), "decided_at": datetime(2024, 4, 22),
    "description": "Synthetic change order · owner request",
}


class FakeProjectRepository:
    def list_projects(self):
        return [PROJECT]

    def get_project(self, project_id):
        return PROJECT if project_id == "PRJ-006" else None

    def change_orders_by_reason(self, project_id):
        return [{"reason": "owner_request", "change_order_count": 1,
                 "approved_amount": Decimal("17143.54"), "pending_amount": Decimal("0")}]

    def recent_change_orders(self, project_id, limit=10):
        return [CHANGE_ORDER]

    def subcontractor_summary(self):
        return [{"subcontractor_id": "SUB-009", "subcontractor_name": "Tall Timber & Steel (synthetic)",
                 "trade": "Steel erection", "contract_type": "lump_sum", "work_order_count": 50,
                 "subcontractor_cost": Decimal("900000"), "overrun_count": 20,
                 "overrun_rate": Decimal("0.4"), "average_cost_variance_pct": Decimal("0.21")}]


class FakeWorkOrderService:
    def list_change_orders(self, work_order_id):
        return [CHANGE_ORDER] if work_order_id == "WO-001776" else None


def test_projects_endpoints() -> None:
    app.dependency_overrides[get_project_repository] = FakeProjectRepository
    try:
        client = TestClient(app)
        listing = client.get("/api/v1/projects")
        assert listing.status_code == 200
        body = listing.json()
        assert body["totals"]["project_count"] == 1
        assert Decimal(body["items"][0]["revised_budget"]) == Decimal("16619592.68")

        detail = client.get("/api/v1/projects/PRJ-006")
        assert detail.status_code == 200
        assert detail.json()["recent_change_orders"][0]["change_order_id"] == "CO-00727"
        assert client.get("/api/v1/projects/PRJ-999").status_code == 404

        subs = client.get("/api/v1/subcontractors/summary")
        assert subs.status_code == 200
        assert subs.json()["items"][0]["trade"] == "Steel erection"
    finally:
        app.dependency_overrides.pop(get_project_repository, None)


def test_work_order_change_orders() -> None:
    previous = app.dependency_overrides.get(get_work_order_service)
    app.dependency_overrides[get_work_order_service] = FakeWorkOrderService
    try:
        client = TestClient(app)
        response = client.get("/api/v1/work-orders/WO-001776/change-orders")
        assert response.status_code == 200
        assert response.json()[0]["status"] == "approved"
        assert client.get("/api/v1/work-orders/WO-999999/change-orders").status_code == 404
    finally:
        if previous is None:
            app.dependency_overrides.pop(get_work_order_service, None)
        else:
            app.dependency_overrides[get_work_order_service] = previous
