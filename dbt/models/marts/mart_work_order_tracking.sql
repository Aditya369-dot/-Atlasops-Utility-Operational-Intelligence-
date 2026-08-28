select
    snapshots.snapshot_id,
    snapshots.work_order_id,
    snapshots.snapshot_date,
    snapshots.status_at_snapshot as status,
    snapshots.percent_complete,
    snapshots.estimated_cost,
    snapshots.actual_cost_to_date,
    snapshots.committed_cost_to_date,
    snapshots.estimated_hours,
    snapshots.actual_hours_to_date,
    snapshots.material_shortage_flag,
    snapshots.cost_variance_to_date,
    snapshots.cost_variance_pct_to_date,
    snapshots.hours_variance_to_date,
    snapshots.hours_variance_pct_to_date,
    snapshots.cost_burn_pct,
    snapshots.snapshot_sequence,
    snapshots.days_since_first_snapshot,
    predictions.predicted_overrun_probability,
    predictions.predicted_risk_band,
    predictions.model_version,
    case when work_orders.status = 'completed'
        then work_orders.actual_cost > work_orders.estimated_cost * 1.25
    end as final_overrun_outcome
from {{ ref('int_work_order_snapshot_metrics') }} snapshots
inner join {{ ref('stg_work_order_snapshot_predictions') }} predictions using (snapshot_id)
inner join {{ ref('stg_work_orders') }} work_orders using (work_order_id)
