-- Change orders rolled up per work order. "Pre-start" change orders were submitted
-- before the crew's scheduled start, so they are known when the work is assigned and
-- can be used by the risk model; everything else is reporting only.
with work_orders as (
    select work_order_id, coalesce(scheduled_start, created_at) as start_at, estimated_cost
    from {{ ref('stg_work_orders') }}
)
select
    work_orders.work_order_id,
    count(change_orders.change_order_id) as change_order_count,
    coalesce(sum(change_orders.amount) filter (where change_orders.status = 'approved'), 0) as approved_change_order_amount,
    coalesce(sum(change_orders.amount) filter (where change_orders.status = 'pending'), 0) as pending_change_order_amount,
    count(change_orders.change_order_id) filter (where change_orders.status = 'approved') as approved_change_order_count,
    count(change_orders.change_order_id) filter (where change_orders.status = 'pending') as pending_change_order_count,
    count(change_orders.change_order_id) filter (where change_orders.submitted_at <= work_orders.start_at)
        as pre_start_change_order_count,
    coalesce(
        sum(change_orders.amount) filter (where change_orders.submitted_at <= work_orders.start_at)
            / nullif(work_orders.estimated_cost, 0),
        0
    ) as pre_start_change_order_value_pct
from work_orders
left join {{ ref('stg_change_orders') }} as change_orders
    on work_orders.work_order_id = change_orders.work_order_id
group by work_orders.work_order_id, work_orders.estimated_cost
