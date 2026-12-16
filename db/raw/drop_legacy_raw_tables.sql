-- One-time upgrade from the pre-construction layout (raw.locations, raw.assets,
-- raw.maintenance_events, raw.incidents). All raw data is synthetic and is reloaded
-- by the seed right after this, so the old tables are dropped rather than migrated.
-- Does nothing once raw.locations is gone.
do $$
begin
    if to_regclass('raw.locations') is not null then
        drop table if exists
            raw.work_order_snapshot_predictions, raw.incidents, raw.maintenance_events,
            raw.work_order_materials, raw.cost_records, raw.work_order_snapshots,
            raw.work_orders, raw.assets, raw.materials, raw.crews, raw.locations
            cascade;
        drop view if exists staging.stg_assets, staging.stg_locations, staging.stg_maintenance_events,
            staging.stg_incidents, staging.int_asset_history cascade;
    end if;
end
$$;
