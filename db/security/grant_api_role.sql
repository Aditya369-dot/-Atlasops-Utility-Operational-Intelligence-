-- Least-privilege access for the FastAPI server's database login `atlasops_api`.
-- Create the login once (see docs/deployment.md), then this file grants it exactly
-- what the API needs. It does nothing if the role does not exist, and is safe to re-run
-- (the seed command re-runs it, because rebuilding the mart tables drops their grants).
--
--   raw, staging : read only
--   app          : read + insert/update (action proposals, executions, AI event log)
--   rag          : read only (the document search)
-- Row level security is on for these tables, so the role also gets explicit policies.

do $$
declare
    item record;
begin
    if not exists (select 1 from pg_roles where rolname = 'atlasops_api') then
        raise notice 'Role atlasops_api does not exist; skipping API grants';
        return;
    end if;

    grant usage on schema raw, staging, app, rag to atlasops_api;
    grant select on all tables in schema raw, staging, rag to atlasops_api;
    grant select, insert, update on all tables in schema app to atlasops_api;

    for item in
        select schemaname, tablename
        from pg_tables
        where schemaname in ('raw', 'staging', 'app', 'rag')
    loop
        execute format('drop policy if exists atlasops_api_access on %I.%I', item.schemaname, item.tablename);
        if item.schemaname = 'app' then
            execute format(
                'create policy atlasops_api_access on %I.%I for all to atlasops_api using (true) with check (true)',
                item.schemaname, item.tablename);
        else
            execute format(
                'create policy atlasops_api_access on %I.%I for select to atlasops_api using (true)',
                item.schemaname, item.tablename);
        end if;
    end loop;
end
$$;
