select snapshot_id
from (
    select snapshot_id,
        actual_cost_to_date - lag(actual_cost_to_date) over (partition by work_order_id order by snapshot_date) as cost_change,
        actual_hours_to_date - lag(actual_hours_to_date) over (partition by work_order_id order by snapshot_date) as hours_change,
        percent_complete - lag(percent_complete) over (partition by work_order_id order by snapshot_date) as progress_change
    from {{ ref('stg_work_order_snapshots') }}
) changes
where cost_change < 0 or hours_change < 0 or progress_change < 0
