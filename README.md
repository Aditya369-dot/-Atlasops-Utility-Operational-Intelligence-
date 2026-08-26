# AtlasOps

AtlasOps is a fictional industrial operations AI platform.

All data will be synthetic, and no employer or proprietary data is used.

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
```

The risk endpoint uses the saved V1 scikit-learn model to estimate significant
cost-overrun probability. It is decision support, not an authoritative operational decision.
Individual work-order investigations display this predicted risk when available.

Set backend-only `OPENAI_API_KEY` and `OPENAI_MODEL` values in `.env.local` to enable `POST /api/v1/work-orders/{work_order_id}/ai-investigation`. The optional AI investigator synthesizes deterministic AtlasOps evidence and ML risk into a grounded summary; core deterministic functionality remains available without AI.

Run backend tests from `apps/api`:

```powershell
python -m pytest
```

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
