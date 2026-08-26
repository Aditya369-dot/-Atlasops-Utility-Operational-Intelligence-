import json
import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from openai import OpenAI

from app.schemas import AIInvestigationResult


PROJECT_ROOT = Path(__file__).resolve().parents[3]
INSTRUCTIONS = """Investigate why this synthetic work order is at risk of significant cost overrun. Use only the supplied evidence; do not invent missing facts. Deterministic metrics are authoritative. The ML score is decision support, not proof of cause. Distinguish observed evidence from likely drivers and correlation from evidence. State uncertainty when evidence is insufficient. Recommendations are analyst review suggestions, not executed actions. Return concise conclusions and evidence only; do not reveal hidden reasoning."""


class AIConfigurationError(RuntimeError):
    pass


class AIProviderError(RuntimeError):
    pass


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
                verbosity="low",
            )
            result = response.output_parsed
            if result is None:
                raise AIProviderError("OpenAI returned no structured result")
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
            raise AIProviderError("AI investigation request failed") from error


@lru_cache
def get_ai_investigator() -> OpenAIInvestigator:
    load_dotenv(PROJECT_ROOT / ".env.local", override=False)
    api_key = os.getenv("OPENAI_API_KEY")
    model = os.getenv("OPENAI_MODEL")
    if not api_key or not model:
        raise AIConfigurationError("OpenAI is not configured")
    return OpenAIInvestigator(OpenAI(api_key=api_key), model)
