select
    trim(change_order_id) as change_order_id,
    trim(work_order_id) as work_order_id,
    trim(project_id) as project_id,
    amount,
    trim(status) as status,
    trim(reason) as reason,
    submitted_at,
    decided_at,
    trim(description) as description
from {{ source('raw', 'change_orders') }}
