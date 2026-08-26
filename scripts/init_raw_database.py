"""Create the AtlasOps PostgreSQL raw schema and tables."""

from __future__ import annotations

import os
import sys
from pathlib import Path

import psycopg
from dotenv import load_dotenv


PROJECT_ROOT = Path(__file__).resolve().parents[1]
SQL_FILES = (
    PROJECT_ROOT / "db" / "raw" / "create_raw_schema.sql",
    PROJECT_ROOT / "db" / "raw" / "create_raw_tables.sql",
)


def main() -> int:
    load_dotenv(PROJECT_ROOT / ".env.local", override=False)
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        print("Error: DATABASE_URL is not set in the environment or root .env.local file.", file=sys.stderr)
        return 1

    try:
        with psycopg.connect(database_url) as connection:
            with connection.cursor() as cursor:
                for sql_file in SQL_FILES:
                    cursor.execute(sql_file.read_text(encoding="utf-8"))
        print("Raw schema and tables initialized successfully.")
        return 0
    except OSError as exc:
        print(f"Error: could not read raw database SQL: {exc}", file=sys.stderr)
        return 1
    except psycopg.Error:
        print(
            "Error: PostgreSQL initialization failed. Verify DATABASE_URL and database availability.",
            file=sys.stderr,
        )
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
