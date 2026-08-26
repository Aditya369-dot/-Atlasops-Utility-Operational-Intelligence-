select
    trim(work_order_id) as work_order_id,
    trim(asset_id) as asset_id,
    nullif(trim(crew_id), '') as crew_id,
    trim(location_id) as location_id,
    trim(work_type) as work_type,
    trim(priority) as priority,
    trim(status) as status,
    created_at,
    scheduled_start,
    completed_at,
    estimated_hours,
    actual_hours,
    estimated_cost,
    committed_cost,
    actual_cost,
    trim(description) as description
from {{ source('raw', 'work_orders') }}
