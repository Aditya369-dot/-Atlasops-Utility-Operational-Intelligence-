select
    *,
    actual_cost_to_date - estimated_cost as cost_variance_to_date,
    (actual_cost_to_date - estimated_cost) / nullif(estimated_cost, 0) as cost_variance_pct_to_date,
    actual_hours_to_date - estimated_hours as hours_variance_to_date,
    (actual_hours_to_date - estimated_hours) / nullif(estimated_hours, 0) as hours_variance_pct_to_date,
    actual_cost_to_date / nullif(estimated_cost, 0) as cost_burn_pct,
    row_number() over (partition by work_order_id order by snapshot_date) as snapshot_sequence,
    extract(day from snapshot_date - min(snapshot_date) over (partition by work_order_id))::integer as days_since_first_snapshot
from {{ ref('stg_work_order_snapshots') }}
