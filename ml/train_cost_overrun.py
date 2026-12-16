import json
import os
from datetime import datetime, timezone
from pathlib import Path

import joblib
import pandas as pd
from dotenv import load_dotenv
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url


RANDOM_STATE = 42
TARGET = "significant_cost_overrun"
DATASET_SOURCE = "staging.mart_work_order_investigation"
PROJECT_ROOT = Path(__file__).resolve().parents[1]
ARTIFACT_DIR = Path(__file__).resolve().parent / "artifacts"

CATEGORICAL_FEATURES = [
    "work_type",
    "priority",
    "asset_type",
    "condition",
    "criticality",
    "experience_level",
    "subcontractor_contract_type",
]
NUMERICAL_FEATURES = [
    "failure_count",
    "asset_age_years",
    "maintenance_event_count",
    "incident_count",
    "estimated_hours",
    "estimated_cost",
    "material_shortage_flag",
    "shortage_line_count",
    "material_line_count",
    "pre_start_change_order_count",
    "pre_start_change_order_value_pct",
]
FEATURES = CATEGORICAL_FEATURES + NUMERICAL_FEATURES
LEAKAGE_FIELDS = {
    "change_order_count",
    "approved_change_order_count",
    "approved_change_order_amount",
    "pending_change_order_count",
    "pending_change_order_amount",
    "revised_budget",
    "actual_cost",
    "cost_variance",
    "cost_variance_pct",
    "significant_cost_overrun",
    "cost_record_total",
    "labor_cost",
    "material_cost",
    "contractor_cost",
    "equipment_cost",
    "other_cost",
    "actual_hours",
    "labor_variance_hours",
    "labor_variance_pct",
    "completed_at",
    "committed_cost",
}


def load_training_data() -> pd.DataFrame:
    load_dotenv(PROJECT_ROOT / ".env.local", override=False)
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise RuntimeError("DATABASE_URL is not configured")
    url = make_url(database_url)
    if url.drivername in {"postgres", "postgresql"}:
        url = url.set(drivername="postgresql+psycopg")
    columns = ", ".join(FEATURES + [TARGET])
    engine = create_engine(url)
    try:
        with engine.connect() as connection:
            return pd.read_sql_query(
                text(f"select {columns} from {DATASET_SOURCE}"), connection
            )
    finally:
        engine.dispose()


def validate_data(data: pd.DataFrame) -> None:
    if len(data) != 5000:
        raise ValueError(f"Expected 5,000 mart rows, found {len(data):,}")
    missing = set(FEATURES + [TARGET]) - set(data.columns)
    if missing:
        raise ValueError(f"Missing required columns: {sorted(missing)}")
    leaked = set(FEATURES) & LEAKAGE_FIELDS
    if leaked:
        raise ValueError(f"Leakage fields found in model features: {sorted(leaked)}")
    if data[TARGET].nunique() != 2:
        raise ValueError("Target must contain both positive and negative classes")


def preprocessing() -> ColumnTransformer:
    categorical = Pipeline(
        [
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("encoder", OneHotEncoder(handle_unknown="ignore")),
        ]
    )
    numerical = Pipeline(
        [
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ]
    )
    return ColumnTransformer(
        [("categorical", categorical, CATEGORICAL_FEATURES),
         ("numerical", numerical, NUMERICAL_FEATURES)]
    )


def evaluate(pipeline: Pipeline, x_test: pd.DataFrame, y_test: pd.Series) -> dict:
    predictions = pipeline.predict(x_test)
    probabilities = pipeline.predict_proba(x_test)[:, 1]
    return {
        "accuracy": accuracy_score(y_test, predictions),
        "precision": precision_score(y_test, predictions, zero_division=0),
        "recall": recall_score(y_test, predictions, zero_division=0),
        "f1": f1_score(y_test, predictions, zero_division=0),
        "roc_auc": roc_auc_score(y_test, probabilities),
        "confusion_matrix": confusion_matrix(y_test, predictions).tolist(),
    }


def strongest_signals(pipeline: Pipeline, count: int = 8) -> dict:
    names = pipeline.named_steps["preprocess"].get_feature_names_out()
    model = pipeline.named_steps["model"]
    if isinstance(model, LogisticRegression):
        values = model.coef_[0]
        ranked = sorted(zip(names, values), key=lambda item: item[1])
        return {
            "negative": [[name, float(value)] for name, value in ranked[:count]],
            "positive": [[name, float(value)] for name, value in ranked[-count:][::-1]],
        }
    ranked = sorted(zip(names, model.feature_importances_), key=lambda item: item[1], reverse=True)
    return {"importance": [[name, float(value)] for name, value in ranked[:count]]}


def rounded(metrics: dict) -> dict:
    return {
        key: round(value, 4) if isinstance(value, float) else value
        for key, value in metrics.items()
    }


def main() -> None:
    data = load_training_data()
    validate_data(data)
    data["material_shortage_flag"] = data["material_shortage_flag"].astype(int)
    x = data[FEATURES]
    y = data[TARGET].astype(int)
    x_train, x_test, y_train, y_test = train_test_split(
        x,
        y,
        test_size=0.20,
        random_state=RANDOM_STATE,
        stratify=y,
    )

    baseline_accuracy = max(y_test.mean(), 1 - y_test.mean())
    models = {
        "LogisticRegression": LogisticRegression(
            max_iter=1000, class_weight="balanced", random_state=RANDOM_STATE
        ),
        "RandomForestClassifier": RandomForestClassifier(
            n_estimators=200,
            max_depth=8,
            min_samples_leaf=5,
            class_weight="balanced",
            random_state=RANDOM_STATE,
            n_jobs=-1,
        ),
    }
    pipelines: dict[str, Pipeline] = {}
    metrics: dict[str, dict] = {}
    signals: dict[str, dict] = {}
    for name, model in models.items():
        pipeline = Pipeline([("preprocess", preprocessing()), ("model", model)])
        pipeline.fit(x_train, y_train)
        pipelines[name] = pipeline
        metrics[name] = evaluate(pipeline, x_test, y_test)
        signals[name] = strongest_signals(pipeline)

    logistic = metrics["LogisticRegression"]
    forest = metrics["RandomForestClassifier"]
    if (
        logistic["roc_auc"] >= forest["roc_auc"] - 0.02
        and logistic["recall"] >= forest["recall"] - 0.05
    ):
        selected = "LogisticRegression"
        reason = "Comparable ROC-AUC and recall favored the simpler, more interpretable model."
    else:
        selected = max(
            metrics,
            key=lambda name: (
                metrics[name]["roc_auc"],
                metrics[name]["recall"],
                metrics[name]["precision"],
            ),
        )
        reason = "Stronger ROC-AUC and positive-class detection justified the modest added complexity."

    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
    model_path = ARTIFACT_DIR / "cost_overrun_model.joblib"
    metadata_path = ARTIFACT_DIR / "cost_overrun_model_metadata.json"
    joblib.dump(pipelines[selected], model_path)
    metadata = {
        "model_type": selected,
        "training_timestamp": datetime.now(timezone.utc).isoformat(),
        "random_state": RANDOM_STATE,
        "target": TARGET,
        "feature_names": FEATURES,
        "train_row_count": len(x_train),
        "test_row_count": len(x_test),
        "positive_rate": float(y.mean()),
        "test_metrics": rounded(metrics[selected]),
        "dataset_source": DATASET_SOURCE,
    }
    metadata_path.write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")

    report = {
        "mart_row_count": len(data),
        "positive_rate": round(float(y.mean()), 4),
        "train_rows": len(x_train),
        "test_rows": len(x_test),
        "features": FEATURES,
        "leakage_fields_excluded": sorted(LEAKAGE_FIELDS),
        "baseline_accuracy": round(float(baseline_accuracy), 4),
        "metrics": {name: rounded(value) for name, value in metrics.items()},
        "selected_model": selected,
        "selection_reason": reason,
        "feature_signals": signals,
        "model_artifact": str(model_path.relative_to(PROJECT_ROOT)),
        "metadata_artifact": str(metadata_path.relative_to(PROJECT_ROOT)),
    }
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
