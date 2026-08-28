import importlib.util
import io
import json
import urllib.error
from email.message import Message
from pathlib import Path

import pytest


MODULE_PATH = Path(__file__).with_name("run_evals.py")
SPEC = importlib.util.spec_from_file_location("atlasops_evals", MODULE_PATH)
assert SPEC and SPEC.loader
EVALS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(EVALS)
from app.schemas import LiveEvalSummaryResponse  # noqa: E402
CASES_PATH = Path(__file__).with_name("cases") / "cost_overrun_cases.json"
EVAL_005_TRIGGERING_EXCERPT = (
    "31.59) were slightly below estimated hours (32.12), so the cost variance "
    "is unlikely to be driven by labor hours. Since material shortage is false "
    "and material line count is 1, the overrun likely came from other cost "
    "components, but the exa"
)


def test_eval_case_parsing() -> None:
    cases = EVALS.load_cases(CASES_PATH)
    assert len(cases) == 12
    assert len({case["work_order_id"] for case in cases}) == 12
    source_ids = {
        line.split(",", 1)[0]
        for line in (EVALS.PROJECT_ROOT / "data" / "synthetic" / "v1" / "work_orders.csv").read_text(encoding="utf-8").splitlines()[1:]
    }
    assert all(case["work_order_id"] in source_ids for case in cases)


def test_citation_validation() -> None:
    response = {"sources": [{"document_id": "DOC-1"}], "likely_drivers": [{"source_ids": ["DOC-1", "DOC-BAD"]}]}
    assert EVALS.validate_citations(response) == (2, 1)


def test_grounding_and_forbidden_claim_rules() -> None:
    case = EVALS.load_cases(CASES_PATH)[6]
    unsupported = EVALS.mock_response(case, 0)
    unsupported["summary"] += " Material shortage and weather caused it."
    assert not EVALS.grounding_passes(case, unsupported)


def test_eval_009_negated_material_shortage_is_grounded() -> None:
    case = EVALS.load_cases(CASES_PATH)[8]
    response = EVALS.mock_response(case, 0)
    response["uncertainty"] = (
        "No assignment-time material shortage was recorded; cost attribution "
        "remains uncertain."
    )
    assert EVALS.grounding_passes(case, response)


def test_eval_005_negated_labor_and_material_claims_are_grounded() -> None:
    case = EVALS.load_cases(CASES_PATH)[4]
    response = EVALS.mock_response(case, 0)
    response["summary"] += " No additional labor was recorded."
    response["uncertainty"] = "There is no evidence of material shortage."
    response["recommended_actions"] = [
        "Review labor overrun and material shortage records."
    ]
    assert EVALS.grounding_passes(case, response)


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("No material shortage was observed.", "negated"),
        ("Material shortage is false.", "negated"),
        ("Material shortage was not observed.", "negated"),
        ("Material shortage is not present.", "negated"),
        ("Labor overrun was not observed.", "negated"),
        ("Material shortage contributed to the cost overrun.", "affirmative"),
        ("Material shortage may have contributed.", "affirmative"),
        ("Not only was there a material shortage, labor also increased.", "affirmative"),
    ],
)
def test_grounded_concept_interpretation(text: str, expected: str) -> None:
    phrase = "labor overrun" if "labor overrun" in text.lower() else "material shortage"
    claim = EVALS._find_claim({"summary": text}, (phrase,))
    assert claim is not None
    assert claim["interpretation"] == expected


def test_eval_005_triggering_excerpt_is_negated() -> None:
    claim = EVALS._find_claim(
        {"summary": EVAL_005_TRIGGERING_EXCERPT}, ("material shortage",)
    )
    assert claim is not None
    assert claim["interpretation"] == "negated"


def test_unsupported_positive_claims_still_fail_grounding() -> None:
    case = EVALS.load_cases(CASES_PATH)[4]
    response = EVALS.mock_response(case, 0)
    response["summary"] += " Additional labor contributed to the overrun."
    assert not EVALS.grounding_passes(case, response)


def test_affirmative_claim_is_not_hidden_by_earlier_negation() -> None:
    case = EVALS.load_cases(CASES_PATH)[4]
    response = EVALS.mock_response(case, 0)
    response["summary"] += (
        " No additional labor was recorded initially. Additional labor later "
        "contributed to the overrun."
    )
    checks = EVALS.grounding_checks(case, response)
    labor = next(check for check in checks if check["rule_id"] == "labor_overrun_support")
    assert labor["passed"] is False
    assert labor["interpretation"] == "affirmative"


def test_qualified_supported_inference_passes_grounding() -> None:
    case = EVALS.load_cases(CASES_PATH)[4]
    response = EVALS.mock_response(case, 0)
    response["summary"] += (
        " Poor condition may be associated with execution difficulty, but the "
        "evidence does not prove causation."
    )
    assert EVALS.grounding_passes(case, response)


def test_failed_grounding_artifact_records_safe_excerpt_and_location() -> None:
    case = EVALS.load_cases(CASES_PATH)[4]
    response = EVALS.mock_response(case, 0)
    response["summary"] = (
        "Additional labor likely contributed. API_KEY=sk-test-secret " + "x" * 300
    )
    response["prompt"] = "HIDDEN_SYSTEM_PROMPT"
    result = EVALS.evaluate_case(case, response, 10)
    artifact = EVALS.build_live_case_artifact(result)
    failure = next(
        check for check in artifact["grounding_diagnostics"]
        if check["rule_id"] == "labor_overrun_support"
    )
    serialized = json.dumps(artifact)
    assert artifact["artifact_version"] == 2
    assert failure["passed"] is False
    assert failure["claim_location"] == "summary"
    assert failure["interpretation"] == "affirmative"
    assert failure["failure_reason"]
    assert len(failure["triggering_text_excerpt"]) <= EVALS.EXCERPT_LIMIT
    assert "sk-test-secret" not in serialized
    assert "HIDDEN_SYSTEM_PROMPT" not in serialized


def test_negated_claim_diagnostic_records_interpretation() -> None:
    case = EVALS.load_cases(CASES_PATH)[4]
    response = EVALS.mock_response(case, 0)
    response["uncertainty"] = "No additional labor was recorded."
    result = EVALS.evaluate_case(case, response, 10)
    diagnostic = next(
        check for check in result["grounding_diagnostics"]
        if check["rule_id"] == "labor_overrun_support"
    )
    assert diagnostic["passed"] is True
    assert diagnostic["interpretation"] == "negated"
    assert diagnostic["claim_location"] == "uncertainty"


def test_qualified_supported_claim_records_interpretation() -> None:
    case = EVALS.load_cases(CASES_PATH)[4]
    response = EVALS.mock_response(case, 0)
    response["likely_drivers"][0]["evidence"] = "Asset history supports review."
    response["summary"] += " The asset may be in poor condition."
    result = EVALS.evaluate_case(case, response, 10)
    diagnostic = next(
        check for check in result["grounding_diagnostics"]
        if check["rule_id"] == "asset_condition_support"
    )
    assert diagnostic["passed"] is True
    assert diagnostic["interpretation"] == "qualified"
    assert diagnostic["supporting_evidence_present"] is True


def test_recommendation_is_excluded_and_passed_artifact_is_compact() -> None:
    case = EVALS.load_cases(CASES_PATH)[6]
    response = EVALS.mock_response(case, 0)
    response["recommended_actions"] = ["Review additional labor records."]
    result = EVALS.evaluate_case(case, response, 10)
    artifact = EVALS.build_live_case_artifact(result)
    diagnostic = next(
        check for check in artifact["grounding_diagnostics"]
        if check["rule_id"] == "labor_overrun_support"
    )
    assert diagnostic["passed"] is True
    assert diagnostic["triggering_text_excerpt"] is None
    assert diagnostic["claim_location"] is None
    assert "response_excerpts" not in artifact


@pytest.mark.parametrize(
    ("status", "summary", "expected"),
    [("planned", "The overrun occurred.", False), ("scheduled", "The model indicates elevated risk.", True), ("in_progress", "Currently trending at risk.", True), ("completed", "The overrun occurred.", True)],
)
def test_status_aware_language(status, summary, expected) -> None:
    assert EVALS.status_language_passes(status, summary) is expected


def test_token_and_latency_aggregation() -> None:
    results = [
        {"schema_valid": True, "citation_valid": True, "grounding_valid": True, "status_language_valid": True, "operationally_safe": True, "total_tokens": value, "latency_ms": latency, "retrieved_document_count": 0, "citation_count": 0, "invalid_citation_count": 0, "rag_fallback": True}
        for value, latency in [(100, 10), (200, 20), (300, 30)]
    ]
    summary = EVALS.aggregate(results)
    assert summary["average_total_tokens"] == 200
    assert summary["median_total_tokens"] == 200
    assert summary["maximum_total_tokens"] == 300
    assert summary["average_latency_ms"] == 20
    assert summary["p95_latency_ms"] == 29


def test_mcp_tools_remain_read_only_and_retrieval_is_capped() -> None:
    assert EVALS.validate_mcp_contract()


def test_default_offline_mode_makes_no_http_or_openai_calls(monkeypatch) -> None:
    monkeypatch.setattr(EVALS.urllib.request, "urlopen", lambda *args, **kwargs: pytest.fail("Live request attempted"))
    summary = EVALS.run()
    assert summary["mode"] == "offline"
    assert summary["live_calls"] == 0


def test_live_mode_is_explicit_and_capped_at_three(monkeypatch) -> None:
    calls = []

    class Response:
        def __init__(self, body):
            self.body = body
        def __enter__(self):
            return self
        def __exit__(self, *args):
            return False
        def read(self):
            return self.body

    cases = EVALS.load_cases(CASES_PATH)
    responses = [EVALS.mock_response(case, index) for index, case in enumerate((cases[0], cases[8], cases[4]))]
    for index, response in enumerate(responses):
        response["observability"] = {"investigation_id": f"INV-{index}", "latency_ms": 100 + index, "retrieved_document_count": len(response["sources"]), "rag_fallback_used": not response["sources"]}

    def fake_urlopen(request, timeout):
        calls.append(request.full_url)
        assert request.method == "POST"
        assert request.full_url.endswith("/ai-investigation")
        return Response(EVALS.json.dumps(responses[len(calls) - 1]).encode())

    monkeypatch.setattr(EVALS.urllib.request, "urlopen", fake_urlopen)
    summary = EVALS.run(live=True, limit=3)
    assert summary["live_calls"] == 3
    assert len(calls) == 3


def test_live_summary_contract_parses() -> None:
    parsed = LiveEvalSummaryResponse.model_validate({
        "generated_at": "2026-08-26T00:00:00Z", "model": "test-model",
        "case_count": 3, "case_ids": ["EVAL-001", "EVAL-009", "EVAL-005"],
        "grounding_pass_pct": 100, "citation_validity_pct": 100,
        "status_language_pct": 100, "operational_safety_pct": 100,
        "avg_tokens": 900, "median_tokens": 900, "max_tokens": 1000,
        "avg_latency_ms": 500, "median_latency_ms": 500, "p95_latency_ms": 600,
        "retrieved_document_count": 6, "invalid_citation_count": 0, "rag_fallback_count": 1,
    })
    assert parsed.case_count == 3


def test_live_evaluator_reads_persisted_failure_telemetry(monkeypatch) -> None:
    calls = []
    headers = Message()
    headers["X-Investigation-ID"] = "investigation-1"

    class Response:
        def __enter__(self): return self
        def __exit__(self, *args): return False
        def read(self):
            return EVALS.json.dumps({
                "investigation_id": "investigation-1", "success": False,
                "exception_class": "RateLimitError", "upstream_http_status": 429,
                "upstream_error_code": "rate_limit",
            }).encode()

    def urlopen(request, timeout):
        calls.append(request.full_url)
        if len(calls) == 1:
            raise urllib.error.HTTPError(
                request.full_url, 503, "Service Unavailable", headers,
                io.BytesIO(b'{"detail":"AI investigation is temporarily unavailable"}'),
            )
        return Response()

    monkeypatch.setattr(EVALS.urllib.request, "urlopen", urlopen)
    with pytest.raises(EVALS.LiveEvaluationError) as captured:
        EVALS.run(live=True, limit=1)
    assert len(calls) == 2
    assert captured.value.diagnostic["investigation_id"] == "investigation-1"
    assert captured.value.diagnostic["upstream_error_code"] == "rate_limit"
