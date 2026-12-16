---
name: investigate_cost_overrun
description: Investigate why a synthetic AtlasOps work order is at risk of, or has experienced, a significant cost overrun. Use when an analyst asks for a grounded cost-overrun explanation using the read-only AtlasOps MCP tools.
---

# Investigate Cost Overrun

Collect the minimum necessary AtlasOps evidence and produce a concise, analyst-oriented explanation. Use only `get_work_order`, `get_work_order_risk`, `get_asset_history`, and `search_documents`.

## Workflow

1. Call `get_work_order(work_order_id)` first. Inspect work type, priority, status, estimated/committed/actual cost, cost variance, estimated/actual labor hours, and material-shortage evidence.
2. Call `get_work_order_risk(work_order_id)`. Treat probability and risk band as decision support, never as proof of a cause.
3. Call `get_asset_history(asset_id)` only when asset context could explain the evidence. Inspect condition, age, failures, maintenance events, and incidents.
4. Call `search_documents(query, work_order_id?, asset_id?)` once with a focused query derived from prior evidence. Filter by the work order and/or asset when practical. Use no more than three returned documents.

Examples of focused queries include `material shortage delay`, `labor overrun change-order rework`, and `equipment breakdown inspection`.

## Tool discipline

- Use deterministic evidence before unstructured evidence.
- Make no more than four MCP tool calls in the normal path.
- Do not call a tool twice unless genuinely new evidence makes another call necessary.
- Do not fetch unrelated work orders or search broadly when specific identifiers are available.
- Keep retrieved context small and use one final model generation. Do not make separate planning or summarization model calls.
- If optional asset or document evidence is unavailable, continue with available evidence and state the limitation.

## Grounding

- Use only evidence returned by the tools.
- Distinguish observed facts from inferences and correlation from causation.
- Cite retrieved document IDs for every document-derived claim.
- Never invent operational events, weather, supplier issues, crew behavior, or equipment failures.
- Do not imply that the ML score proves a cause.
- Do not describe missing evidence as evidence that an event did not occur.

## Status language

- For a completed work order with authoritative final cost evidence, state that the cost overrun occurred.
- For an active work order, state that the work order is at risk of overrun.
- For a planned or scheduled work order, state that the model indicates elevated risk.
- Never describe an overrun as realized when final actual cost is unknown.

## Response

Return only:

### Summary

A short status-aware synthesis.

### Likely Drivers

Provide at most three. For each include:

- driver name
- evidence
- confidence: `low`, `medium`, or `high`
- source IDs when applicable

### Uncertainty

State missing, conflicting, or non-causal evidence.

### Recommended Actions

Provide at most three analyst-review actions, such as reviewing labor booking, validating estimate assumptions, inspecting material-shortage details, comparing similar work orders, reviewing maintenance history, or escalating for supervisor review.

Treat every recommendation as a proposal only. Never imply that AI output created, approved, or executed an action. Require an analyst to explicitly create a proposal and a human to approve or reject it. Even an approved proposal records authorization only; any future downstream execution remains a separate governed step.

Never recommend or execute crew assignment, material purchasing, enterprise-system modification, work approval, or work-order closure.

## Example

User: `Why is WO-001756 overrunning?`

Call `get_work_order`, then `get_work_order_risk`; call `get_asset_history` only if relevant; run one targeted `search_documents` query; then produce the grounded response contract above. Do not assume or hard-code the result for `WO-001756`.
