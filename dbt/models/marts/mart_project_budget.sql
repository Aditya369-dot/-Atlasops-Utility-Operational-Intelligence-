-- Budget vs actual by construction project (synthetic). One row per project.
-- revised_budget = original budget + approved change orders.
-- forecast_final_cost = actual cost of completed work orders plus, for open ones, the
-- larger of committed, actual-to-date and estimate (a simple, conservative forecast).
with latest_progress as (
    select distinct on (work_order_id) work_order_id, percent_complete
    from {{ ref('stg_work_order_snapshots') }}
    order by work_order_id, snapshot_date desc
),
work_orders as (
    select
        investigation.project_id,
        investigation.work_order_id,
        investigation.status,
        investigation.estimated_cost,
        investigation.committed_cost,
        investigation.actual_cost,
        investigation.significant_cost_overrun,
        case when investigation.status = 'completed' then 100 else coalesce(latest_progress.percent_complete, 0) end
            as percent_complete,
        case
            when investigation.status = 'completed' then investigation.actual_cost
            else greatest(investigation.committed_cost, investigation.actual_cost, investigation.estimated_cost)
        end as forecast_cost
    from {{ ref('mart_work_order_investigation') }} as investigation
    left join latest_progress on investigation.work_order_id = latest_progress.work_order_id
),
work_order_rollup as (
    select
        project_id,
        count(*) as work_order_count,
        count(*) filter (where status <> 'completed') as open_work_order_count,
        count(*) filter (where significant_cost_overrun) as overrun_work_order_count,
        sum(estimated_cost) as estimated_cost_total,
        sum(committed_cost) as committed_cost,
        sum(actual_cost) as actual_cost_to_date,
        sum(forecast_cost) as forecast_final_cost,
        sum(estimated_cost * percent_complete) / nullif(sum(estimated_cost), 0) as percent_complete
    from work_orders
    group by project_id
),
change_order_rollup as (
    select
        project_id,
        count(*) filter (where status = 'approved') as approved_change_order_count,
        coalesce(sum(amount) filter (where status = 'approved'), 0) as approved_change_order_amount,
        count(*) filter (where status = 'pending') as pending_change_order_count,
        coalesce(sum(amount) filter (where status = 'pending'), 0) as pending_change_order_amount,
        count(*) filter (where status = 'rejected') as rejected_change_order_count
    from {{ ref('stg_change_orders') }}
    group by project_id
)
select
    projects.project_id,
    projects.project_name,
    projects.location_id,
    job_sites.region,
    projects.client_name,
    projects.contract_type,
    projects.project_status,
    projects.start_date,
    projects.planned_finish_date,
    projects.contract_value,
    projects.original_budget,
    coalesce(change_orders.approved_change_order_count, 0) as approved_change_order_count,
    coalesce(change_orders.approved_change_order_amount, 0) as approved_change_order_amount,
    coalesce(change_orders.pending_change_order_count, 0) as pending_change_order_count,
    coalesce(change_orders.pending_change_order_amount, 0) as pending_change_order_amount,
    coalesce(change_orders.rejected_change_order_count, 0) as rejected_change_order_count,
    projects.original_budget + coalesce(change_orders.approved_change_order_amount, 0) as revised_budget,
    rollup.work_order_count,
    rollup.open_work_order_count,
    rollup.overrun_work_order_count,
    rollup.estimated_cost_total,
    rollup.committed_cost,
    rollup.actual_cost_to_date,
    rollup.forecast_final_cost,
    round(rollup.percent_complete, 1) as percent_complete,
    rollup.forecast_final_cost
        - (projects.original_budget + coalesce(change_orders.approved_change_order_amount, 0)) as forecast_variance,
    (rollup.forecast_final_cost
        - (projects.original_budget + coalesce(change_orders.approved_change_order_amount, 0)))
        / nullif(projects.original_budget + coalesce(change_orders.approved_change_order_amount, 0), 0)
        as forecast_variance_pct
from {{ ref('stg_projects') }} as projects
inner join {{ ref('stg_job_sites') }} as job_sites
    on projects.location_id = job_sites.location_id
left join work_order_rollup as rollup
    on projects.project_id = rollup.project_id
left join change_order_rollup as change_orders
    on projects.project_id = change_orders.project_id
