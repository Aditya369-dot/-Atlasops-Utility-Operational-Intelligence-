# Prediction and Cost Snapshot Contract

AtlasOps currently stores one ML prediction and one authoritative cost state per work order. It does not contain historical prediction or cumulative-cost snapshots, so the dashboard must not draw time-series lines yet.

A future append-only snapshot model should contain:

- `work_order_id`
- `snapshot_date`
- `predicted_overrun_probability`
- `estimated_cost`
- `committed_cost`
- `actual_cost_to_date`
- `actual_overrun_pct`, when deterministically calculable
- `model_version`

Snapshots must be captured at real observation times. They must not be backfilled from the current state merely to populate charts.
