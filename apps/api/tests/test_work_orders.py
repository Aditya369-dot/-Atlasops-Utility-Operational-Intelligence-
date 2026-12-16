from decimal import Decimal

from fastapi.testclient import TestClient

from app.main import app
from app.ml import FeatureContractError, ModelUnavailableError, get_cost_overrun_predictor
from app.schemas import (
    AssetEvidence,
    WorkOrderInvestigationResponse,
    WorkOrderListResponse,
    WorkOrderSummaryResponse,
    WorkOrderRiskResponse,
    WorkOrderTrackingResponse,
)
from app.services.work_orders import get_work_order_service


RECORD = WorkOrderInvestigationResponse(
    work_order={
        "work_order_id": "WO-000004",
        "work_type": "change_order",
        "priority": "urgent",
        "status": "completed",
        "description": "Synthetic change-order rework",
    },
    cost={
        "estimated_cost": Decimal("100.00"),
        "committed_cost": Decimal("110.00"),
        "actual_cost": Decimal("140.00"),
        "cost_variance": Decimal("40.00"),
        "cost_variance_pct": Decimal("0.40"),
        "significant_cost_overrun": True,
    },
    labor={
        "estimated_hours": Decimal("8.0"),
        "actual_hours": Decimal("10.0"),
        "labor_variance_hours": Decimal("2.0"),
        "labor_variance_pct": Decimal("0.25"),
        "crew_name": "Atlas Crew 01",
        "experience_level": "experienced",
    },
    materials={
        "material_line_count": 2,
        "material_shortage_flag": True,
        "shortage_line_count": 1,
    },
    asset={
        "asset_id": "EQP-0001",
        "asset_type": "structural_steel",
        "condition": "fair",
        "criticality": "high",
        "failure_count": 1,
        "asset_age_years": 12,
        "maintenance_event_count": 3,
        "incident_count": 1,
    },
    location={"location_id": "LOC-001", "region": "north"},
)


class FakeWorkOrderService:
    last_list_call: dict | None = None

    def get_investigation(
        self, work_order_id: str
    ) -> WorkOrderInvestigationResponse | None:
        return RECORD if work_order_id == "WO-000004" else None

    def get_asset_history(self, asset_id: str) -> AssetEvidence | None:
        return RECORD.asset if asset_id == "EQP-0001" else None

    def list_work_orders(self, **kwargs) -> WorkOrderListResponse:
        self.last_list_call = kwargs
        page = kwargs["page"]
        page_size = kwargs["page_size"]
        return WorkOrderListResponse(
            items=[{
                "work_order_id": "WO-000004",
                "work_type": "change_order",
                "priority": "urgent",
                "status": "completed",
                "asset_id": "EQP-0001",
                "asset_type": "structural_steel",
                "condition": "fair",
                "crew_name": "Atlas Crew 01",
                "experience_level": "experienced",
                "estimated_cost": Decimal("100.00"),
                "actual_cost": Decimal("140.00"),
                "cost_variance": Decimal("40.00"),
                "cost_variance_pct": Decimal("0.40"),
                "significant_cost_overrun": True,
                "material_shortage_flag": True,
            }],
            pagination={
                "page": page,
                "page_size": page_size,
                "total_items": 42,
                "total_pages": (42 + page_size - 1) // page_size,
            },
        )

    def get_summary(self) -> WorkOrderSummaryResponse:
        return WorkOrderSummaryResponse(
            total_work_orders=5000,
            significant_overrun_count=1356,
            significant_overrun_pct=Decimal("0.2712"),
            total_estimated_cost=Decimal("1000.00"),
            total_actual_cost=Decimal("1100.00"),
            total_cost_variance=Decimal("100.00"),
            average_cost_variance_pct=Decimal("0.10"),
        )

    def get_risk(self, work_order_id: str) -> WorkOrderRiskResponse | None:
        if work_order_id != "WO-000004":
            return None
        return WorkOrderRiskResponse(
            work_order_id=work_order_id,
            cost_overrun_probability=0.82,
            risk_band="high",
            model={"model_type": "LogisticRegression", "model_version": "v1"},
        )

    def get_tracking(self, work_order_id: str) -> WorkOrderTrackingResponse | None:
        if work_order_id != "WO-000004":
            return None
        return WorkOrderTrackingResponse(work_order_id=work_order_id, points=[
            {"snapshot_date": "2025-01-01T00:00:00", "status": "in_progress", "percent_complete": "25", "estimated_cost": "100", "actual_cost_to_date": "20", "committed_cost_to_date": "35", "cost_variance_pct_to_date": "-0.8", "predicted_overrun_probability": 0.4, "predicted_risk_band": "medium"},
            {"snapshot_date": "2025-01-08T00:00:00", "status": "completed", "percent_complete": "100", "estimated_cost": "100", "actual_cost_to_date": "140", "committed_cost_to_date": "140", "cost_variance_pct_to_date": "0.4", "predicted_overrun_probability": 0.82, "predicted_risk_band": "high"},
        ])


fake_service = FakeWorkOrderService()


def override_service() -> FakeWorkOrderService:
    return fake_service


app.dependency_overrides[get_work_order_service] = override_service
client = TestClient(app)


def test_get_work_order_investigation() -> None:
    response = client.get("/api/v1/work-orders/WO-000004/investigation")

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {
        "work_order", "cost", "labor", "materials", "asset", "location",
        "project", "subcontractor", "change_orders",
    }
    assert body["work_order"]["work_order_id"] == "WO-000004"
    assert body["cost"]["significant_cost_overrun"] is True


def test_missing_work_order_returns_404() -> None:
    response = client.get("/api/v1/work-orders/DOES-NOT-EXIST/investigation")

    assert response.status_code == 404
    assert response.json() == {"detail": "Work order not found"}


def test_default_work_order_list() -> None:
    response = client.get("/api/v1/work-orders")

    assert response.status_code == 200
    assert len(response.json()["items"]) == 1
    assert fake_service.last_list_call["sort_by"] == "cost_variance_pct"
    assert fake_service.last_list_call["sort_order"] == "desc"


def test_page_and_page_size() -> None:
    response = client.get("/api/v1/work-orders?page=2&page_size=10")

    assert response.status_code == 200
    assert response.json()["pagination"] == {
        "page": 2, "page_size": 10, "total_items": 42, "total_pages": 5
    }


def test_maximum_page_size_validation() -> None:
    assert client.get("/api/v1/work-orders?page_size=101").status_code == 422


def test_status_filter() -> None:
    response = client.get("/api/v1/work-orders?status=completed")

    assert response.status_code == 200
    assert fake_service.last_list_call["filters"]["status"] == "completed"


def test_significant_overrun_filter() -> None:
    response = client.get("/api/v1/work-orders?significant_cost_overrun=true")

    assert response.status_code == 200
    assert fake_service.last_list_call["filters"]["significant_cost_overrun"] is True


def test_material_shortage_filter() -> None:
    response = client.get("/api/v1/work-orders?material_shortage_flag=false")

    assert response.status_code == 200
    assert fake_service.last_list_call["filters"]["material_shortage_flag"] is False


def test_region_filter() -> None:
    response = client.get("/api/v1/work-orders?region=north")

    assert response.status_code == 200
    assert fake_service.last_list_call["filters"]["region"] == "north"


def test_minimum_cost_variance_filter() -> None:
    response = client.get("/api/v1/work-orders?min_cost_variance_pct=0.25")

    assert response.status_code == 200
    assert fake_service.last_list_call["filters"]["min_cost_variance_pct"] == Decimal("0.25")


def test_valid_descending_sort() -> None:
    response = client.get("/api/v1/work-orders?sort_by=actual_cost&sort_order=desc")

    assert response.status_code == 200
    assert fake_service.last_list_call["sort_by"] == "actual_cost"
    assert fake_service.last_list_call["sort_order"] == "desc"


def test_invalid_sort_by() -> None:
    assert client.get("/api/v1/work-orders?sort_by=description").status_code == 422


def test_work_order_summary() -> None:
    response = client.get("/api/v1/work-orders/summary")

    assert response.status_code == 200
    assert response.json()["total_work_orders"] == 5000
    assert response.json()["significant_overrun_count"] == 1356


def test_work_order_risk_prediction() -> None:
    response = client.get("/api/v1/work-orders/WO-000004/risk")

    assert response.status_code == 200
    body = response.json()
    assert 0 <= body["cost_overrun_probability"] <= 1
    assert body["risk_band"] in {"low", "medium", "high"}
    assert body["model"] == {
        "model_type": "LogisticRegression", "model_version": "v1"
    }


def test_work_order_tracking_is_chronological() -> None:
    response = client.get("/api/v1/work-orders/WO-000004/tracking")
    assert response.status_code == 200
    points = response.json()["points"]
    assert len(points) == 2
    assert [point["snapshot_date"] for point in points] == sorted(point["snapshot_date"] for point in points)
    assert all(0 <= point["predicted_overrun_probability"] <= 1 for point in points)


def test_missing_work_order_tracking_returns_404() -> None:
    assert client.get("/api/v1/work-orders/DOES-NOT-EXIST/tracking").status_code == 404


def test_missing_work_order_risk_returns_404() -> None:
    response = client.get("/api/v1/work-orders/DOES-NOT-EXIST/risk")

    assert response.status_code == 404
    assert response.json() == {"detail": "Work order not found"}


def test_model_unavailable_is_sanitized() -> None:
    class UnavailableService(FakeWorkOrderService):
        def get_risk(self, work_order_id: str) -> None:
            raise ModelUnavailableError("private artifact detail")

    app.dependency_overrides[get_work_order_service] = UnavailableService
    try:
        response = client.get("/api/v1/work-orders/WO-000004/risk")
    finally:
        app.dependency_overrides[get_work_order_service] = override_service

    assert response.status_code == 503
    assert response.json() == {"detail": "Risk prediction is temporarily unavailable"}
    assert "artifact" not in response.text


def test_saved_model_feature_contract() -> None:
    predictor = get_cost_overrun_predictor()
    leakage_fields = {
        "actual_cost", "cost_variance", "cost_variance_pct",
        "significant_cost_overrun", "committed_cost", "actual_hours",
        "change_order_count", "approved_change_order_amount", "revised_budget",
    }

    assert len(predictor.feature_names) == 18
    assert {"subcontractor_contract_type", "pre_start_change_order_count"} <= set(predictor.feature_names)
    assert not (set(predictor.feature_names) & leakage_fields)
    try:
        predictor.predict({})
    except FeatureContractError:
        pass
    else:
        raise AssertionError("Missing features must fail the model contract")
