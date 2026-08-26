"""Run dbt using the root DATABASE_URL without persisting connection fields."""

from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

from dbt.cli.main import dbtRunner
from dotenv import load_dotenv


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DBT_DIR = PROJECT_ROOT / "dbt"
RUNTIME_PROFILE = """atlasops:
  target: dev
  outputs:
    dev:
      type: postgres
      host: \"{{ env_var('DBT_HOST') }}\"
      port: \"{{ env_var('DBT_PORT') | int }}\"
      user: \"{{ env_var('DBT_USER') }}\"
      password: \"{{ env_var('DBT_PASSWORD') }}\"
      dbname: \"{{ env_var('DBT_DBNAME') }}\"
      schema: staging
      sslmode: \"{{ env_var('DBT_SSLMODE') }}\"
      threads: 4
"""


def configure_connection() -> None:
    load_dotenv(PROJECT_ROOT / ".env.local", override=False)
    database_url = os.environ.get("DATABASE_URL", "")
    parsed = urlsplit(database_url)
    if parsed.scheme not in ("postgres", "postgresql") or not all(
        (parsed.hostname, parsed.username, parsed.password, parsed.path.lstrip("/"))
    ):
        raise ValueError("DATABASE_URL must be a complete PostgreSQL connection URL")

    query = parse_qs(parsed.query)
    os.environ.update(
        {
            "DBT_HOST": parsed.hostname or "",
            "DBT_PORT": str(parsed.port or 5432),
            "DBT_USER": unquote(parsed.username or ""),
            "DBT_PASSWORD": unquote(parsed.password or ""),
            "DBT_DBNAME": unquote(parsed.path.lstrip("/")),
            "DBT_SSLMODE": query.get("sslmode", ["require"])[0],
        }
    )


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: python scripts/run_dbt.py <debug|build|...>", file=sys.stderr)
        return 2
    try:
        configure_connection()
        with tempfile.TemporaryDirectory(prefix="atlasops-dbt-") as profiles_dir:
            Path(profiles_dir, "profiles.yml").write_text(RUNTIME_PROFILE, encoding="utf-8")
            result = dbtRunner().invoke(
                [*sys.argv[1:], "--project-dir", str(DBT_DIR), "--profiles-dir", profiles_dir]
            )
        return 0 if result.success else 1
    except ValueError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
