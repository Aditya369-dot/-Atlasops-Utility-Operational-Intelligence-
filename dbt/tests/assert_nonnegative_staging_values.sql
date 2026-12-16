select 'stg_equipment' as model_name
from {{ ref('stg_equipment') }}
where failure_count < 0

union all

select 'stg_work_orders' as model_name
from {{ ref('stg_work_orders') }}
where estimated_hours < 0
   or actual_hours < 0
   or estimated_cost <= 0
   or committed_cost < 0
   or actual_cost < 0

union all

select 'stg_cost_records' as model_name
from {{ ref('stg_cost_records') }}
where amount < 0

union all

select 'stg_work_order_materials' as model_name
from {{ ref('stg_work_order_materials') }}
where quantity_required <= 0
   or quantity_available_at_assignment < 0
   or quantity_used < 0
   or unit_cost < 0
