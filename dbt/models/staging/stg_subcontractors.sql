select
    trim(subcontractor_id) as subcontractor_id,
    trim(subcontractor_name) as subcontractor_name,
    trim(trade) as trade,
    trim(scope) as scope,
    trim(contract_type) as contract_type,
    active
from {{ source('raw', 'subcontractors') }}
