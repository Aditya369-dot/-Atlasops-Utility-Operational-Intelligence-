select snapshot_id
from {{ ref('mart_work_order_tracking') }}
where predicted_overrun_probability < 0
   or predicted_overrun_probability > 1
