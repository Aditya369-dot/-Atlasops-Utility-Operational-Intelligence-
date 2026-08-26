select
    trim(material_id) as material_id,
    trim(material_name) as material_name,
    trim(material_category) as material_category,
    trim(unit_of_measure) as unit_of_measure,
    active
from {{ source('raw', 'materials') }}
