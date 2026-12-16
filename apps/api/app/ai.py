import json
import logging
import os
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from openai import OpenAI

from app.schemas import AIInvestigationResult


logger = logging.getLogger(__name__)
PROJECT_ROOT = Path(__file__).resolve().parents[3]
INSTRUCTIONS = """Investigate why this synthetic construction work order is at risk of significant cost overrun. Use only the supplied structured, ML, and retrieved synthetic evidence; do not invent missing facts. Deterministic metrics are authoritative. Retrieved documents are synthetic evidence, not authoritative external truth. Cite retrieved document IDs in source_ids for document-derived drivers; use STRUCTURED_WORK_ORDER or ML_RISK for those evidence types. The ML score is decision support, not proof of cause. Distinguish direct evidence from inference and state uncertainty when evidence is insufficient. Recommendations are project-team review suggestions, not executed actions. Return concise conclusions and evidence only; do not reveal hidden reasoning."""


def _sanitize_error_message(message: Any) -> str | None:
    if not message:
        return None
    return re.sub(r"sk-[A-Za-z0-9_-]+", "[REDACTED]", str(message))[:500]


class AIConfigurationError(RuntimeError):
    pass


class AIProviderError(RuntimeError):
    def __init__(self, message: str, diagnostics: dict[str, Any] | None = None) -> None:
        super().__init__(message)
        self.diagnostics = diagnostics or {}


@dataclass(frozen=True)
class AIProviderResult:
    investigation: AIInvestigationResult
    model_name: str
    input_tokens: int | None
    output_tokens: int | None
    total_tokens: int | None


class OpenAIInvestigator:
    def __init__(self, client: OpenAI, model: str) -> None:
        self.client = client
        self.model = model

    def investigate(self, evidence: dict[str, Any]) -> AIProviderResult:
        try:
            response = self.client.responses.parse(
                model=self.model,
                instructions=INSTRUCTIONS,
                input=json.dumps(evidence, separators=(",", ":")),
                text_format=AIInvestigationResult,
                max_output_tokens=700,
                store=False,
            )
            if response.status != "completed":
                details = response.incomplete_details
                diagnostics = {
                    "exception_class": None,
                    "upstream_http_status": None,
                    "upstream_error_type": None,
                    "upstream_error_code": getattr(response.error, "code", None),
                    "upstream_error_param": None,
                    "upstream_request_id": getattr(response, "_request_id", None),
                    "incomplete_reason": getattr(details, "reason", None),
                    "model": self.model,
                }
                logger.error(
                    "OpenAI investigation response was not completed",
                    extra={
                        "ai_exception_class": None,
                        "ai_http_status": None,
                        "ai_error_type": None,
                        "ai_error_code": getattr(response.error, "code", None),
                        "ai_error_param": None,
                        "ai_error_message": None,
                        "ai_request_id": getattr(response, "_request_id", None),
                        "ai_response_status": response.status,
                        "ai_incomplete_reason": getattr(details, "reason", None),
                        "ai_model": self.model,
                    },
                )
                raise AIProviderError(
                    "OpenAI response was not completed", diagnostics
                )
            result = response.output_parsed
            if result is None:
                diagnostics = {
                    "exception_class": None,
                    "upstream_http_status": None,
                    "upstream_error_type": None,
                    "upstream_error_code": None,
                    "upstream_error_param": None,
                    "upstream_request_id": getattr(response, "_request_id", None),
                    "incomplete_reason": None,
                    "model": self.model,
                }
                logger.error(
                    "OpenAI investigation returned no structured result",
                    extra={
                        "ai_exception_class": None,
                        "ai_http_status": None,
                        "ai_error_type": None,
                        "ai_error_code": None,
                        "ai_error_param": None,
                        "ai_error_message": None,
                        "ai_request_id": getattr(response, "_request_id", None),
                        "ai_response_status": response.status,
                        "ai_incomplete_reason": None,
                        "ai_model": self.model,
                    },
                )
                raise AIProviderError(
                    "OpenAI returned no structured result", diagnostics
                )
            usage = response.usage
            return AIProviderResult(
                investigation=result,
                model_name=response.model,
                input_tokens=getattr(usage, "input_tokens", None),
                output_tokens=getattr(usage, "output_tokens", None),
                total_tokens=getattr(usage, "total_tokens", None),
            )
        except AIProviderError:
            raise
        except Exception as error:
            body = getattr(error, "body", None)
            provider_error = body.get("error", body) if isinstance(body, dict) else {}
            diagnostics = {
                "exception_class": type(error).__name__,
                "upstream_http_status": getattr(error, "status_code", None),
                "upstream_error_type": provider_error.get("type"),
                "upstream_error_code": provider_error.get("code"),
                "upstream_error_param": provider_error.get("param"),
                "upstream_request_id": getattr(error, "request_id", None),
                "incomplete_reason": None,
                "model": self.model,
            }
            logger.error(
                "OpenAI investigation request failed",
                extra={
                    "ai_exception_class": type(error).__name__,
                    "ai_http_status": getattr(error, "status_code", None),
                    "ai_error_type": provider_error.get("type"),
                    "ai_error_code": provider_error.get("code"),
                    "ai_error_param": provider_error.get("param"),
                    "ai_error_message": _sanitize_error_message(
                        provider_error.get("message")
                    ),
                    "ai_request_id": getattr(error, "request_id", None),
                    "ai_response_status": None,
                    "ai_incomplete_reason": None,
                    "ai_model": self.model,
                },
            )
            raise AIProviderError(
                "AI investigation request failed", diagnostics
            ) from error


@lru_cache
def get_ai_investigator() -> OpenAIInvestigator:
    load_dotenv(PROJECT_ROOT / ".env.local", override=False)
    api_key = os.getenv("OPENAI_API_KEY")
    model = os.getenv("OPENAI_MODEL")
    if not api_key or not model:
        raise AIConfigurationError("OpenAI is not configured")
    return OpenAIInvestigator(OpenAI(api_key=api_key), model)
