select
    trim(asset_id) as asset_id,
    trim(location_id) as location_id,
    trim(asset_type) as asset_type,
    nullif(trim(manufacturer), '') as manufacturer,
    install_date,
    trim(condition) as condition,
    trim(criticality) as criticality,
    failure_count
from {{ source('raw', 'equipment') }}
