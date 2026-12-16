import { colors } from "@/lib/tokens";

/**
 * The AtlasOps "business brain": the real data model and business context of this repo,
 * taken from db/raw, db/actions, db/rag, db/observability, dbt/models, docs/data-model.md,
 * ml/artifacts/cost_overrun_model_metadata.json and data/documents/v1.
 * Row counts marked "seed" are counted from data/synthetic/v1 (dataset v1, seed 42).
 */

export type Cluster = "data" | "rules" | "ai" | "refs";

export type BrainNode = {
  id: string;
  label: string;
  cluster: Cluster;
  kind: string;
  description: string;
  columns?: string[];
  definition?: string;
  rows?: number;
  rowsNote?: string;
  source?: string;
  usedBy?: string[];
  keywords?: string[];
  weight?: number;
  /** Set on nodes the visitor added in this browser. */
  added?: "reference" | "sheet";
  addedAt?: string;
  text?: string;
  url?: string;
  sample?: boolean;
  preview?: Record<string, unknown>[];
};

export type BrainEdge = { source: string; target: string; label: string };

export const clusters: Record<Cluster, { label: string; color: string; blurb: string }> = {
  data: { label: "Data", color: colors.cyan, blurb: "Tables and dbt models" },
  rules: { label: "Metrics & rules", color: colors.amber, blurb: "Definitions the business agrees on" },
  ai: { label: "Model & AI", color: colors.violet, blurb: "Risk model, retrieval and AI checks" },
  refs: { label: "References", color: colors.refs, blurb: "Documents and notes the AI can cite" },
};

const seed = "Seed dataset v1";

export const baseNodes: BrainNode[] = [
  // ---------- Data: raw tables ----------
  { id: "work_orders", label: "Work orders", cluster: "data", kind: "Table · raw.work_orders", weight: 3, rows: 5000, rowsNote: seed,
    description: "One row per task on a job site: base scope, rework, punch list or change-order work, which scope package it belongs to, which crew did it, and what it was estimated to cost versus what it actually cost.",
    columns: ["work_order_id (PK)", "asset_id → equipment", "crew_id → crews", "location_id → job_sites", "project_id → projects", "subcontractor_id → subcontractors", "work_type", "priority", "status", "created_at", "scheduled_start", "completed_at", "estimated_hours", "actual_hours", "estimated_cost", "committed_cost", "actual_cost", "description"],
    source: "db/raw/create_raw_tables.sql", usedBy: ["Overview triage", "Work orders list", "Work-order page"], keywords: ["work order", "work_order", "job", "jobs", "wo-", "estimate", "estimated cost", "actual cost"] },
  { id: "work_order_snapshots", label: "Snapshots", cluster: "data", kind: "Table · raw.work_order_snapshots", weight: 2, rows: 30158, rowsNote: seed,
    description: "A weekly point-in-time copy of each work order: percent complete, cost and hours to date, and whether material was short at that moment.",
    columns: ["snapshot_id (PK)", "work_order_id → work_orders", "snapshot_date", "status_at_snapshot", "percent_complete", "estimated_cost", "committed_cost_to_date", "actual_cost_to_date", "estimated_hours", "actual_hours_to_date", "material_shortage_flag"],
    source: "db/raw/create_raw_tables.sql", usedBy: ["Cost trajectory chart"], keywords: ["snapshot", "weekly", "percent complete", "to date", "trajectory", "history"] },
  { id: "snapshot_predictions", label: "Snapshot predictions", cluster: "data", kind: "Table · raw.work_order_snapshot_predictions", weight: 2, rows: 30158, rowsNote: seed,
    description: "The risk model's score for every snapshot, so you can see when a job was first flagged.",
    columns: ["snapshot_id (PK) → snapshots", "predicted_overrun_probability", "predicted_risk_band", "model_version"],
    source: "db/raw/create_raw_tables.sql", usedBy: ["Risk gauge", "Risk strip on the cost chart", "Needs attention list"], keywords: ["prediction", "score", "probability", "risk score"] },
  { id: "assets", label: "Scope packages", cluster: "data", kind: "Table · raw.equipment", weight: 2, rows: 500, rowsNote: seed,
    description: "Scope packages on each job site (sitework, concrete, structural steel, MEP, finishes) and the equipment assigned to them, with equipment condition, schedule criticality and breakdown history. Backed by the raw.equipment table.",
    columns: ["asset_id (PK)", "location_id → job_sites", "asset_type", "manufacturer", "install_date", "condition", "criticality", "failure_count"],
    source: "db/raw/create_raw_tables.sql", usedBy: ["Why it's flagged: job site / equipment history"], keywords: ["scope", "scope package", "trade", "equipment", "concrete", "steel", "mep", "sitework", "finishes", "condition", "eqp-"] },
  { id: "crews", label: "Crews", cluster: "data", kind: "Table · raw.crews", weight: 2, rows: 40, rowsNote: seed,
    description: "Construction field crews (no individual people), with region and experience level.",
    columns: ["crew_id (PK)", "crew_name", "region", "experience_level", "active"],
    source: "db/raw/create_raw_tables.sql", usedBy: ["Why it's flagged: crew experience"], keywords: ["crew", "team", "experience", "labor", "timesheet"] },
  { id: "locations", label: "Job sites", cluster: "data", kind: "Table · raw.job_sites", weight: 1, rows: 12, rowsNote: seed,
    description: "Twelve fictional job sites (commercial, residential and industrial projects), grouped into four regions.",
    columns: ["location_id (PK)", "region", "area_code", "location_type", "active"],
    source: "db/raw/create_raw_tables.sql", usedBy: ["Work-order page header"], keywords: ["job site", "site", "project", "location", "region"] },
  { id: "projects", label: "Projects", cluster: "data", kind: "Table · raw.projects", weight: 2, rows: 12, rowsNote: seed,
    description: "One construction contract per job site: client, contract type, original budget, contract value and schedule. All clients are synthetic.",
    columns: ["project_id (PK)", "project_name", "location_id → job_sites", "client_name", "contract_type", "original_budget", "contract_value", "start_date", "planned_finish_date", "project_status"],
    source: "db/raw/create_raw_tables.sql", usedBy: ["Projects page"], keywords: ["project", "contract", "budget", "client", "prj-", "budget vs actual"] },
  { id: "change_orders", label: "Change orders", cluster: "data", kind: "Table · raw.change_orders", weight: 2, rows: 2135, rowsNote: seed,
    description: "Requested scope and price changes on a work order, with status (pending, approved, rejected) and reason. Approved ones raise the project budget.",
    columns: ["change_order_id (PK)", "work_order_id → work_orders", "project_id → projects", "amount", "status", "reason", "submitted_at", "decided_at", "description"],
    source: "db/raw/create_raw_tables.sql", usedBy: ["Projects page", "Work-order page: change orders"], keywords: ["change order", "co-", "variation", "owner request", "revised budget"] },
  { id: "subcontractors", label: "Subcontractors", cluster: "data", kind: "Table · raw.subcontractors", weight: 1, rows: 16, rowsNote: seed,
    description: "Trade partners a work order can be subcontracted to, with trade and contract type (lump sum, unit price, time and materials). Names are synthetic.",
    columns: ["subcontractor_id (PK)", "subcontractor_name", "trade", "scope", "contract_type", "active"],
    source: "db/raw/create_raw_tables.sql", usedBy: ["Analytics: subcontractors"], keywords: ["subcontractor", "sub", "trade partner", "sub-", "lump sum", "time and materials"] },
  { id: "cost_records", label: "Cost records", cluster: "data", kind: "Table · raw.cost_records", weight: 2, rows: 17967, rowsNote: seed,
    description: "Individual cost lines on a work order: labor, material, subcontractor, equipment and other.",
    columns: ["cost_record_id (PK)", "work_order_id → work_orders", "subcontractor_id → subcontractors", "cost_type", "amount", "recorded_at", "description"],
    source: "db/raw/create_raw_tables.sql", usedBy: ["Where the money went"], keywords: ["cost line", "cost record", "subcontractor", "contractor", "equipment cost", "labor cost", "invoice", "spend", "amount"] },
  { id: "materials", label: "Materials", cluster: "data", kind: "Table · raw.materials", weight: 1, rows: 100, rowsNote: seed,
    description: "Catalog of construction materials: concrete and masonry, steel and rebar, electrical and plumbing, lumber and drywall.",
    columns: ["material_id (PK)", "material_name", "material_category", "unit_of_measure", "active"],
    source: "db/raw/create_raw_tables.sql", keywords: ["material", "inventory", "concrete", "rebar", "lumber", "drywall", "conduit"] },
  { id: "work_order_materials", label: "Work-order materials", cluster: "data", kind: "Table · raw.work_order_materials", weight: 1, rows: 12410, rowsNote: seed,
    description: "What each job needed versus what was on hand when it was assigned. This is where shortages come from.",
    columns: ["work_order_id (PK) → work_orders", "material_id (PK) → materials", "quantity_required", "quantity_available_at_assignment", "quantity_used", "unit_cost"],
    source: "db/raw/create_raw_tables.sql", keywords: ["material line", "quantity", "on hand", "available", "shortage"] },
  { id: "maintenance_events", label: "Inspections & equipment service", cluster: "data", kind: "Table · raw.site_inspections", weight: 1, rows: 1573, rowsNote: seed,
    description: "Site inspections, equipment services and equipment repairs for each scope package.",
    columns: ["maintenance_event_id (PK)", "asset_id → equipment", "event_type", "occurred_at", "duration_hours", "description"],
    source: "db/raw/create_raw_tables.sql", keywords: ["inspection", "repair", "service", "equipment service"] },
  { id: "incidents", label: "Site incidents & delays", cluster: "data", kind: "Table · raw.site_incidents", weight: 1, rows: 415, rowsNote: seed,
    description: "Equipment breakdowns, safety incidents, weather delays and RFI delays tied to a scope package and sometimes a work order.",
    columns: ["incident_id (PK)", "asset_id → equipment", "work_order_id → work_orders (optional)", "incident_type", "severity", "occurred_at", "resolved_at", "description"],
    source: "db/raw/create_raw_tables.sql", keywords: ["incident", "safety", "delay", "rfi", "weather", "severity"] },
  // ---------- Data: app tables ----------
  { id: "action_proposals", label: "Action proposals", cluster: "data", kind: "Table · app.action_proposals", weight: 2,
    description: "Every action someone proposed on a work order, who reviewed it, the decision and the review note. The audit trail.",
    columns: ["action_id (PK)", "work_order_id", "action_type", "title", "description", "status", "created_at", "created_by", "reviewed_at", "reviewed_by", "review_comment", "source"],
    source: "db/actions/create_action_proposals.sql", usedBy: ["Approvals", "Actions and audit trail"], keywords: ["action", "proposal", "approve", "approval", "reject", "audit", "review"] },
  { id: "action_executions", label: "Action executions", cluster: "data", kind: "Table · app.action_executions", weight: 1,
    description: "The simulated execution of an approved action. One per action, never sent to an outside system.",
    columns: ["execution_id (PK)", "action_id → action_proposals", "status", "started_at", "completed_at", "executed_by", "result_summary", "error_message"],
    source: "db/actions/create_action_executions.sql", usedBy: ["Approvals: Executed tab"], keywords: ["execute", "execution", "simulated"] },
  { id: "ai_events", label: "AI investigation log", cluster: "data", kind: "Table · app.ai_investigation_events", weight: 1,
    description: "One row per AI investigation: model, tokens, latency, documents retrieved and any upstream error.",
    columns: ["event_id (PK)", "investigation_id", "work_order_id", "created_at", "success", "model", "total_tokens", "retrieved_document_count", "rag_fallback_used", "latency_ms", "error_category"],
    source: "db/observability/create_ai_investigation_events.sql", keywords: ["observability", "tokens", "latency", "log"] },
  // ---------- Data: dbt models ----------
  { id: "int_work_order_costs", label: "int_work_order_costs", cluster: "data", kind: "dbt view · intermediate", weight: 1,
    description: "Rolls cost lines up to each work order and computes variance and the overrun flag.",
    columns: ["work_order_id", "estimated_cost", "committed_cost", "actual_cost", "cost_variance", "cost_variance_pct", "significant_cost_overrun", "labor_cost", "material_cost", "contractor_cost", "equipment_cost", "other_cost", "cost_record_total"],
    source: "dbt/models/intermediate/int_work_order_costs.sql", keywords: ["cost rollup", "variance"] },
  { id: "int_work_order_labor", label: "int_work_order_labor", cluster: "data", kind: "dbt view · intermediate", weight: 1,
    description: "Planned versus booked hours per job, with the crew's experience level.",
    columns: ["work_order_id", "crew_id", "experience_level", "estimated_hours", "actual_hours", "labor_variance_hours", "labor_variance_pct"],
    source: "dbt/models/intermediate/int_work_order_labor.sql", keywords: ["labor", "hours", "overtime"] },
  { id: "int_material_status", label: "int_work_order_material_status", cluster: "data", kind: "dbt view · intermediate", weight: 1,
    description: "Counts material lines per job and flags any line that was short at assignment.",
    columns: ["work_order_id", "material_line_count", "total_material_required", "total_material_available_at_assignment", "total_material_used", "estimated_material_value", "material_shortage_flag", "shortage_line_count"],
    source: "dbt/models/intermediate/int_work_order_material_status.sql", keywords: ["material status"] },
  { id: "int_equipment_history", label: "int_equipment_history", cluster: "data", kind: "dbt view · intermediate", weight: 1,
    description: "Each scope package's equipment age plus how many inspections, services and site incidents it has had.",
    columns: ["asset_id", "asset_type", "condition", "criticality", "failure_count", "install_date", "asset_age_years", "maintenance_event_count", "incident_count"],
    source: "dbt/models/intermediate/int_equipment_history.sql", keywords: ["equipment age", "equipment history", "site history"] },
  { id: "int_snapshot_metrics", label: "int_work_order_snapshot_metrics", cluster: "data", kind: "dbt view · intermediate", weight: 1,
    description: "Variance and burn to date for every snapshot, plus its order in the job's timeline.",
    columns: ["snapshot_id", "cost_variance_to_date", "cost_variance_pct_to_date", "hours_variance_to_date", "hours_variance_pct_to_date", "cost_burn_pct", "snapshot_sequence", "days_since_first_snapshot"],
    source: "dbt/models/intermediate/int_work_order_snapshot_metrics.sql", keywords: ["burn"] },
  { id: "int_change_orders", label: "int_work_order_change_orders", cluster: "data", kind: "dbt view · intermediate", weight: 1,
    description: "Change-order counts and amounts per work order, plus the ones raised before work started (the only change-order signal the risk model may use).",
    columns: ["work_order_id", "change_order_count", "approved_change_order_amount", "pending_change_order_amount", "pre_start_change_order_count", "pre_start_change_order_value_pct"],
    source: "dbt/models/intermediate/int_work_order_change_orders.sql", keywords: ["change order rollup", "pre-start"] },
  { id: "mart_project_budget", label: "mart_project_budget", cluster: "data", kind: "dbt mart · table", weight: 2, rows: 12, rowsNote: seed,
    description: "Budget against actual and forecast cost for each project: original budget, approved and pending change orders, revised budget, actual to date, forecast at completion and percent complete.",
    columns: ["project_id", "project_name", "original_budget", "approved_change_order_amount", "pending_change_order_amount", "revised_budget", "actual_cost_to_date", "forecast_final_cost", "percent_complete", "forecast_variance", "forecast_variance_pct"],
    source: "dbt/models/marts/mart_project_budget.sql", usedBy: ["GET /projects", "Projects page"], keywords: ["budget vs actual", "forecast", "project budget", "revised budget"] },
  { id: "mart_investigation", label: "mart_work_order_investigation", cluster: "data", kind: "dbt mart · table", weight: 3, rows: 5000, rowsNote: seed,
    description: "One wide row per work order with cost, labor, material, scope, equipment and crew context. The single source for the work-order page, the risk model and the AI investigation.",
    columns: ["work_order_id", "work_type", "priority", "status", "estimated_cost", "committed_cost", "actual_cost", "cost_variance_pct", "significant_cost_overrun", "labor_cost … other_cost", "estimated_hours", "actual_hours", "labor_variance_pct", "experience_level", "material_shortage_flag", "shortage_line_count", "asset_type", "condition", "criticality", "failure_count", "asset_age_years", "maintenance_event_count", "incident_count", "region", "crew_name"],
    source: "dbt/models/marts/mart_work_order_investigation.sql", usedBy: ["GET /work-orders", "GET /work-orders/{id}/investigation", "Work-order page", "Risk model training"], keywords: ["mart", "investigation", "context", "work-order page"] },
  { id: "mart_tracking", label: "mart_work_order_tracking", cluster: "data", kind: "dbt mart · table", weight: 2, rows: 30158, rowsNote: seed,
    description: "Snapshots joined to their risk scores, with the final outcome kept for evaluation only.",
    columns: ["snapshot_id", "work_order_id", "snapshot_date", "status", "percent_complete", "actual_cost_to_date", "committed_cost_to_date", "cost_variance_pct_to_date", "cost_burn_pct", "predicted_overrun_probability", "predicted_risk_band", "model_version", "final_overrun_outcome (evaluation only)"],
    source: "dbt/models/marts/mart_work_order_tracking.sql", usedBy: ["GET /work-orders/{id}/tracking", "Cost trajectory chart"], keywords: ["tracking", "early warning", "flagged"] },

  // ---------- Metrics & rules ----------
  { id: "rule_cost_variance", label: "Cost variance %", cluster: "rules", kind: "Metric", weight: 2,
    definition: "(actual_cost − estimated_cost) ÷ estimated_cost. Estimated cost must be above zero so this is always defined.",
    description: "How far a job's spend is from its estimate. Positive means over budget.",
    source: "docs/data-model.md §3–4", usedBy: ["Over by %", "Work orders list"], keywords: ["variance", "over budget", "over by", "how much over", "percent over", "cost variance"] },
  { id: "rule_overrun", label: "Significant overrun", cluster: "rules", kind: "Business rule", weight: 3,
    definition: "A work order is significantly over budget when actual_cost > estimated_cost × 1.25.",
    description: "The line the business draws for 'this job blew up'. It's the target the risk model learns to predict.",
    source: "docs/data-model.md §3", usedBy: ["Flagged overruns filter", "Model target", "Analytics"], keywords: ["overrun", "significant", "blew up", "1.25", "25%", "flagged", "what counts", "definition of overrun"] },
  { id: "rule_labor", label: "Labor variance", cluster: "rules", kind: "Metric", weight: 1,
    definition: "(actual_hours − estimated_hours) ÷ estimated_hours. Reported as unavailable when the estimate is zero hours.",
    description: "How many more (or fewer) crew hours a job used than planned.",
    source: "docs/data-model.md §4", usedBy: ["Why it's flagged: crew hours"], keywords: ["labor variance", "hours over", "overtime", "booked hours"] },
  { id: "rule_shortage", label: "Material shortage", cluster: "rules", kind: "Business rule", weight: 2,
    definition: "A job is short when any material line had less available at assignment than required (quantity_available_at_assignment < quantity_required).",
    description: "Short material stalls crews. Jobs with a shortage are flagged for overrun about 1.7× as often.",
    source: "dbt/models/intermediate/int_work_order_material_status.sql", usedBy: ["Why it's flagged: materials", "Material shortage filter"], keywords: ["shortage", "short", "material shortage", "out of stock", "stockout"] },
  { id: "rule_risk_bands", label: "Risk bands", cluster: "rules", kind: "Threshold", weight: 2,
    definition: "Low below 0.35, medium from 0.35 to below 0.65, high at 0.65 and above, applied to the model's overrun probability.",
    description: "Turns a probability into the low, medium and high labels operators see.",
    source: "ml/score_work_order_snapshots.py", usedBy: ["Risk gauge", "Risk strip", "Needs attention list"], keywords: ["risk band", "threshold", "high risk", "medium risk", "low risk", "0.65", "0.35"] },
  { id: "rule_burn", label: "Cost burn %", cluster: "rules", kind: "Metric", weight: 1,
    definition: "actual_cost_to_date ÷ estimated_cost. Compares spend so far with the full estimate; it is not earned value.",
    description: "How much of the budget a job has used at each snapshot.",
    source: "docs/data-model.md §4", keywords: ["burn", "budget used", "spent so far"] },
  { id: "rule_approval", label: "Approval policy", cluster: "rules", kind: "Governance", weight: 3,
    definition: "Proposed → approved or rejected by a reviewer (with an optional note) → simulated execution. Only superintendent escalations can be executed, once, and never in an outside system.",
    description: "No action happens without a human decision, and every step is recorded.",
    source: "apps/api/app/services, db/actions", usedBy: ["Approvals", "Actions and audit trail"], keywords: ["approval", "approve", "policy", "governance", "human", "sign off", "escalat", "supervisor", "superintendent", "who can"] },

  // ---------- Model & AI ----------
  { id: "ml_model", label: "Cost-overrun model", cluster: "ai", kind: "ML model · LogisticRegression v1", weight: 3,
    description: "Predicts the chance a job ends significantly over budget. Trained on 4,000 jobs and tested on 1,000 (ROC-AUC 0.761 on the test split; 27% of jobs overran). Phase 2 added subcontractor contract type and change orders raised before work started; that signal is partly planted by the synthetic generator.",
    columns: ["work_type", "priority", "asset_type", "condition", "criticality", "experience_level", "failure_count", "asset_age_years", "maintenance_event_count", "incident_count", "estimated_hours", "estimated_cost", "material_shortage_flag", "shortage_line_count", "material_line_count"],
    definition: "Target: significant_cost_overrun. Inputs are only what is known when the job is scored. Final cost and future events are never used.",
    source: "ml/artifacts/cost_overrun_model_metadata.json", usedBy: ["GET /work-orders/{id}/risk", "Risk gauge", "Analytics: model quality"], keywords: ["model", "ml", "machine learning", "risk score", "probability", "predict", "logistic", "features", "where does the risk"] },
  { id: "ml_scoring", label: "Snapshot scoring job", cluster: "ai", kind: "Batch job", weight: 1,
    description: "Scores every historical snapshot with the model so the cost chart can show when a job was first flagged.",
    source: "ml/score_work_order_snapshots.py", keywords: ["scoring", "batch", "backfill"] },
  { id: "ai_investigation", label: "AI investigation", cluster: "ai", kind: "Grounded AI feature", weight: 3,
    description: "Writes a short explanation of why a job is over budget, citing the record and retrieved documents for every claim. Off in this public demo.",
    definition: "Input: one row from mart_work_order_investigation, the risk score, and up to a few retrieved document chunks. Output: summary, likely drivers with confidence and source ids, uncertainty, and suggested actions that still need approval.",
    source: "apps/api/app/ai.py", usedBy: ["AI investigation panel", "Ask the brain (full version)"], keywords: ["ai", "llm", "explain", "why", "investigation", "grounded", "gpt"] },
  { id: "rag_chunks", label: "Document chunks", cluster: "ai", kind: "Table · rag.document_chunks (pgvector)", weight: 2, rows: 120, rowsNote: "Documents in data/documents/v1",
    description: "Every reference document, embedded for semantic search and tagged with its work order or scope package.",
    columns: ["chunk_id (PK)", "document_id", "document_type", "work_order_id", "asset_id", "content", "content_hash", "embedding vector(1536)", "metadata"],
    source: "db/rag/create_document_chunks.sql", keywords: ["rag", "retrieval", "embedding", "vector", "search", "chunk"] },
  { id: "evals", label: "AI eval suite", cluster: "ai", kind: "Quality gate", weight: 1,
    description: "12 offline cases plus a live check that every answer is well-formed, grounded, cites real sources and never bypasses approval.",
    source: "evals/run_evals.py", usedBy: ["AI quality page"], keywords: ["eval", "test", "quality", "grounding", "citation"] },
  { id: "mcp_server", label: "MCP tools", cluster: "ai", kind: "Read-only agent tools", weight: 1,
    description: "Lets outside AI agents read a work order, its risk, equipment history and documents. Read-only; any future write must go through approval.",
    source: "mcp/server.py", keywords: ["mcp", "agent", "tool"] },

  // ---------- References ----------
  { id: "ref_sop", label: "Investigation guidance", cluster: "refs", kind: "12 SOP notes · DOC-0109 to DOC-0120", weight: 2, rows: 12, rowsNote: "documents",
    description: "House rules for investigators, e.g. 'Treat an ML probability as decision support and never as proof of a cause' and 'Recommendations are review suggestions and require project manager approval.'",
    source: "data/documents/v1/documents.jsonl", keywords: ["sop", "guidance", "procedure", "rules for investigators", "proof", "uncertainty"] },
  { id: "ref_wo_notes", label: "Work-order closeout notes", cluster: "refs", kind: "36 notes", weight: 1, rows: 36, rowsNote: "documents",
    description: "Short synthetic closeout notes written against specific work orders.",
    source: "data/documents/v1/documents.jsonl", keywords: ["closeout", "note"] },
  { id: "ref_maint_notes", label: "Equipment condition notes", cluster: "refs", kind: "36 notes", weight: 1, rows: 36, rowsNote: "documents",
    description: "Synthetic notes on the condition of the equipment assigned to a scope package.",
    source: "data/documents/v1/documents.jsonl", keywords: ["condition note"] },
  { id: "ref_incident_notes", label: "Site incident reviews", cluster: "refs", kind: "36 notes", weight: 1, rows: 36, rowsNote: "documents",
    description: "Synthetic site incident reviews linked to a work order.",
    source: "data/documents/v1/documents.jsonl", keywords: ["incident review"] },
  { id: "ref_data_model", label: "Data model spec", cluster: "refs", kind: "docs/data-model.md", weight: 2,
    description: "The written definition of every entity, relationship, business rule and derived value in AtlasOps.",
    source: "docs/data-model.md", keywords: ["data model", "schema", "spec", "entity"] },
  { id: "ref_snapshot_contract", label: "Prediction snapshot contract", cluster: "refs", kind: "docs/prediction-snapshot-contract.md", weight: 1,
    description: "Rules for what the model is allowed to see at each snapshot, so historical scores never leak the future.",
    source: "docs/prediction-snapshot-contract.md", keywords: ["leakage", "contract", "point in time"] },
];

const e = (source: string, target: string, label: string): BrainEdge => ({ source, target, label });
export const baseEdges: BrainEdge[] = [
  // foreign keys
  e("assets", "locations", "location_id"), e("work_orders", "assets", "asset_id"), e("work_orders", "crews", "crew_id"), e("work_orders", "locations", "location_id"),
  e("work_order_snapshots", "work_orders", "work_order_id"), e("snapshot_predictions", "work_order_snapshots", "snapshot_id"),
  e("cost_records", "work_orders", "work_order_id"), e("work_order_materials", "work_orders", "work_order_id"), e("work_order_materials", "materials", "material_id"),
  e("maintenance_events", "assets", "asset_id"), e("incidents", "assets", "asset_id"), e("incidents", "work_orders", "work_order_id"),
  e("work_orders", "projects", "project_id"), e("work_orders", "subcontractors", "subcontractor_id"), e("projects", "locations", "location_id"), e("change_orders", "work_orders", "work_order_id"), e("change_orders", "projects", "project_id"), e("cost_records", "subcontractors", "subcontractor_id"),
  e("action_proposals", "work_orders", "work_order_id"), e("action_executions", "action_proposals", "action_id"), e("ai_events", "work_orders", "work_order_id"),
  // dbt lineage
  e("int_work_order_costs", "work_orders", "built from"), e("int_work_order_costs", "cost_records", "built from"),
  e("int_work_order_labor", "work_orders", "built from"), e("int_work_order_labor", "crews", "built from"),
  e("int_material_status", "work_order_materials", "built from"), e("int_material_status", "materials", "built from"),
  e("int_equipment_history", "assets", "built from"), e("int_equipment_history", "maintenance_events", "built from"), e("int_equipment_history", "incidents", "built from"),
  e("int_change_orders", "change_orders", "built from"), e("mart_project_budget", "projects", "built from"), e("mart_project_budget", "int_change_orders", "joins"), e("mart_project_budget", "mart_investigation", "rolls up"),
  e("int_snapshot_metrics", "work_order_snapshots", "built from"),
  e("mart_investigation", "work_orders", "built from"), e("mart_investigation", "int_work_order_costs", "joins"), e("mart_investigation", "int_work_order_labor", "joins"),
  e("mart_investigation", "int_equipment_history", "joins"), e("mart_investigation", "int_change_orders", "joins"), e("mart_investigation", "subcontractors", "joins"), e("mart_investigation", "projects", "joins"), e("mart_investigation", "int_material_status", "joins"), e("mart_investigation", "locations", "joins"), e("mart_investigation", "crews", "joins"),
  e("mart_tracking", "int_snapshot_metrics", "built from"), e("mart_tracking", "snapshot_predictions", "joins"), e("mart_tracking", "work_orders", "joins"),
  // rules
  e("rule_cost_variance", "int_work_order_costs", "computed in"), e("rule_overrun", "int_work_order_costs", "computed in"), e("rule_overrun", "rule_cost_variance", "builds on"),
  e("rule_labor", "int_work_order_labor", "computed in"), e("rule_shortage", "int_material_status", "computed in"), e("rule_burn", "int_snapshot_metrics", "computed in"),
  e("rule_risk_bands", "snapshot_predictions", "labels"), e("rule_approval", "action_proposals", "governs"), e("rule_approval", "action_executions", "governs"),
  // model & ai
  e("ml_model", "mart_investigation", "trained on"), e("ml_model", "rule_overrun", "predicts"), e("ml_scoring", "ml_model", "runs"), e("ml_scoring", "snapshot_predictions", "writes"),
  e("ml_scoring", "rule_risk_bands", "applies"), e("ai_investigation", "mart_investigation", "reads"), e("ai_investigation", "ml_model", "reads score"),
  e("ai_investigation", "rag_chunks", "retrieves"), e("ai_investigation", "ai_events", "logs to"), e("ai_investigation", "rule_approval", "suggests actions under"),
  e("evals", "ai_investigation", "tests"), e("mcp_server", "mart_investigation", "reads"), e("mcp_server", "rag_chunks", "searches"),
  // references
  e("rag_chunks", "ref_sop", "indexes"), e("rag_chunks", "ref_wo_notes", "indexes"), e("rag_chunks", "ref_maint_notes", "indexes"), e("rag_chunks", "ref_incident_notes", "indexes"),
  e("ref_wo_notes", "work_orders", "about"), e("ref_maint_notes", "assets", "about"), e("ref_incident_notes", "incidents", "about"),
  e("ref_data_model", "rule_overrun", "defines"), e("ref_data_model", "rule_cost_variance", "defines"), e("ref_data_model", "work_orders", "defines"),
  e("ref_snapshot_contract", "ml_scoring", "constrains"), e("ref_sop", "ai_investigation", "guides"),
];
