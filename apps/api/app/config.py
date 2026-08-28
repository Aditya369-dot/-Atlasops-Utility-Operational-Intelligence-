import logging
import os
from typing import Literal, TypedDict

from dotenv import load_dotenv
from sqlalchemy import text

from app.db import PROJECT_ROOT, get_engine
from app.ml import ARTIFACT_DIR, ModelUnavailableError, get_cost_overrun_predictor


logger = logging.getLogger(__name__)
DependencyStatus = Literal["ok", "unavailable"]


class ReadinessStatus(TypedDict):
    status: Literal["ready", "degraded", "not_ready"]
    core_app: Literal["available", "unavailable"]
    database: DependencyStatus
    ml: DependencyStatus
    rag: DependencyStatus
    ai_configured: bool


def load_runtime_environment() -> None:
    load_dotenv(PROJECT_ROOT / ".env.local", override=False)


def startup_configuration_issues() -> list[str]:
    load_runtime_environment()
    issues = []
    if not os.getenv("DATABASE_URL"):
        issues.append("DATABASE_URL is not configured; core data APIs are unavailable")
    model_files = (
        ARTIFACT_DIR / "cost_overrun_model.joblib",
        ARTIFACT_DIR / "cost_overrun_model_metadata.json",
    )
    if not all(path.is_file() for path in model_files):
        issues.append("ML artifacts are unavailable; risk scoring is unavailable")
    if not (os.getenv("OPENAI_API_KEY") and os.getenv("OPENAI_MODEL")):
        issues.append("OpenAI is not configured; AI investigations are unavailable")
    if not os.getenv("OPENAI_API_KEY"):
        issues.append("RAG embeddings are not configured; document retrieval is unavailable")
    return issues


def log_startup_configuration() -> None:
    for issue in startup_configuration_issues():
        logger.warning(issue)


def get_readiness() -> ReadinessStatus:
    load_runtime_environment()
    database: DependencyStatus = "unavailable"
    rag: DependencyStatus = "unavailable"
    try:
        with get_engine().connect() as connection:
            connection.execute(text("select 1"))
            database = "ok"
            rag_table = connection.execute(
                text("select to_regclass('rag.document_chunks')")
            ).scalar_one_or_none()
            if rag_table and os.getenv("OPENAI_API_KEY"):
                rag = "ok"
    except Exception:
        logger.warning("Database readiness check failed")

    ml: DependencyStatus = "unavailable"
    try:
        get_cost_overrun_predictor()
        ml = "ok"
    except ModelUnavailableError:
        logger.warning("ML readiness check failed")

    ai_configured = bool(os.getenv("OPENAI_API_KEY") and os.getenv("OPENAI_MODEL"))
    core_available = database == "ok" and ml == "ok"
    status: Literal["ready", "degraded", "not_ready"]
    if not core_available:
        status = "not_ready"
    elif rag != "ok" or not ai_configured:
        status = "degraded"
    else:
        status = "ready"
    return {
        "status": status,
        "core_app": "available" if core_available else "unavailable",
        "database": database,
        "ml": ml,
        "rag": rag,
        "ai_configured": ai_configured,
    }
