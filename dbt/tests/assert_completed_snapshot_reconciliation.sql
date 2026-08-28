select snapshots.snapshot_id
from {{ ref('stg_work_order_snapshots') }} snapshots
join {{ ref('stg_work_orders') }} work_orders using (work_order_id)
where work_orders.status = 'completed'
  and snapshots.snapshot_date = (select max(other.snapshot_date) from {{ ref('stg_work_order_snapshots') }} other where other.work_order_id = snapshots.work_order_id)
  and (snapshots.status_at_snapshot <> 'completed'
    or abs(snapshots.actual_cost_to_date - work_orders.actual_cost) > 0.01
    or abs(snapshots.actual_hours_to_date - work_orders.actual_hours) > 0.01)
