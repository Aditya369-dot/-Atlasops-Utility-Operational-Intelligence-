select
    work_order_id,
    material_id
from {{ ref('stg_work_order_materials') }}
group by work_order_id, material_id
having count(*) > 1
