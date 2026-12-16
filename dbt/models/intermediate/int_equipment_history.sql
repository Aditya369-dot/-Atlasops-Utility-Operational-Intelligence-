with maintenance_events as (
    select
        asset_id,
        count(*) as maintenance_event_count
    from {{ ref('stg_site_inspections') }}
    group by asset_id
),

incidents as (
    select
        asset_id,
        count(*) as incident_count
    from {{ ref('stg_site_incidents') }}
    group by asset_id
)

select
    assets.asset_id,
    assets.asset_type,
    assets.condition,
    assets.criticality,
    assets.failure_count,
    assets.install_date,
    date_part('year', age(current_date, assets.install_date))::integer as asset_age_years,
    coalesce(maintenance_events.maintenance_event_count, 0) as maintenance_event_count,
    coalesce(incidents.incident_count, 0) as incident_count
from {{ ref('stg_equipment') }} as assets
left join maintenance_events using (asset_id)
left join incidents using (asset_id)
