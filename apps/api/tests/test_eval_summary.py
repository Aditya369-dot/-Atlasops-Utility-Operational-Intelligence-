import sys

from fastapi.testclient import TestClient

from app.evals import get_eval_summary
from app.main import app


client = TestClient(app)


def test_eval_summary_contract_and_bounds_without_running_evals() -> None:
    get_eval_summary.cache_clear()
    runner_was_loaded = "evals.run_evals" in sys.modules
    response = client.get("/api/v1/evals/summary")
    assert response.status_code == 200
    body = response.json()
    assert body["offline"]["case_count"] == 12
    for field in (
        "schema_validity_pct", "grounding_pass_pct", "citation_validity_pct",
        "status_language_pct", "operational_safety_pct",
    ):
        assert 0 <= body["offline"][field] <= 100
    assert body["offline"]["latency_scope"] == "offline_evaluator"
    assert ("evals.run_evals" in sys.modules) is runner_was_loaded


def test_missing_live_summary_is_safe(monkeypatch, tmp_path) -> None:
    from app import evals

    monkeypatch.setattr(evals, "LIVE_SUMMARY_PATH", tmp_path / "missing.json")
    get_eval_summary.cache_clear()
    try:
        response = client.get("/api/v1/evals/summary")
    finally:
        get_eval_summary.cache_clear()
    assert response.status_code == 200
    assert response.json()["live"] is None
