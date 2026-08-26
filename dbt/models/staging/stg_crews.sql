select
    trim(crew_id) as crew_id,
    trim(crew_name) as crew_name,
    trim(region) as region,
    trim(experience_level) as experience_level,
    active
from {{ source('raw', 'crews') }}
