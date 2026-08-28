# AtlasOps Demo Checklist

AtlasOps uses entirely synthetic operational data and does not contain employer or customer data.

## 3–5 minute flow

1. Open the dashboard and note the cost-risk portfolio summary and filters.
2. Open demo work order `WO-002649`, which has a significant synthetic cost variance.
3. Explain the authoritative cost, labor, material, asset, and location evidence.
4. Show the saved-model risk probability and explain that it is decision support.
5. Select **Run AI Investigation** or use the previously validated result when avoiding a paid call.
6. Open the retrieved synthetic evidence and trace the cited document IDs.
7. Propose and approve an action, emphasizing the **SIMULATED** label and absence of external writes.
8. Open `/evals` and show the offline regression suite and live model validation baseline.

## Before presenting

- Confirm `/health` and `/ready` return expected statuses.
- Confirm the dashboard, demo work order, risk score, citations, and `/evals` load.
- Confirm no browser response contains secrets or infrastructure credentials.
- Do not run an AI investigation unless the demo intentionally includes one paid request.
