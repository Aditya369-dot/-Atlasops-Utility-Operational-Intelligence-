import os
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import Engine, create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.pool import NullPool


PROJECT_ROOT = Path(__file__).resolve().parents[3]


def _is_serverless(url) -> bool:
    """True on Vercel, or when talking to Supabase's shared connection pooler."""
    return bool(os.getenv("VERCEL")) or "pooler.supabase.com" in (url.host or "")


@lru_cache
def get_engine() -> Engine:
    load_dotenv(PROJECT_ROOT / ".env.local", override=False)
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise RuntimeError("DATABASE_URL is not configured")

    url = make_url(database_url)
    if url.drivername in {"postgres", "postgresql"}:
        url = url.set(drivername="postgresql+psycopg")

    if _is_serverless(url):
        # Serverless functions start and stop constantly, so keep no pool of our own:
        # Supabase's pooler already does that job. Turning off prepared statements is
        # required for the pooler's transaction mode (port 6543) and harmless otherwise.
        return create_engine(
            url,
            poolclass=NullPool,
            connect_args={"prepare_threshold": None, "connect_timeout": 10},
        )

    return create_engine(url)
