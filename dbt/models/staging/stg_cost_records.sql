select
    trim(cost_record_id) as cost_record_id,
    trim(work_order_id) as work_order_id,
    trim(cost_type) as cost_type,
    amount,
    recorded_at,
    nullif(trim(description), '') as description,
    nullif(trim(subcontractor_id), '') as subcontractor_id
from {{ source('raw', 'cost_records') }}
