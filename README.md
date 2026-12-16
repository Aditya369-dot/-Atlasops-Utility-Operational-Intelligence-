# AtlasOps

Work-order tracking uses reproducible synthetic snapshots. Generate and load the data, run `python ml/score_work_order_snapshots.py`, then build dbt to populate `mart_work_order_tracking` for the read-only tracking API and charts.

AtlasOps is a construction operations analytics demo on synthetic data: it tracks job costs, change orders, subcontractors, crew labor, materials and equipment on work orders across fictional projects, reports budget against actual and forecast cost by project, flags work orders likely to run over budget, and keeps any follow-up action behind a human approval.

All data is synthetic, and no employer or proprietary data is used.

AtlasOps includes a REST API, governed read-only MCP tools, and reusable AI investigation skills.

AtlasOps uses entirely synthetic construction job data and does not contain employer or customer data.

## Frontend

Set `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000` in `apps/web/.env.local`.
Start FastAPI first in one terminal, then Next.js in another.
AtlasOps remains independently deployed and is intended to be exposed later at
`snapbiz.ai/atlasops`.
The AtlasOps development frontend runs at `http://localhost:3001`.

```powershell
# Terminal 2
cd apps/web
npm install
npm run dev
```

## Backend

```powershell
# Terminal 1
cd apps/api
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
uvicorn app.main:app --reload
```

The backend reads `DATABASE_URL` from the operating-system environment first,
then the root `.env.local`. For example:

```text
GET /api/v1/work-orders/WO-000004/investigation
GET /api/v1/work-orders?page=1&page_size=25
GET /api/v1/work-orders?significant_cost_overrun=true&sort_order=desc
GET /api/v1/work-orders/summary
GET /api/v1/work-orders/WO-000004/risk
GET /api/v1/work-orders/WO-001776/change-orders
GET /api/v1/projects
GET /api/v1/projects/PRJ-006
GET /api/v1/subcontractors/summary
```

The risk endpoint uses the saved V1 scikit-learn model to estimate significant
cost-overrun probability. It is decision support, not an authoritative operational decision.
Individual work-order investigations display this predicted risk when available.

Set backend-only `OPENAI_API_KEY` and `OPENAI_MODEL` values in `.env.local` to enable `POST /api/v1/work-orders/{work_order_id}/ai-investigation`. The optional AI investigator synthesizes deterministic AtlasOps evidence and ML risk into a grounded summary; core deterministic functionality remains available without AI.
AI investigations are manually triggered from the selected work-order page and never run automatically, keeping token and API usage controlled.

AI recommendations can be recorded as action proposals for explicit human approval or rejection. Local development uses the placeholder actor `local-analyst`; this is not authentication, and production identity would come from enterprise authentication later. Approval records an auditable decision and performs no operational side effect. Initialize the table from the project root with:

```powershell
python scripts/init_actions_database.py
```

Set `OPENAI_EMBEDDING_MODEL=text-embedding-3-small` to enable optional retrieval over synthetic notes. RAG uses pgvector in PostgreSQL and supplies at most three retrieved chunks to an investigation. AI investigations can cite these synthetic documents so analysts can verify document-supported claims. Generate and ingest the corpus from the project root:

```powershell
python scripts/generate_synthetic_documents.py
python scripts/ingest_rag_documents.py
```

Run backend tests from `apps/api`:

```powershell
python -m pytest
```

Run the AI evaluation suite in no-cost offline mock mode with `python evals/run_evals.py`. Optional `--live` mode consumes API tokens and is capped at three cases; see `evals/README.md`.

`GET /health` confirms that the API process is running. `GET /ready` checks the
database, saved ML artifact, RAG table/configuration, and AI configuration
without making an OpenAI request. Missing optional AI or RAG configuration is
reported as degraded while deterministic APIs remain available.

## One-command database setup

`python scripts/seed_supabase.py` (with `DATABASE_URL` set) builds everything below in one go: schemas, synthetic data, risk scores, dbt staging, and security. See [docs/deployment.md](docs/deployment.md). The step-by-step version follows.

## PostgreSQL raw data

PostgreSQL is required. Create a root `.env.local` containing `DATABASE_URL=postgresql://...`; an existing operating-system variable takes precedence. Then run from the project root:

```powershell
python -m venv scripts/.venv
.\scripts\.venv\Scripts\Activate.ps1
python -m pip install -r scripts/requirements.txt
python scripts/init_raw_database.py
python scripts/load_raw_data.py
```

The loader replaces the nine `raw` table contents with the synthetic `v1` CSV data, validates the load, and prints sample query results.

## dbt staging

dbt uses the root `DATABASE_URL` through a local runner and a credential-free profile:

```powershell
python -m venv dbt/.venv
.\dbt\.venv\Scripts\Activate.ps1
python -m pip install -r dbt/requirements.txt
python scripts/run_dbt.py debug
python scripts/run_dbt.py build
```

## Deployment readiness

AtlasOps is an independent application consisting of:

- Frontend: Next.js.
- Backend: FastAPI.
- Database: PostgreSQL, optionally hosted by Supabase.
- ML: a repository-relative saved scikit-learn artifact.
- RAG: pgvector document chunks in PostgreSQL.
- AI: the OpenAI Responses API, enabled only for explicit user-triggered investigations.
- MCP: a separately started, read-only MCP server.

Copy `.env.example` to an untracked `.env.local` for local development or set
the same values in the deployment environment. Required runtime configuration:

- `DATABASE_URL`: PostgreSQL connection string; required for core data APIs.
- `NEXT_PUBLIC_API_BASE_URL`: public FastAPI base URL used by the browser.
- `FRONTEND_ORIGIN`: allowed frontend origin for backend CORS.

Optional capability configuration:

- `OPENAI_API_KEY` and `OPENAI_MODEL`: both are required to enable AI investigations.
- `OPENAI_EMBEDDING_MODEL`: embedding model for RAG; defaults to `text-embedding-3-small`.

Deploy the frontend and backend as separate processes and include the `ml/artifacts`
directory with the backend source. Initialize the PostgreSQL raw, RAG,
observability, and simulated-action schemas before marking the deployment ready.
No action workflow connects to SAP, email, or another operational system.

See [docs/deployment.md](docs/deployment.md) for the Supabase database, Vercel API and frontend, `/atlasops` base-path, and portfolio rewrite procedure.

## Phase 2: projects, change orders and subcontractors

Dataset v1 now includes 12 projects (one per job site), 16 subcontractors and 2,135 change orders, all synthetic.
`mart_project_budget` rolls work orders and change orders up to budget vs actual per project (original budget,
approved and pending change orders, revised budget, actual to date, forecast at completion, percent complete).
The raw tables use construction names (`raw.job_sites`, `raw.equipment`, `raw.site_inspections`,
`raw.site_incidents`); `python scripts/seed_supabase.py --dbt` drops the old pre-construction tables once
(`db/raw/drop_legacy_raw_tables.sql`) and rebuilds everything. The web app adds a Projects page, change orders
on the work-order page and a subcontractor table in Analytics.
