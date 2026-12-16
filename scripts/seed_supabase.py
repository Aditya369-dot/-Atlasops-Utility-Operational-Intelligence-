"""One command to build or refresh the whole AtlasOps database.

    python scripts/seed_supabase.py            # needs DATABASE_URL

What it does, in order:
  1. creates the raw, app, rag and staging schemas and tables (db/*.sql)
  2. regenerates the synthetic CSV data if it is missing (--regenerate to force it)
  3. loads the CSVs into raw.* (replaces whatever was there)
  4. scores every snapshot with the saved risk model (raw.work_order_snapshot_predictions)
  5. rebuilds the staging views and mart tables (db/staging/build_staging.sql,
     or `dbt build` with --dbt, which also runs the dbt data tests)
  6. locks the tables down (row level security, no anon/authenticated access) and
     grants the optional least-privilege `atlasops_api` login its read/write access
  7. verifies row counts and that WO-000006 is queryable

DATABASE_URL is read from the environment or the root .env.local.
For Supabase use the *session pooler* string (host *.pooler.supabase.com, port 5432);
the direct db.<ref>.supabase.co host is IPv6-only.
RAG embeddings need an OpenAI key and are loaded separately with
scripts/ingest_rag_documents.py (use --rag to run it as part of this command).
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlsplit

import psycopg
from dotenv import load_dotenv


PROJECT_ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = PROJECT_ROOT / "scripts"
DATA_DIR = PROJECT_ROOT / "data" / "synthetic" / "v1"
SQL_ORDER = (
    "db/raw/create_raw_schema.sql",
    "db/raw/drop_legacy_raw_tables.sql",
    "db/raw/create_raw_tables.sql",
    "db/actions/create_actions_schema.sql",
    "db/actions/create_action_proposals.sql",
    "db/actions/create_action_executions.sql",
    "db/observability/create_ai_investigation_events.sql",
)
RAG_SQL = (
    "db/rag/create_rag_schema.sql",
    "db/rag/create_document_chunks.sql",
)
EXPECTED_RAW_TABLES = (
    "job_sites", "crews", "materials", "equipment", "subcontractors", "projects", "work_orders",
    "work_order_snapshots", "work_order_snapshot_predictions", "cost_records", "work_order_materials",
    "site_inspections", "site_incidents", "change_orders",
)


def step(message: str) -> None:
    print(f"\n==> {message}", flush=True)


def run_script(*args: str) -> None:
    subprocess.run([sys.executable, *args], cwd=PROJECT_ROOT, check=True)


def apply_sql(connection: psycopg.Connection, relative_paths: tuple[str, ...]) -> None:
    with connection.cursor() as cursor:
        for relative in relative_paths:
            cursor.execute((PROJECT_ROOT / relative).read_text(encoding="utf-8"))
    connection.commit()


def verify(connection: psycopg.Connection) -> None:
    with connection.cursor() as cursor:
        print("Row counts:")
        for table in EXPECTED_RAW_TABLES:
            cursor.execute(f"select count(*) from raw.{table}")
            print(f"  raw.{table}: {cursor.fetchone()[0]:,}")
        for table in ("mart_work_order_investigation", "mart_work_order_tracking", "mart_project_budget"):
            cursor.execute(f"select count(*) from staging.{table}")
            count = cursor.fetchone()[0]
            print(f"  staging.{table}: {count:,}")
            if count == 0:
                raise SystemExit(f"staging.{table} is empty")
        cursor.execute(
            "select count(*) from staging.mart_work_order_investigation where work_order_id = 'WO-000006'"
        )
        if cursor.fetchone()[0] != 1:
            raise SystemExit("WO-000006 was not found in the investigation mart")
        cursor.execute(
            "select count(*), count(*) filter (where significant_cost_overrun) "
            "from staging.mart_work_order_investigation"
        )
        total, overruns = cursor.fetchone()
        print(f"Summary check: {total:,} work orders, {overruns:,} significant overruns; WO-000006 present.")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--regenerate", action="store_true", help="regenerate the synthetic CSVs first")
    parser.add_argument("--dbt", action="store_true", help="build staging with dbt (runs data tests) instead of the exported SQL")
    parser.add_argument("--rag", action="store_true", help="also embed and load RAG documents (needs OPENAI_API_KEY)")
    args = parser.parse_args()

    load_dotenv(PROJECT_ROOT / ".env.local", override=False)
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        print("DATABASE_URL is not set (environment or root .env.local).", file=sys.stderr)
        return 1
    host = (urlsplit(database_url).hostname or "")
    if host.startswith("db.") and host.endswith(".supabase.co"):
        print(
            "Warning: direct Supabase hosts are IPv6-only. If this fails, use the session pooler "
            "connection string (*.pooler.supabase.com:5432).",
            file=sys.stderr,
        )

    try:
        if args.regenerate or not (DATA_DIR / "work_orders.csv").is_file():
            step("Generating synthetic data (seed 42)")
            run_script("scripts/generate_synthetic_data.py")

        step("Creating schemas and tables")
        with psycopg.connect(database_url) as connection:
            apply_sql(connection, SQL_ORDER)
            try:
                apply_sql(connection, RAG_SQL)
            except psycopg.Error as error:
                connection.rollback()
                print(f"Skipped RAG table (pgvector unavailable here?): {error.__class__.__name__}")

        step("Loading raw synthetic data")
        run_script("scripts/load_raw_data.py")

        step("Scoring snapshots with the risk model")
        run_script("ml/score_work_order_snapshots.py")

        if args.dbt:
            step("Building staging with dbt (includes data tests)")
            run_script("scripts/run_dbt.py", "build")
        else:
            step("Building staging views and marts")
            with psycopg.connect(database_url) as connection:
                apply_sql(connection, ("db/staging/build_staging.sql",))

        step("Locking down tables (row level security)")
        with psycopg.connect(database_url) as connection:
            apply_sql(connection, ("db/security/secure_schemas.sql", "db/security/grant_api_role.sql"))

        if args.rag:
            step("Loading RAG documents")
            run_script("scripts/generate_synthetic_documents.py")
            run_script("scripts/ingest_rag_documents.py")

        step("Verifying")
        with psycopg.connect(database_url) as connection:
            verify(connection)
        print("\nDone. The database is ready.")
        return 0
    except subprocess.CalledProcessError as error:
        print(f"\nA step failed (exit {error.returncode}). Nothing else was changed after it.", file=sys.stderr)
        return 1
    except psycopg.Error as error:
        print(f"\nDatabase error: {error.__class__.__name__}. Check DATABASE_URL and that the database is awake.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
