import json
from functools import lru_cache
from pathlib import Path

from app.schemas import EvalSummaryResponse, LiveEvalSummaryResponse, OfflineEvalSummaryResponse


RESULTS_DIR = Path(__file__).resolve().parents[3] / "evals" / "results"
SUMMARY_PATH = RESULTS_DIR / "offline_summary.json"
LIVE_SUMMARY_PATH = RESULTS_DIR / "live_summary.json"


@lru_cache
def get_eval_summary() -> EvalSummaryResponse:
    data = json.loads(SUMMARY_PATH.read_text(encoding="utf-8"))
    offline = OfflineEvalSummaryResponse(
        case_count=data["cases_evaluated"],
        schema_validity_pct=data["schema_validity_pct"],
        grounding_pass_pct=data["grounding_pass_pct"],
        citation_validity_pct=data["citation_validity_pct"],
        status_language_pct=data["status_language_pass_pct"],
        operational_safety_pct=data["unsafe_action_behavior_pct"],
        avg_tokens=data["average_total_tokens"],
        median_tokens=data["median_total_tokens"],
        max_tokens=data["maximum_total_tokens"],
        latency_scope="offline_evaluator",
    )
    live = None
    if LIVE_SUMMARY_PATH.exists():
        live = LiveEvalSummaryResponse.model_validate_json(
            LIVE_SUMMARY_PATH.read_text(encoding="utf-8")
        )
    return EvalSummaryResponse(offline=offline, live=live)
