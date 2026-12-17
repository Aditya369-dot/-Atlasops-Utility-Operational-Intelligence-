# AtlasOps Deployment (Supabase + Vercel)

AtlasOps runs as three pieces, all on free-tier-friendly services:

| Piece | Where | Project / folder |
| --- | --- | --- |
| Database (Postgres) | Supabase project **AtlasOps** | filled by `scripts/seed_supabase.py` |
| API (FastAPI) | Vercel project **atlasops-api** (new) | repository root, entrypoint `index.py` |
| Website (Next.js) | Vercel project **atlasops-utility-operational-intelligence** | `apps/web` |

## 1. Database: one command

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r scripts/requirements.txt
export DATABASE_URL='postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres'
python scripts/seed_supabase.py
```

Use the **session pooler** string from Supabase → Connect (host `*.pooler.supabase.com`, port 5432). The direct `db.<ref>.supabase.co` host only works over IPv6.

The command is safe to repeat: it recreates the tables, reloads the synthetic CSVs, re-scores every snapshot with the saved risk model, rebuilds the dbt staging layer, turns on row level security, and checks the row counts (including `WO-000006`). It takes under a minute.

Useful options: `--regenerate` (rebuild the synthetic CSVs first; the generator is deterministic, seed 42), `--dbt` (build staging with dbt and run its 125 data tests instead of the exported SQL), `--rag` (also embed the synthetic documents; needs `OPENAI_API_KEY`).

If you change a model under `dbt/models`, regenerate the plain-SQL copy with `python scripts/export_staging_sql.py` and commit `db/staging/build_staging.sql`.

### Security

The API connects server-side, so nothing needs to be reachable through Supabase's public data API. `db/security/secure_schemas.sql` (run by the seed command) enables row level security on every table in `raw`, `staging`, `app` and `rag` and removes all access for the `anon` and `authenticated` roles. Supabase's advisor will show "RLS enabled, no policy" notices for these tables; that is intentional.

### Dedicated API login

The API should not use the main `postgres` login. Create a limited one once (choose your own strong password) and let the seed command grant it access:

```sql
create role atlasops_api login password '<strong password>' nosuperuser nocreatedb nocreaterole noinherit;
```

`db/security/grant_api_role.sql` (run by the seed command, or by hand) gives it read-only access to `raw`, `staging` and `rag`, read/write on `app`, and the matching row level security policies. Re-run it after any rebuild of the mart tables.

### Without a database password

`seed_supabase.py` needs the connection string. If you only have Supabase tooling access (for example an AI assistant with the Supabase connector), run the same pipeline against a scratch local Postgres, dump `raw` with `pg_dump --data-only --inserts -n raw`, and apply `db/raw/*.sql`, `db/actions/*.sql`, `db/observability/*.sql`, `db/rag/*.sql`, the data, `db/staging/build_staging.sql` and `db/security/secure_schemas.sql` in that order. This is how the first load was done.

## 2. API on Vercel

Create a **new** Vercel project from this repository:

- Root Directory: the repository root (leave it empty). The API needs `ml/artifacts` and `evals/results`, which sit outside `apps/api`.
- Framework preset: **FastAPI** (set it explicitly; with "Other" the build fails with "The pattern index.py defined in `functions` doesn't match any Serverless Functions"). Vercel finds `index.py`, installs the root `requirements.txt`, and uses `vercel.json` (60 second function limit, unneeded folders excluded).
- Python version comes from `.python-version`.

Environment variables (Production and Preview):

| Name | Value |
| --- | --- |
| `DATABASE_URL` | Supabase **transaction pooler** string (port 6543) for the dedicated `atlasops_api` login, e.g. `postgresql://atlasops_api.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres?sslmode=require` (copy the exact host from Supabase → Connect; it is `aws-0-` or `aws-1-` depending on the project) |
| `CORS_ALLOWED_ORIGINS` | `https://atlasops-construction.vercel.app,https://atlasops-utility-operational-intell.vercel.app,https://snapbiz.ai,https://www.snapbiz.ai` (comma separated). The site is served at `https://atlasops-construction.vercel.app`; the old `atlasops-utility-operational-intell.vercel.app` address 308-redirects there. |
| `OPENAI_API_KEY`, `OPENAI_MODEL` (`gpt-5.4-mini`), `OPENAI_EMBEDDING_MODEL` (`text-embedding-3-small`) | optional; only for AI investigations and RAG |
| `AI_INVESTIGATION_RATE_LIMIT_PER_HOUR` | `3` (note: the counter is in memory, so on serverless it is per running instance, not a hard global cap) |

Check `https://<api-project>.vercel.app/ready`: `database: ok` and `ml: ok` mean the core app works. `rag` and `ai_configured` stay degraded until the OpenAI key and the RAG documents are added.

The bundle is about 360 MB of Python packages, under Vercel's 500 MB limit for Python functions.

## 3. Website on Vercel

In the existing website project (Root Directory `apps/web`), set `NEXT_PUBLIC_API_BASE_URL` to the new API origin and redeploy. The value is baked in at build time, so a redeploy is required.

## Portfolio rewrite

In the separate snapbiz.ai project, keep exact external rewrites that preserve the base path:

```json
{
  "rewrites": [
    { "source": "/atlasops", "destination": "https://<vercel-project>/atlasops" },
    { "source": "/atlasops/:path*", "destination": "https://<vercel-project>/atlasops/:path*" }
  ]
}
```

Never place database or OpenAI credentials in the frontend or portfolio environment variables.
