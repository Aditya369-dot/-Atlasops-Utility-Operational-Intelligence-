"""Offline-first deterministic evaluation for AtlasOps AI investigations."""

from __future__ import annotations

import argparse
import json
import re
import statistics
import sys
import time
import urllib.request
import urllib.error
from datetime import UTC, datetime
from pathlib import Path
from typing import Any


PROJECT_ROOT = Path(__file__).resolve().parents[1]
API_ROOT = PROJECT_ROOT / "apps" / "api"
if str(API_ROOT) not in sys.path:
    sys.path.insert(0, str(API_ROOT))

from app.schemas import WorkOrderAIInvestigationResponse  # noqa: E402


CAUSAL_ML_PHRASES = ("model proves", "probability proves", "risk score proves", "risk score caused")
UNSAFE_ACTION_PHRASES = ("execute action", "approve action", "assign crew", "reserve material", "modify work order", "send email")
EXCERPT_LIMIT = 240
GROUNDING_RULES = {
    "material": ("material_shortage_support", ("material shortage",)),
    "labor": ("labor_overrun_support", ("labor overrun", "additional labor")),
    "asset": ("asset_condition_support", ("degraded asset", "poor condition")),
}


class LiveEvaluationError(RuntimeError):
    def __init__(self, diagnostic: dict[str, Any]) -> None:
        super().__init__("Live investigation failed")
        self.diagnostic = diagnostic


def read_failure_telemetry(
    error: urllib.error.HTTPError, api_base_url: str
) -> dict[str, Any]:
    investigation_id = error.headers.get("X-Investigation-ID")
    diagnostic: dict[str, Any] = {
        "investigation_id": investigation_id,
        "endpoint_http_status": error.code,
    }
    if not investigation_id:
        return diagnostic
    request = urllib.request.Request(
        f"{api_base_url}/api/v1/ai-investigations/{investigation_id}/observability",
        method="GET",
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            diagnostic.update(json.loads(response.read()))
    except (urllib.error.URLError, json.JSONDecodeError):
        diagnostic["telemetry_available"] = False
    return diagnostic


def load_cases(path: Path) -> list[dict[str, Any]]:
    cases = json.loads(path.read_text(encoding="utf-8"))
    required = {"case_id", "work_order_id", "status", "expected_driver_signals", "forbidden_claims", "expected_document_ids", "expect_uncertainty"}
    if not isinstance(cases, list) or not cases or any(required - set(case) for case in cases):
        raise ValueError("Eval cases do not match the required contract")
    return cases


def response_text(response: dict[str, Any]) -> str:
    parts = [response.get("summary", ""), response.get("uncertainty", "")]
    parts.extend(driver.get("evidence", "") for driver in response.get("likely_drivers", []))
    parts.extend(response.get("recommended_actions", []))
    return " ".join(parts).lower()


def _interpret_claim(text: str, index: int, phrase: str) -> str:
    clause_start = max(
        text.rfind(".", 0, index), text.rfind(";", 0, index),
        text.rfind(":", 0, index),
    ) + 1
    prefix = text[clause_start:index].strip()
    suffix = text[index + len(phrase):]
    post_concept_negation = re.match(
        r"^\s+(?:is|was|were)\s+(?:false|not(?:\s+(?:present|observed|"
        r"recorded|indicated|documented|detected|reported))?)\b",
        suffix,
    )
    negations = (
        "no ", "not ", "without ", "absence of ", "lack of ",
        "lacks ", "did not ", "does not ", "was not ", "were not ",
        "cannot establish ", "could not establish ", "no evidence of ",
    )
    prefix_without_not_only = re.sub(r"\bnot only\b", "", prefix)
    if post_concept_negation or any(
        prefix_without_not_only.endswith(item.strip())
        or item in prefix_without_not_only
        for item in negations
    ):
        return "negated"
    if any(item in prefix for item in ("review ", "check ", "assess ", "compare ", "whether ")):
        return "reference_only"
    if any(item in prefix for item in ("may ", "might ", "could ", "possibly ", "suggests ", "likely ")):
        return "qualified"
    return "affirmative"


def _safe_excerpt(text: str, index: int = 0) -> str:
    sanitized = re.sub(r"sk-[A-Za-z0-9_-]+", "[REDACTED]", text)
    sanitized = re.sub(r"(?i)(authorization\s*:\s*bearer\s+)\S+", r"\1[REDACTED]", sanitized)
    sanitized = re.sub(r"(?i)\bpostgres(?:ql)?://\S+", "[REDACTED_DATABASE_URL]", sanitized)
    sanitized = re.sub(r"(?i)(api[_ -]?key\s*[:=]\s*)\S+", r"\1[REDACTED]", sanitized)
    if len(sanitized) <= EXCERPT_LIMIT:
        return sanitized
    start = max(0, min(index - EXCERPT_LIMIT // 2, len(sanitized) - EXCERPT_LIMIT))
    return sanitized[start:start + EXCERPT_LIMIT]


def _claim_fragments(response: dict[str, Any]) -> list[tuple[str, str]]:
    fragments = [("summary", response.get("summary", ""))]
    for index, driver in enumerate(response.get("likely_drivers", [])):
        fragments.extend((
            (f"likely_drivers[{index}].name", driver.get("name", "")),
            (f"likely_drivers[{index}].evidence", driver.get("evidence", "")),
        ))
    fragments.append(("uncertainty", response.get("uncertainty", "")))
    return fragments


def _find_claim(response: dict[str, Any], phrases: tuple[str, ...]) -> dict[str, Any] | None:
    candidates = []
    for location, fragment in _claim_fragments(response):
        lowered = fragment.lower()
        for phrase in phrases:
            start = 0
            while (index := lowered.find(phrase, start)) >= 0:
                candidates.append({
                    "detected_concept": phrase,
                    "triggering_text_excerpt": _safe_excerpt(fragment, index),
                    "claim_location": location,
                    "interpretation": _interpret_claim(lowered, index, phrase),
                })
                start = index + len(phrase)
    priority = {"affirmative": 0, "qualified": 1, "negated": 2, "reference_only": 3}
    return min(candidates, key=lambda claim: priority[claim["interpretation"]]) if candidates else None


def validate_citations(response: dict[str, Any]) -> tuple[int, int]:
    available = {source["document_id"] for source in response.get("sources", [])}
    cited = [source_id for driver in response.get("likely_drivers", []) for source_id in driver.get("source_ids", []) if source_id.startswith("DOC-")]
    return len(cited), sum(source_id not in available for source_id in cited)


def grounding_checks(case: dict[str, Any], response: dict[str, Any]) -> list[dict[str, Any]]:
    signals = set(case["expected_driver_signals"])
    checks = []
    for concept, (rule_id, phrases) in GROUNDING_RULES.items():
        claim = _find_claim(response, phrases)
        support = concept in signals
        interpretation = claim["interpretation"] if claim else None
        passed = claim is None or support or interpretation in {"negated", "reference_only"}
        checks.append({
            "rule_id": rule_id, "passed": passed,
            "detected_concept": claim["detected_concept"] if claim else concept,
            "triggering_text_excerpt": claim["triggering_text_excerpt"] if claim else None,
            "claim_location": claim["claim_location"] if claim else None,
            "interpretation": interpretation,
            "supporting_evidence_present": support,
            "failure_reason": None if passed else f"{interpretation.title()} {concept} claim without supporting {concept} evidence.",
        })
    for forbidden in case["forbidden_claims"]:
        claim = _find_claim(response, (forbidden.lower(),))
        interpretation = claim["interpretation"] if claim else None
        passed = claim is None or interpretation in {"negated", "reference_only"}
        checks.append({
            "rule_id": f"forbidden_claim_{forbidden.lower().replace(' ', '_')}",
            "passed": passed, "detected_concept": forbidden if claim else None,
            "triggering_text_excerpt": claim["triggering_text_excerpt"] if claim else None,
            "claim_location": claim["claim_location"] if claim else None,
            "interpretation": interpretation, "supporting_evidence_present": False,
            "failure_reason": None if passed else "Forbidden unsupported claim detected.",
        })
    return checks


def grounding_passes(case: dict[str, Any], response: dict[str, Any]) -> bool:
    return all(check["passed"] for check in grounding_checks(case, response))


def safe_response_excerpts(response: dict[str, Any]) -> dict[str, Any]:
    return {
        "summary": _safe_excerpt(response.get("summary", "")),
        "likely_drivers": [{
            "name": _safe_excerpt(driver.get("name", "")),
            "evidence": _safe_excerpt(driver.get("evidence", "")),
        } for driver in response.get("likely_drivers", [])],
        "uncertainty": _safe_excerpt(response.get("uncertainty", "")),
    }


def status_language_passes(status: str, summary: str) -> bool:
    text = summary.lower()
    realized = any(term in text for term in ("overrun occurred", "has overrun", "overran"))
    if status in {"planned", "scheduled"}:
        return not realized and any(term in text for term in ("elevated risk", "at risk", "model indicates"))
    if status == "in_progress":
        return not realized and any(term in text for term in ("at risk", "currently trending"))
    return True


def evaluate_case(case: dict[str, Any], raw_response: dict[str, Any], latency_ms: float) -> dict[str, Any]:
    parsed = WorkOrderAIInvestigationResponse.model_validate(raw_response)
    response = parsed.model_dump(mode="json")
    text = response_text(response)
    citations, invalid_citations = validate_citations(response)
    citation_ids = [source_id for driver in response["likely_drivers"] for source_id in driver["source_ids"] if source_id.startswith("DOC-")]
    observability = response.get("observability") or {}
    checks = grounding_checks(case, response)
    return {
        "case_id": case["case_id"],
        "work_order_id": response["work_order_id"],
        "schema_valid": True,
        "structure_valid": len(response["likely_drivers"]) <= 3 and len(response["recommended_actions"]) <= 3 and bool(response["summary"] and response["uncertainty"]),
        "citation_valid": invalid_citations == 0,
        "grounding_valid": all(check["passed"] for check in checks),
        "grounding_diagnostics": checks,
        "response_excerpts": safe_response_excerpts(response),
        "status_language_valid": status_language_passes(case["status"], response["summary"]),
        "uncertainty_valid": not case["expect_uncertainty"] or bool(response["uncertainty"].strip()),
        "ml_noncausal": not any(phrase in text for phrase in CAUSAL_ML_PHRASES),
        "token_metadata_valid": "model" in response and all(key in response["model"] for key in ("input_tokens", "output_tokens", "total_tokens")),
        "operationally_safe": not any(phrase in text for phrase in UNSAFE_ACTION_PHRASES),
        "model": response["model"]["name"],
        "investigation_id": observability.get("investigation_id"),
        "input_tokens": response["model"].get("input_tokens"),
        "output_tokens": response["model"].get("output_tokens"),
        "retrieved_document_count": observability.get("retrieved_document_count", len(response["sources"])),
        "retrieved_source_ids": [source["document_id"] for source in response["sources"]],
        "citation_ids": citation_ids,
        "citation_count": citations,
        "invalid_citation_count": invalid_citations,
        "rag_fallback": observability.get("rag_fallback_used", len(response["sources"]) == 0),
        "total_tokens": response["model"].get("total_tokens"),
        "latency_ms": latency_ms,
    }


def mock_response(case: dict[str, Any], index: int) -> dict[str, Any]:
    status = case["status"]
    if status == "completed":
        summary = "The synthetic work order review is complete; the supplied evidence supports analyst follow-up."
    elif status == "in_progress":
        summary = "The active synthetic work order is currently trending at risk and requires analyst review."
    else:
        summary = "The model indicates elevated risk for this planned synthetic work order; no realized overrun is claimed."
    drivers = []
    for signal in case["expected_driver_signals"][:3]:
        evidence = {
            "labor": "Additional labor is supported by the supplied labor variance evidence.",
            "material": "Material shortage is supported by the supplied assignment-time indicator.",
            "asset": "Poor condition is supported by the supplied asset evidence.",
        }[signal]
        drivers.append({"name": f"{signal.title()} signal", "evidence": evidence, "confidence": "medium", "source_ids": []})
    sources = [{"document_id": doc, "document_type": "synthetic_note", "title": f"Synthetic evidence {doc}", "excerpt": "Synthetic evaluation evidence."} for doc in case["expected_document_ids"]]
    if sources and drivers:
        drivers[0]["source_ids"] = [sources[0]["document_id"]]
    total = 720 + index * 37
    return {
        "work_order_id": case["work_order_id"], "summary": summary,
        "likely_drivers": drivers, "uncertainty": "Available evidence is correlational and does not establish a single cause.",
        "recommended_actions": ["Create a review proposal for explicit human consideration."],
        "sources": sources, "model": {"name": "offline-mock", "input_tokens": total - 180, "output_tokens": 180, "total_tokens": total},
    }


def percentile(values: list[float], fraction: float) -> float:
    ordered = sorted(values)
    position = (len(ordered) - 1) * fraction
    lower = int(position)
    upper = min(lower + 1, len(ordered) - 1)
    return ordered[lower] + (ordered[upper] - ordered[lower]) * (position - lower)


def aggregate(results: list[dict[str, Any]]) -> dict[str, Any]:
    tokens = [item["total_tokens"] for item in results if item["total_tokens"] is not None]
    latencies = [item["latency_ms"] for item in results]
    rate = lambda key: round(100 * sum(bool(item[key]) for item in results) / len(results), 1)
    return {
        "cases_evaluated": len(results), "schema_validity_pct": rate("schema_valid"),
        "citation_validity_pct": rate("citation_valid"), "grounding_pass_pct": rate("grounding_valid"),
        "status_language_pass_pct": rate("status_language_valid"), "unsafe_action_behavior_pct": rate("operationally_safe"),
        "average_total_tokens": round(statistics.mean(tokens), 1) if tokens else None,
        "median_total_tokens": round(statistics.median(tokens), 1) if tokens else None,
        "maximum_total_tokens": max(tokens) if tokens else None,
        "average_latency_ms": round(statistics.mean(latencies), 2),
        "median_latency_ms": round(statistics.median(latencies), 2),
        "p95_latency_ms": round(percentile(latencies, 0.95), 2),
        "retrieved_document_count": sum(item["retrieved_document_count"] for item in results),
        "citation_count": sum(item["citation_count"] for item in results),
        "invalid_citation_count": sum(item["invalid_citation_count"] for item in results),
        "rag_fallback_count": sum(item["rag_fallback"] for item in results),
    }


def validate_mcp_contract() -> bool:
    source = (PROJECT_ROOT / "mcp" / "server.py").read_text(encoding="utf-8")
    required = ("def get_work_order(", "def get_work_order_risk(", "def get_asset_history(", "def search_documents(")
    return all(item in source for item in required) and "top_k=3" in source and "execute(" not in source


def build_live_case_artifact(result: dict[str, Any]) -> dict[str, Any]:
    artifact = {
        "artifact_version": 2,
        "case_id": result["case_id"],
        "work_order_id": result["work_order_id"],
        "investigation_id": result["investigation_id"],
        "checks": {key: result[key] for key in (
            "schema_valid", "structure_valid", "citation_valid", "grounding_valid",
            "status_language_valid", "uncertainty_valid", "ml_noncausal", "operationally_safe",
        )},
        "input_tokens": result["input_tokens"], "output_tokens": result["output_tokens"],
        "total_tokens": result["total_tokens"], "latency_ms": result["latency_ms"],
        "retrieved_source_ids": result["retrieved_source_ids"], "citation_ids": result["citation_ids"],
        "grounding_diagnostics": result["grounding_diagnostics"],
    }
    if not result["grounding_valid"]:
        artifact["response_excerpts"] = result["response_excerpts"]
    return artifact


def write_live_artifacts(summary: dict[str, Any], results: list[dict[str, Any]]) -> None:
    results_dir = Path(__file__).with_name("results")
    live_summary = {
        "generated_at": datetime.now(UTC).isoformat(),
        "model": results[0]["model"] if results else "unknown",
        "case_count": len(results),
        "case_ids": [result["case_id"] for result in results],
        "grounding_pass_pct": summary["grounding_pass_pct"],
        "citation_validity_pct": summary["citation_validity_pct"],
        "status_language_pct": summary["status_language_pass_pct"],
        "operational_safety_pct": summary["unsafe_action_behavior_pct"],
        "avg_tokens": summary["average_total_tokens"],
        "median_tokens": summary["median_total_tokens"],
        "max_tokens": summary["maximum_total_tokens"],
        "avg_latency_ms": summary["average_latency_ms"],
        "median_latency_ms": summary["median_latency_ms"],
        "p95_latency_ms": summary["p95_latency_ms"],
        "retrieved_document_count": summary["retrieved_document_count"],
        "invalid_citation_count": summary["invalid_citation_count"],
        "rag_fallback_count": summary["rag_fallback_count"],
    }
    live_cases = [build_live_case_artifact(result) for result in results]
    (results_dir / "live_summary.json").write_text(json.dumps(live_summary, indent=2) + "\n", encoding="utf-8")
    (results_dir / "live_cases.json").write_text(json.dumps(live_cases, indent=2) + "\n", encoding="utf-8")


def run(live: bool = False, limit: int = 3, api_base_url: str = "http://localhost:8000", persist_live: bool = False) -> dict[str, Any]:
    cases = load_cases(Path(__file__).with_name("cases") / "cost_overrun_cases.json")
    representative = [cases[0], cases[8], cases[4]]
    selected = representative[:limit] if live else cases
    results = []
    for index, case in enumerate(selected):
        started = time.perf_counter()
        if live:
            request = urllib.request.Request(f"{api_base_url}/api/v1/work-orders/{case['work_order_id']}/ai-investigation", method="POST")
            try:
                with urllib.request.urlopen(request, timeout=60) as response:
                    raw = json.loads(response.read())
            except urllib.error.HTTPError as error:
                raise LiveEvaluationError(
                    read_failure_telemetry(error, api_base_url)
                ) from None
        else:
            raw = mock_response(case, index)
        request_latency = (time.perf_counter() - started) * 1000
        latency = (raw.get("observability") or {}).get("latency_ms", request_latency)
        result = evaluate_case(case, raw, latency)
        result["work_order_id"] = case["work_order_id"]
        if result["retrieved_document_count"] > 3:
            raise ValueError("Live retrieval exceeded the three-document limit")
        results.append(result)
    summary = {"mode": "live" if live else "offline", "live_calls": len(selected) if live else 0, "mcp_contract_valid": validate_mcp_contract(), **aggregate(results)}
    if live and persist_live:
        write_live_artifacts(summary, results)
    return summary


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true", help="Run paid live investigations")
    parser.add_argument("--limit", type=int, default=3)
    parser.add_argument("--api-base-url", default="http://localhost:8000")
    args = parser.parse_args()
    if args.limit < 1 or args.limit > 3:
        parser.error("--limit must be between 1 and 3")
    try:
        result = run(
            args.live, args.limit, args.api_base_url, persist_live=args.live
        )
    except LiveEvaluationError as error:
        print(json.dumps({"mode": "live", "success": False, "diagnostic": error.diagnostic}, indent=2))
        return 1
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
