# AtlasOps MCP Server

This MCP server exposes governed, read-only access to synthetic AtlasOps evidence. It reuses the existing application service, repository, ML risk, and pgvector retrieval logic; it does not call the AI investigator.

Available tools:

- `get_work_order(work_order_id)`
- `get_work_order_risk(work_order_id)`
- `get_asset_history(asset_id)`
- `search_documents(query, work_order_id?, asset_id?)`

Install and run from the project root using the stdio transport:

```powershell
python -m venv mcp/.venv
.\mcp\.venv\Scripts\python -m pip install -r mcp/requirements.txt
.\mcp\.venv\Scripts\python mcp/server.py
```

Phase 9A tools are strictly read-only. Document search returns at most three compact synthetic chunks.
Any future MCP write capability must remain behind AtlasOps validation, explicit human approval, and audit controls; approval itself must not imply downstream execution.

MCP exposes AtlasOps capabilities; skills define repeatable workflows that use them. For example, the `investigate_cost_overrun` skill orchestrates the read-only `get_work_order` and related tools without adding new capabilities.
