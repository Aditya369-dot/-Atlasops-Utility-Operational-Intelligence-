select
    snapshot_id,
    work_order_id,
    snapshot_date::timestamp as snapshot_date,
    lower(trim(status_at_snapshot)) as status_at_snapshot,
    percent_complete::numeric as percent_complete,
    estimated_cost::numeric as estimated_cost,
    committed_cost_to_date::numeric as committed_cost_to_date,
    actual_cost_to_date::numeric as actual_cost_to_date,
    estimated_hours::numeric as estimated_hours,
    actual_hours_to_date::numeric as actual_hours_to_date,
    material_shortage_flag::boolean as material_shortage_flag
from {{ source('raw', 'work_order_snapshots') }}
