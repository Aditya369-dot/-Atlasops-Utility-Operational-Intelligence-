select
    trim(work_order_id) as work_order_id,
    trim(material_id) as material_id,
    quantity_required,
    quantity_available_at_assignment,
    quantity_used,
    unit_cost
from {{ source('raw', 'work_order_materials') }}
