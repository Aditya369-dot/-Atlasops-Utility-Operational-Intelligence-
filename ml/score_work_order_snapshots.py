"""Score historical snapshots with only information available at snapshot time."""

from __future__ import annotations

import json
import os
from pathlib import Path

import joblib
import pandas as pd
from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sklearn.metrics import brier_score_loss, precision_score, recall_score, roc_auc_score


PROJECT_ROOT = Path(__file__).resolve().parents[1]
ARTIFACT_DIR = Path(__file__).resolve().parent / "artifacts"


def database_url():
    load_dotenv(PROJECT_ROOT / ".env.local", override=False)
    value = os.getenv("DATABASE_URL")
    if not value:
        raise RuntimeError("DATABASE_URL is not configured")
    url = make_url(value)
    return url.set(drivername="postgresql+psycopg") if url.drivername in {"postgres", "postgresql"} else url


def main() -> None:
    metadata = json.loads((ARTIFACT_DIR / "cost_overrun_model_metadata.json").read_text(encoding="utf-8"))
    model = joblib.load(ARTIFACT_DIR / "cost_overrun_model.joblib")
    engine = create_engine(database_url())
    query = text("""
        select s.snapshot_id, s.snapshot_date, w.work_type, w.priority, w.status,
            case when w.status = 'completed' then (w.actual_cost > w.estimated_cost * 1.25)::integer end as final_overrun_outcome,
            a.asset_type, a.condition, a.criticality, c.experience_level,
            (select count(*) from raw.site_incidents fi where fi.asset_id = w.asset_id and fi.occurred_at <= s.snapshot_date) as failure_count,
            extract(epoch from (s.snapshot_date - a.install_date::timestamp)) / 31557600.0 as asset_age_years,
            (select count(*) from raw.site_inspections me where me.asset_id = w.asset_id and me.occurred_at <= s.snapshot_date) as maintenance_event_count,
            (select count(*) from raw.site_incidents i where i.asset_id = w.asset_id and i.occurred_at <= s.snapshot_date) as incident_count,
            s.estimated_hours, s.estimated_cost, s.material_shortage_flag,
            case when s.material_shortage_flag then 1 else 0 end as shortage_line_count,
            (select count(*) from raw.work_order_materials wm where wm.work_order_id = s.work_order_id) as material_line_count,
            coalesce(sub.contract_type, 'none') as subcontractor_contract_type,
            (select count(*) from raw.change_orders co where co.work_order_id = w.work_order_id
                and co.submitted_at <= least(s.snapshot_date, coalesce(w.scheduled_start, w.created_at))) as pre_start_change_order_count,
            coalesce((select sum(co.amount) from raw.change_orders co where co.work_order_id = w.work_order_id
                and co.submitted_at <= least(s.snapshot_date, coalesce(w.scheduled_start, w.created_at))), 0)
                / nullif(w.estimated_cost, 0) as pre_start_change_order_value_pct
        from raw.work_order_snapshots s
        join raw.work_orders w using (work_order_id)
        join raw.equipment a using (asset_id)
        left join raw.subcontractors sub on sub.subcontractor_id = w.subcontractor_id
        left join raw.crews c using (crew_id)
        order by s.snapshot_id
    """)
    try:
        with engine.begin() as connection:
            frame = pd.read_sql_query(query, connection)
            features = metadata["feature_names"]
            forbidden = {"actual_cost", "actual_hours", "final_overrun_outcome", "status", "snapshot_date"}
            if set(features) & forbidden:
                raise ValueError(f"Future-leaking historical features: {sorted(set(features) & forbidden)}")
            probabilities = model.predict_proba(frame[features])[:, 1]
            records = []
            for snapshot_id, probability in zip(frame["snapshot_id"], probabilities):
                value = float(probability)
                band = "low" if value < 0.35 else "medium" if value < 0.65 else "high"
                records.append({"snapshot_id": snapshot_id, "probability": value, "band": band, "version": metadata["training_timestamp"]})
            connection.execute(text("delete from raw.work_order_snapshot_predictions"))
            connection.execute(text("""
                insert into raw.work_order_snapshot_predictions
                    (snapshot_id, predicted_overrun_probability, predicted_risk_band, model_version)
                values (:snapshot_id, :probability, :band, :version)
            """), records)
        evaluation = frame["final_overrun_outcome"].notna()
        labels = frame.loc[evaluation, "final_overrun_outcome"].astype(int)
        scored = probabilities[evaluation]
        predicted = (scored >= 0.5).astype(int)
        metrics = {
            "roc_auc": round(float(roc_auc_score(labels, scored)), 4),
            "precision": round(float(precision_score(labels, predicted, zero_division=0)), 4),
            "recall": round(float(recall_score(labels, predicted, zero_division=0)), 4),
            "brier_score": round(float(brier_score_loss(labels, scored)), 4),
        }
        print(json.dumps({"snapshots_scored": len(records), "model_type": metadata["model_type"], "feature_names": features, "completed_snapshot_metrics": metrics}))
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
