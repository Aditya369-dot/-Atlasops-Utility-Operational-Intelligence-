select
    work_orders.work_order_id,
    work_orders.asset_id,
    work_orders.crew_id,
    work_orders.location_id,
    work_orders.work_type,
    work_orders.priority,
    work_orders.status,
    work_orders.created_at,
    work_orders.scheduled_start,
    work_orders.completed_at,
    work_orders.description,
    costs.estimated_cost,
    costs.committed_cost,
    costs.actual_cost,
    costs.cost_variance,
    costs.cost_variance_pct,
    costs.significant_cost_overrun,
    costs.labor_cost,
    costs.material_cost,
    costs.contractor_cost,
    costs.equipment_cost,
    costs.other_cost,
    costs.cost_record_total,
    labor.estimated_hours,
    labor.actual_hours,
    labor.labor_variance_hours,
    labor.labor_variance_pct,
    labor.experience_level,
    coalesce(materials.material_line_count, 0) as material_line_count,
    coalesce(materials.total_material_required, 0) as total_material_required,
    coalesce(materials.total_material_available_at_assignment, 0)
        as total_material_available_at_assignment,
    coalesce(materials.total_material_used, 0) as total_material_used,
    coalesce(materials.estimated_material_value, 0) as estimated_material_value,
    coalesce(materials.material_shortage_flag, false) as material_shortage_flag,
    coalesce(materials.shortage_line_count, 0) as shortage_line_count,
    assets.asset_type,
    assets.condition,
    assets.criticality,
    assets.failure_count,
    assets.asset_age_years,
    assets.maintenance_event_count,
    assets.incident_count,
    locations.region,
    locations.area_code as job_site_name,
    crews.crew_name,
    work_orders.project_id,
    projects.project_name,
    work_orders.subcontractor_id,
    subcontractors.subcontractor_name,
    subcontractors.trade as subcontractor_trade,
    coalesce(subcontractors.contract_type, 'none') as subcontractor_contract_type,
    change_orders.change_order_count,
    change_orders.approved_change_order_count,
    change_orders.approved_change_order_amount,
    change_orders.pending_change_order_count,
    change_orders.pending_change_order_amount,
    change_orders.pre_start_change_order_count,
    change_orders.pre_start_change_order_value_pct,
    costs.estimated_cost + change_orders.approved_change_order_amount as revised_budget
from {{ ref('stg_work_orders') }} as work_orders
inner join {{ ref('int_work_order_costs') }} as costs
    on work_orders.work_order_id = costs.work_order_id
inner join {{ ref('int_work_order_labor') }} as labor
    on work_orders.work_order_id = labor.work_order_id
inner join {{ ref('int_equipment_history') }} as assets
    on work_orders.asset_id = assets.asset_id
inner join {{ ref('stg_job_sites') }} as locations
    on work_orders.location_id = locations.location_id
left join {{ ref('int_work_order_material_status') }} as materials
    on work_orders.work_order_id = materials.work_order_id
left join {{ ref('stg_crews') }} as crews
    on work_orders.crew_id = crews.crew_id
inner join {{ ref('stg_projects') }} as projects
    on work_orders.project_id = projects.project_id
left join {{ ref('stg_subcontractors') }} as subcontractors
    on work_orders.subcontractor_id = subcontractors.subcontractor_id
inner join {{ ref('int_work_order_change_orders') }} as change_orders
    on work_orders.work_order_id = change_orders.work_order_id
