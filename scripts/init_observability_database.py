"""Create the AtlasOps AI observability table."""

import os
import sys
from pathlib import Path

import psycopg
from dotenv import load_dotenv


PROJECT_ROOT = Path(__file__).resolve().parents[1]
SQL_FILE = PROJECT_ROOT / "db" / "observability" / "create_ai_investigation_events.sql"


def main() -> int:
    load_dotenv(PROJECT_ROOT / ".env.local", override=False)
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        print("Error: DATABASE_URL is not configured.", file=sys.stderr)
        return 1
    try:
        with psycopg.connect(database_url) as connection:
            with connection.cursor() as cursor:
                cursor.execute(SQL_FILE.read_text(encoding="utf-8"))
        print("AI observability table initialized successfully.")
        return 0
    except (OSError, psycopg.Error):
        print("Error: AI observability database initialization failed.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
