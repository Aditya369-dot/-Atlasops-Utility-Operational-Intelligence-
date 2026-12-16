"""Load AtlasOps V1 synthetic CSV files into PostgreSQL raw tables."""

from __future__ import annotations

import csv
import os
import sys
from pathlib import Path

import psycopg
from dotenv import load_dotenv
from psycopg import sql


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = PROJECT_ROOT / "data" / "synthetic" / "v1"
TABLES = (
    "job_sites",
    "crews",
    "materials",
    "equipment",
    "subcontractors",
    "projects",
    "work_orders",
    "work_order_snapshots",
    "cost_records",
    "work_order_materials",
    "site_inspections",
    "site_incidents",
    "change_orders",
)
PRIMARY_KEYS = {
    "job_sites": ("location_id",),
    "subcontractors": ("subcontractor_id",),
    "projects": ("project_id",),
    "change_orders": ("change_order_id",),
    "crews": ("crew_id",),
    "materials": ("material_id",),
    "equipment": ("asset_id",),
    "work_orders": ("work_order_id",),
    "work_order_snapshots": ("snapshot_id",),
    "cost_records": ("cost_record_id",),
    "work_order_materials": ("work_order_id", "material_id"),
    "site_inspections": ("maintenance_event_id",),
    "site_incidents": ("incident_id",),
}
REQUIRED_COLUMNS = {
    "job_sites": ("location_id", "region", "area_code", "location_type", "active"),
    "subcontractors": ("subcontractor_id", "subcontractor_name", "trade", "scope", "contract_type", "active"),
    "projects": ("project_id", "project_name", "location_id", "client_name", "contract_type", "original_budget", "contract_value", "start_date", "planned_finish_date", "project_status"),
    "change_orders": ("change_order_id", "work_order_id", "project_id", "amount", "status", "reason", "submitted_at", "description"),
    "crews": ("crew_id", "crew_name", "region", "experience_level", "active"),
    "materials": ("material_id", "material_name", "material_category", "unit_of_measure", "active"),
    "equipment": ("asset_id", "location_id", "asset_type", "condition", "criticality", "failure_count"),
    "work_orders": (
        "work_order_id", "asset_id", "location_id", "work_type", "priority", "status", "created_at",
        "estimated_hours", "actual_hours", "estimated_cost", "committed_cost", "actual_cost", "description", "project_id",
    ),
    "work_order_snapshots": (
        "snapshot_id", "work_order_id", "snapshot_date", "status_at_snapshot",
        "percent_complete", "estimated_cost", "committed_cost_to_date",
        "actual_cost_to_date", "estimated_hours", "actual_hours_to_date",
        "material_shortage_flag",
    ),
    "cost_records": ("cost_record_id", "work_order_id", "cost_type", "amount", "recorded_at"),
    "work_order_materials": (
        "work_order_id", "material_id", "quantity_required", "quantity_available_at_assignment",
        "quantity_used", "unit_cost",
    ),
    "site_inspections": ("maintenance_event_id", "asset_id", "event_type", "occurred_at", "description"),
    "site_incidents": ("incident_id", "asset_id", "incident_type", "severity", "occurred_at", "description"),
}


def csv_metadata(table: str) -> tuple[list[str], int]:
    path = DATA_DIR / f"{table}.csv"
    if not path.is_file():
        raise FileNotFoundError(f"Required synthetic source file not found: {path}")
    with path.open(newline="", encoding="utf-8") as handle:
        reader = csv.reader(handle)
        try:
            columns = next(reader)
        except StopIteration as exc:
            raise ValueError(f"Synthetic source file is empty: {path}") from exc
        return columns, sum(1 for _ in reader)


def load_table(cursor: psycopg.Cursor[object], table: str, columns: list[str]) -> None:
    statement = sql.SQL("COPY raw.{} ({}) FROM STDIN WITH (FORMAT CSV, HEADER TRUE)").format(
        sql.Identifier(table),
        sql.SQL(", ").join(map(sql.Identifier, columns)),
    )
    with (DATA_DIR / f"{table}.csv").open("r", encoding="utf-8", newline="") as source:
        with cursor.copy(statement) as copy:
            while chunk := source.read(1024 * 1024):
                copy.write(chunk)


def validate(cursor: psycopg.Cursor[object], expected_counts: dict[str, int]) -> dict[str, int]:
    actual_counts: dict[str, int] = {}
    errors: list[str] = []
    for table in TABLES:
        cursor.execute(sql.SQL("SELECT COUNT(*) FROM raw.{}").format(sql.Identifier(table)))
        actual = int(cursor.fetchone()[0])
        actual_counts[table] = actual
        if actual == 0 or actual != expected_counts[table]:
            errors.append(f"{table}: expected {expected_counts[table]} rows, found {actual}")

        key_columns = PRIMARY_KEYS[table]
        cursor.execute(
            sql.SQL("SELECT COUNT(*) FROM (SELECT {} FROM raw.{} GROUP BY {} HAVING COUNT(*) > 1) duplicates").format(
                sql.SQL(", ").join(map(sql.Identifier, key_columns)),
                sql.Identifier(table),
                sql.SQL(", ").join(map(sql.Identifier, key_columns)),
            )
        )
        if int(cursor.fetchone()[0]) != 0:
            errors.append(f"{table}: duplicate primary keys found")

        null_condition = sql.SQL(" OR ").join(
            sql.SQL("{} IS NULL").format(sql.Identifier(column)) for column in REQUIRED_COLUMNS[table]
        )
        cursor.execute(
            sql.SQL("SELECT COUNT(*) FROM raw.{} WHERE ").format(sql.Identifier(table)) + null_condition
        )
        if int(cursor.fetchone()[0]) != 0:
            errors.append(f"{table}: unexpected nulls found in required fields")

    foreign_key_checks = {
        "equipment.location_id": "SELECT COUNT(*) FROM raw.equipment a LEFT JOIN raw.job_sites l USING (location_id) WHERE l.location_id IS NULL",
        "work_orders.parents": """
            SELECT COUNT(*) FROM raw.work_orders w
            LEFT JOIN raw.equipment a USING (asset_id)
            LEFT JOIN raw.job_sites l ON l.location_id = w.location_id
            LEFT JOIN raw.crews c USING (crew_id)
            LEFT JOIN raw.projects p ON p.project_id = w.project_id
            WHERE a.asset_id IS NULL OR l.location_id IS NULL OR p.project_id IS NULL OR (w.crew_id IS NOT NULL AND c.crew_id IS NULL)
        """,
        "cost_records.work_order_id": "SELECT COUNT(*) FROM raw.cost_records c LEFT JOIN raw.work_orders w USING (work_order_id) WHERE w.work_order_id IS NULL",
        "work_order_snapshots.work_order_id": "SELECT COUNT(*) FROM raw.work_order_snapshots s LEFT JOIN raw.work_orders w USING (work_order_id) WHERE w.work_order_id IS NULL",
        "work_order_materials.parents": """
            SELECT COUNT(*) FROM raw.work_order_materials wm
            LEFT JOIN raw.work_orders w USING (work_order_id)
            LEFT JOIN raw.materials m USING (material_id)
            WHERE w.work_order_id IS NULL OR m.material_id IS NULL
        """,
        "site_inspections.asset_id": "SELECT COUNT(*) FROM raw.site_inspections e LEFT JOIN raw.equipment a USING (asset_id) WHERE a.asset_id IS NULL",
        "site_incidents.parents": """
            SELECT COUNT(*) FROM raw.site_incidents i
            LEFT JOIN raw.equipment a USING (asset_id)
            LEFT JOIN raw.work_orders w USING (work_order_id)
            WHERE a.asset_id IS NULL OR (i.work_order_id IS NOT NULL AND w.work_order_id IS NULL)
        """,
        "change_orders.parents": """
            SELECT COUNT(*) FROM raw.change_orders co
            LEFT JOIN raw.work_orders w USING (work_order_id)
            LEFT JOIN raw.projects p ON p.project_id = co.project_id
            WHERE w.work_order_id IS NULL OR p.project_id IS NULL
        """,
    }
    for relationship, query in foreign_key_checks.items():
        cursor.execute(query)
        if int(cursor.fetchone()[0]) != 0:
            errors.append(f"{relationship}: invalid foreign keys found")

    if errors:
        raise ValueError("Raw data validation failed:\n- " + "\n- ".join(errors))
    return actual_counts


def print_samples(cursor: psycopg.Cursor[object]) -> None:
    print("\nFive work orders with scope/equipment and crew:")
    cursor.execute("""
        SELECT w.work_order_id, a.asset_id, a.asset_type, c.crew_id, c.crew_name
        FROM raw.work_orders w
        JOIN raw.equipment a USING (asset_id)
        LEFT JOIN raw.crews c USING (crew_id)
        ORDER BY w.work_order_id
        LIMIT 5
    """)
    for row in cursor.fetchall():
        print("  " + " | ".join("NULL" if value is None else str(value) for value in row))

    print("\nFive work orders with total cost records:")
    cursor.execute("""
        SELECT w.work_order_id, COUNT(c.cost_record_id), COALESCE(SUM(c.amount), 0)
        FROM raw.work_orders w
        LEFT JOIN raw.cost_records c USING (work_order_id)
        GROUP BY w.work_order_id
        ORDER BY w.work_order_id
        LIMIT 5
    """)
    for row in cursor.fetchall():
        print(f"  {row[0]} | records={row[1]} | total={row[2]}")

    cursor.execute("""
        SELECT ROUND(100.0 * COUNT(*) FILTER (WHERE actual_cost > estimated_cost * 1.25) / NULLIF(COUNT(*), 0), 2)
        FROM raw.work_orders
        WHERE status = 'completed'
    """)
    print(f"\nCompleted work orders significantly over budget: {cursor.fetchone()[0]}%")


def main() -> int:
    load_dotenv(PROJECT_ROOT / ".env.local", override=False)
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        print("Error: DATABASE_URL is not set in the environment or root .env.local file.", file=sys.stderr)
        return 1

    try:
        metadata = {table: csv_metadata(table) for table in TABLES}
        with psycopg.connect(database_url) as connection:
            with connection.cursor() as cursor:
                cursor.execute("SELECT to_regclass('raw.job_sites')")
                if cursor.fetchone()[0] is None:
                    raise RuntimeError("Raw tables do not exist. Run db/raw/create_raw_schema.sql and create_raw_tables.sql first.")
                cursor.execute("""
                    TRUNCATE TABLE
                        raw.work_order_snapshot_predictions, raw.change_orders, raw.site_incidents, raw.site_inspections,
                        raw.work_order_materials, raw.cost_records, raw.work_order_snapshots, raw.work_orders,
                        raw.projects, raw.subcontractors, raw.equipment, raw.materials, raw.crews, raw.job_sites
                """)
                for table in TABLES:
                    load_table(cursor, table, metadata[table][0])
                counts = validate(cursor, {table: metadata[table][1] for table in TABLES})
                print("Raw table row counts:")
                for table in TABLES:
                    print(f"  raw.{table}: {counts[table]:,}")
                print("Validation: passed (counts, nonempty tables, primary keys, foreign keys, required fields)")
                print_samples(cursor)
        return 0
    except psycopg.Error:
        print(
            "Error: PostgreSQL connection or database operation failed. Verify DATABASE_URL, server availability, and raw table setup.",
            file=sys.stderr,
        )
        return 1
    except (OSError, ValueError, RuntimeError) as exc:
        print(f"Error: raw data load failed: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
