select
    trim(location_id) as location_id,
    trim(region) as region,
    trim(area_code) as area_code,
    trim(location_type) as location_type,
    active
from {{ source('raw', 'locations') }}
