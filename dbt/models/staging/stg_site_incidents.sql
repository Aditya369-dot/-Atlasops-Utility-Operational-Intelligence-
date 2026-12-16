select
    trim(incident_id) as incident_id,
    trim(asset_id) as asset_id,
    nullif(trim(work_order_id), '') as work_order_id,
    trim(incident_type) as incident_type,
    trim(severity) as severity,
    occurred_at,
    resolved_at,
    trim(description) as description
from {{ source('raw', 'site_incidents') }}
