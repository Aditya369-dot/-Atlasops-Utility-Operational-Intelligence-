from fastapi.testclient import TestClient

from app import main
from app.main import app


client = TestClient(app)


def test_health() -> None:
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "atlasops-api"}


def test_ready_reports_available_dependencies_without_external_ai_call(monkeypatch) -> None:
    monkeypatch.setattr(main, "get_readiness", lambda: {
        "status": "ready", "core_app": "available", "database": "ok",
        "ml": "ok", "rag": "ok", "ai_configured": True,
    })

    response = client.get("/ready")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ready", "core_app": "available", "database": "ok",
        "ml": "ok", "rag": "ok", "ai_configured": True,
    }


def test_ready_returns_503_only_when_core_is_unavailable(monkeypatch) -> None:
    monkeypatch.setattr(main, "get_readiness", lambda: {
        "status": "not_ready", "core_app": "unavailable",
        "database": "unavailable", "ml": "ok", "rag": "unavailable",
        "ai_configured": False,
    })

    response = client.get("/ready")

    assert response.status_code == 503
    assert response.json()["ai_configured"] is False
