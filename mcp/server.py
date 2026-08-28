"""Read-only AtlasOps MCP server."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any


PROJECT_ROOT = Path(__file__).resolve().parents[1]
API_ROOT = PROJECT_ROOT / "apps" / "api"
if str(API_ROOT) not in sys.path:
    sys.path.insert(0, str(API_ROOT))

from mcp.server.fastmcp import FastMCP  # noqa: E402

from app.ml import FeatureContractError, ModelUnavailableError, get_cost_overrun_predictor  # noqa: E402
from app.retrieval import RetrievalError, get_document_retriever  # noqa: E402
from app.services.work_orders import get_work_order_service  # noqa: E402


server = FastMCP(
    "AtlasOps",
    instructions="Read-only access to synthetic AtlasOps operational evidence.",
    json_response=True,
)


class AtlasOpsToolError(RuntimeError):
    """Safe error returned by AtlasOps MCP tools."""


@server.tool()
def get_work_order(work_order_id: str) -> dict[str, Any]:
    """Return compact deterministic investigation evidence for a work order."""
    try:
        investigation = get_work_order_service().get_investigation(work_order_id)
        if investigation is None:
            raise AtlasOpsToolError("Work order not found")
        return investigation.model_dump(mode="json")
    except AtlasOpsToolError:
        raise
    except Exception:
        raise AtlasOpsToolError("Work order data is unavailable") from None


@server.tool()
def get_work_order_risk(work_order_id: str) -> dict[str, Any]:
    """Return the existing AtlasOps ML cost-overrun risk result."""
    try:
        risk = get_work_order_service().get_risk(work_order_id)
        if risk is None:
            raise AtlasOpsToolError("Work order not found")
        return risk.model_dump(mode="json")
    except AtlasOpsToolError:
        raise
    except Exception:
        raise AtlasOpsToolError("Work order risk is unavailable") from None


@server.tool()
def get_asset_history(asset_id: str) -> dict[str, Any]:
    """Return compact deterministic history for one synthetic asset."""
    try:
        history = get_work_order_service().get_asset_history(asset_id)
        if history is None:
            raise AtlasOpsToolError("Asset not found")
        return history.model_dump(mode="json")
    except AtlasOpsToolError:
        raise
    except Exception:
        raise AtlasOpsToolError("Asset history is unavailable") from None


@server.tool()
def search_documents(
    query: str,
    work_order_id: str | None = None,
    asset_id: str | None = None,
) -> list[dict[str, str]]:
    """Search at most three retrieved synthetic operational document chunks."""
    if not query.strip():
        raise AtlasOpsToolError("Search query is required")
    try:
        chunks = get_document_retriever().retrieve(
            query=query,
            work_order_id=work_order_id,
            asset_id=asset_id,
            top_k=3,
        )
        return [{
            "document_id": chunk.document_id,
            "document_type": chunk.document_type,
            "title": chunk.title,
            "excerpt": chunk.content[:240],
            "relationship": chunk.relationship,
        } for chunk in chunks[:3]]
    except RetrievalError:
        raise AtlasOpsToolError("Document search is unavailable") from None
    except AtlasOpsToolError:
        raise
    except Exception:
        raise AtlasOpsToolError("Document search is unavailable") from None


if __name__ == "__main__":
    try:
        get_cost_overrun_predictor()
    except (ModelUnavailableError, FeatureContractError):
        pass
    server.run()
