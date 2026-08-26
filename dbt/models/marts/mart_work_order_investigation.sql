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
    crews.crew_name
from {{ ref('stg_work_orders') }} as work_orders
inner join {{ ref('int_work_order_costs') }} as costs
    on work_orders.work_order_id = costs.work_order_id
inner join {{ ref('int_work_order_labor') }} as labor
    on work_orders.work_order_id = labor.work_order_id
inner join {{ ref('int_asset_history') }} as assets
    on work_orders.asset_id = assets.asset_id
inner join {{ ref('stg_locations') }} as locations
    on work_orders.location_id = locations.location_id
left join {{ ref('int_work_order_material_status') }} as materials
    on work_orders.work_order_id = materials.work_order_id
left join {{ ref('stg_crews') }} as crews
    on work_orders.crew_id = crews.crew_id
