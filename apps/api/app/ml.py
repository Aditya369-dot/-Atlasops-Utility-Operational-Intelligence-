import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

import joblib
import pandas as pd


PROJECT_ROOT = Path(__file__).resolve().parents[3]
ARTIFACT_DIR = PROJECT_ROOT / "ml" / "artifacts"
MODEL_VERSION = "v1"


class ModelUnavailableError(RuntimeError):
    pass


class FeatureContractError(ValueError):
    pass


@dataclass(frozen=True)
class RiskPrediction:
    probability: float
    model_type: str
    model_version: str


class CostOverrunPredictor:
    def __init__(self, pipeline: Any, metadata: dict[str, Any]) -> None:
        feature_names = metadata.get("feature_names")
        if not isinstance(feature_names, list) or not feature_names:
            raise ModelUnavailableError("Model metadata feature contract is invalid")
        if not hasattr(pipeline, "predict_proba"):
            raise ModelUnavailableError("Model artifact does not support probabilities")
        self.pipeline = pipeline
        self.feature_names = tuple(feature_names)
        self.model_type = str(metadata.get("model_type", "unknown"))

    def predict(self, features: dict[str, Any]) -> RiskPrediction:
        if set(features) != set(self.feature_names):
            raise FeatureContractError("Prediction features do not match model metadata")
        frame = pd.DataFrame(
            [{name: features[name] for name in self.feature_names}],
            columns=self.feature_names,
        )
        classes = list(self.pipeline.classes_)
        if 1 not in classes:
            raise ModelUnavailableError("Model positive class is unavailable")
        probability = float(self.pipeline.predict_proba(frame)[0][classes.index(1)])
        return RiskPrediction(probability, self.model_type, MODEL_VERSION)


@lru_cache
def get_cost_overrun_predictor() -> CostOverrunPredictor:
    model_path = ARTIFACT_DIR / "cost_overrun_model.joblib"
    metadata_path = ARTIFACT_DIR / "cost_overrun_model_metadata.json"
    try:
        pipeline = joblib.load(model_path)
        metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
        return CostOverrunPredictor(pipeline, metadata)
    except (OSError, ValueError, TypeError, KeyError) as error:
        raise ModelUnavailableError("Cost-overrun model is unavailable") from error
