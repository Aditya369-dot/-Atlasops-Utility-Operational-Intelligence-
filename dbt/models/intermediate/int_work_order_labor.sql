select
    work_orders.work_order_id,
    work_orders.crew_id,
    crews.experience_level,
    work_orders.estimated_hours,
    work_orders.actual_hours,
    work_orders.actual_hours - work_orders.estimated_hours as labor_variance_hours,
    (work_orders.actual_hours - work_orders.estimated_hours)
        / nullif(work_orders.estimated_hours, 0) as labor_variance_pct
from {{ ref('stg_work_orders') }} as work_orders
left join {{ ref('stg_crews') }} as crews using (crew_id)
