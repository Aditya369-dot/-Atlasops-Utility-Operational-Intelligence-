"""Vercel entrypoint for the AtlasOps API.

Vercel looks for a FastAPI instance named `app` at the repository root. The real
application lives in apps/api, so this shim only puts it on the import path.
Deploy this as its own Vercel project with the repository root as the Root Directory
(see docs/deployment.md).
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "apps" / "api"))

from app.main import app  # noqa: E402,F401
