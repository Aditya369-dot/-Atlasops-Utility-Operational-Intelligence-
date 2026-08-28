select
    snapshot_id,
    predicted_overrun_probability::numeric as predicted_overrun_probability,
    lower(trim(predicted_risk_band)) as predicted_risk_band,
    model_version
from {{ source('raw', 'work_order_snapshot_predictions') }}
