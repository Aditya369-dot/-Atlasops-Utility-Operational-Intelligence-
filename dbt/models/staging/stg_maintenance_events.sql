select
    trim(maintenance_event_id) as maintenance_event_id,
    trim(asset_id) as asset_id,
    trim(event_type) as event_type,
    occurred_at,
    duration_hours,
    trim(description) as description
from {{ source('raw', 'maintenance_events') }}
