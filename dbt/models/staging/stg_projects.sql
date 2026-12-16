select
    trim(project_id) as project_id,
    trim(project_name) as project_name,
    trim(location_id) as location_id,
    trim(client_name) as client_name,
    trim(contract_type) as contract_type,
    original_budget,
    contract_value,
    start_date,
    planned_finish_date,
    trim(project_status) as project_status
from {{ source('raw', 'projects') }}
