import importlib.util
from pathlib import Path
from types import SimpleNamespace

import pytest


SERVER_PATH = Path(__file__).with_name("server.py")
SPEC = importlib.util.spec_from_file_location("atlasops_mcp_server", SERVER_PATH)
assert SPEC and SPEC.loader
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class Dumpable:
    def __init__(self, value):
        self.value = value

    def model_dump(self, mode="python"):
        return self.value


class FakeService:
    def get_investigation(self, work_order_id):
        if work_order_id != "WO-TEST":
            return None
        return Dumpable({"work_order": {"work_order_id": work_order_id}})

    def get_risk(self, work_order_id):
        if work_order_id != "WO-TEST":
            return None
        return Dumpable({
            "work_order_id": work_order_id,
            "cost_overrun_probability": 0.82,
            "risk_band": "high",
            "model": {"model_type": "LogisticRegression", "model_version": "v1"},
        })

    def get_asset_history(self, asset_id):
        if asset_id != "EQP-TEST":
            return None
        return Dumpable({
            "asset_id": asset_id,
            "asset_type": "structural_steel",
            "condition": "fair",
            "criticality": "high",
            "asset_age_years": 12,
            "failure_count": 1,
            "maintenance_event_count": 3,
            "incident_count": 1,
        })


class FakeRetriever:
    def __init__(self, chunks):
        self.chunks = chunks
        self.parameters = None

    def retrieve(self, **kwargs):
        self.parameters = kwargs
        return self.chunks


@pytest.fixture(autouse=True)
def services(monkeypatch):
    retriever = FakeRetriever([
        SimpleNamespace(
            document_id=f"DOC-{index}",
            document_type="work_order_note",
            title=f"Synthetic note {index}",
            content="Short synthetic evidence.",
            relationship="work_order",
        ) for index in range(4)
    ])
    monkeypatch.setattr(MODULE, "get_work_order_service", lambda: FakeService())
    monkeypatch.setattr(MODULE, "get_document_retriever", lambda: retriever)
    return retriever


def test_get_work_order_valid_and_invalid() -> None:
    assert MODULE.get_work_order("WO-TEST")["work_order"]["work_order_id"] == "WO-TEST"
    with pytest.raises(MODULE.AtlasOpsToolError, match="Work order not found"):
        MODULE.get_work_order("WO-MISSING")


def test_get_work_order_risk_contract() -> None:
    result = MODULE.get_work_order_risk("WO-TEST")
    assert 0 <= result["cost_overrun_probability"] <= 1
    assert result["risk_band"] in {"low", "medium", "high"}
    assert set(result["model"]) == {"model_type", "model_version"}


def test_get_asset_history_is_compact() -> None:
    result = MODULE.get_asset_history("EQP-TEST")
    assert result["asset_id"] == "EQP-TEST"
    assert set(result) == {
        "asset_id", "asset_type", "condition", "criticality",
        "asset_age_years", "failure_count", "maintenance_event_count",
        "incident_count",
    }
    with pytest.raises(MODULE.AtlasOpsToolError, match="Asset not found"):
        MODULE.get_asset_history("EQP-MISSING")


def test_search_documents_caps_results_and_filters_metadata(services) -> None:
    results = MODULE.search_documents(
        "labor variance", work_order_id="WO-TEST", asset_id="EQP-TEST"
    )
    assert len(results) == 3
    assert services.parameters["work_order_id"] == "WO-TEST"
    assert services.parameters["asset_id"] == "EQP-TEST"
    assert services.parameters["top_k"] == 3
    assert all(len(result["excerpt"]) <= 240 for result in results)


def test_search_documents_no_result_case(monkeypatch) -> None:
    monkeypatch.setattr(
        MODULE, "get_document_retriever", lambda: FakeRetriever([])
    )
    assert MODULE.search_documents("no matching synthetic evidence") == []
