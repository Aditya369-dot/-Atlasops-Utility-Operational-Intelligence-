-- AtlasOps is only ever read and written by the FastAPI server, which connects
-- with a server-side database role. Nothing here should be reachable through
-- Supabase's public data API (the anon / authenticated roles).
--
-- 1. Turn on row level security for every AtlasOps table (no policies = no access
--    for any role that is not the table owner or a superuser-style role).
-- 2. Remove every privilege that the anon / authenticated roles could hold.
-- Safe to run repeatedly, and safe on a plain local Postgres (the roles are optional).

do $$
declare
    item record;
begin
    for item in
        select schemaname, tablename
        from pg_tables
        where schemaname in ('raw', 'staging', 'app', 'rag')
    loop
        execute format('alter table %I.%I enable row level security', item.schemaname, item.tablename);
    end loop;

    for item in select rolname from pg_roles where rolname in ('anon', 'authenticated') loop
        execute format('revoke all on schema raw, staging, app, rag from %I', item.rolname);
        execute format('revoke all on all tables in schema raw, staging, app, rag from %I', item.rolname);
        execute format('revoke all on all sequences in schema raw, staging, app, rag from %I', item.rolname);
        execute format('revoke all on all functions in schema raw, staging, app, rag from %I', item.rolname);
    end loop;
end
$$;
