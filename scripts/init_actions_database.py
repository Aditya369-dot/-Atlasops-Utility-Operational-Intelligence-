"""Create the AtlasOps application action-proposal table."""

import os
import sys
from pathlib import Path

import psycopg
from dotenv import load_dotenv


PROJECT_ROOT = Path(__file__).resolve().parents[1]
SQL_FILES = (
    PROJECT_ROOT / "db" / "actions" / "create_actions_schema.sql",
    PROJECT_ROOT / "db" / "actions" / "create_action_proposals.sql",
    PROJECT_ROOT / "db" / "actions" / "create_action_executions.sql",
)


def main() -> int:
    load_dotenv(PROJECT_ROOT / ".env.local", override=False)
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        print("Error: DATABASE_URL is not configured.", file=sys.stderr)
        return 1
    try:
        with psycopg.connect(database_url) as connection:
            with connection.cursor() as cursor:
                for sql_file in SQL_FILES:
                    cursor.execute(sql_file.read_text(encoding="utf-8"))
        print("Action proposal and execution schema initialized successfully.")
        return 0
    except (OSError, psycopg.Error):
        print("Error: action proposal database initialization failed.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
