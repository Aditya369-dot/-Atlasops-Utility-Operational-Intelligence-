with cost_records as (
    select
        work_order_id,
        sum(amount) filter (where cost_type = 'labor') as labor_cost,
        sum(amount) filter (where cost_type = 'material') as material_cost,
        sum(amount) filter (where cost_type = 'contractor') as contractor_cost,
        sum(amount) filter (where cost_type = 'equipment') as equipment_cost,
        sum(amount) filter (where cost_type = 'other') as other_cost,
        sum(amount) as cost_record_total
    from {{ ref('stg_cost_records') }}
    group by work_order_id
)

select
    work_orders.work_order_id,
    work_orders.estimated_cost,
    work_orders.committed_cost,
    work_orders.actual_cost,
    work_orders.actual_cost - work_orders.estimated_cost as cost_variance,
    (work_orders.actual_cost - work_orders.estimated_cost)
        / nullif(work_orders.estimated_cost, 0) as cost_variance_pct,
    work_orders.actual_cost > work_orders.estimated_cost * 1.25 as significant_cost_overrun,
    coalesce(cost_records.labor_cost, 0) as labor_cost,
    coalesce(cost_records.material_cost, 0) as material_cost,
    coalesce(cost_records.contractor_cost, 0) as contractor_cost,
    coalesce(cost_records.equipment_cost, 0) as equipment_cost,
    coalesce(cost_records.other_cost, 0) as other_cost,
    coalesce(cost_records.cost_record_total, 0) as cost_record_total
from {{ ref('stg_work_orders') }} as work_orders
left join cost_records using (work_order_id)
