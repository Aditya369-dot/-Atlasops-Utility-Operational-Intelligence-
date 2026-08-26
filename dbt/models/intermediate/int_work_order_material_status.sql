select
    work_order_materials.work_order_id,
    count(*) as material_line_count,
    sum(work_order_materials.quantity_required) as total_material_required,
    sum(work_order_materials.quantity_available_at_assignment) as total_material_available_at_assignment,
    sum(work_order_materials.quantity_used) as total_material_used,
    sum(work_order_materials.quantity_required * work_order_materials.unit_cost) as estimated_material_value,
    bool_or(
        work_order_materials.quantity_available_at_assignment
        < work_order_materials.quantity_required
    ) as material_shortage_flag,
    count(*) filter (
        where work_order_materials.quantity_available_at_assignment
            < work_order_materials.quantity_required
    ) as shortage_line_count
from {{ ref('stg_work_order_materials') }} as work_order_materials
inner join {{ ref('stg_materials') }} as materials using (material_id)
group by work_order_materials.work_order_id
