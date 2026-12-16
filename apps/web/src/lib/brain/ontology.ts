import { colors } from "@/lib/tokens";

// The AtlasOps ontology: business nouns, relationships, allowed actions and derived properties,
// mapped onto the real tables and dbt models. Every entry below is read from this repo's
// schema (db/, dbt/, apps/api) and docs, not invented. Data itself is synthetic.

export type Layer = "ops" | "intel" | "gov";
export const layers: Record<Layer, { label: string; color: string; blurb: string }> = {
  ops: { label: "Operations", color: colors.cyan, blurb: "The real-world things work happens to" },
  intel: { label: "Intelligence", color: colors.violet, blurb: "Scores and documents that explain the work" },
  gov: { label: "Governance", color: colors.amber, blurb: "Decisions and their audit trail" },
};

export type Prop = { name: string; type: string; role?: "primary key" | "title" | "foreign key"; note?: string; derived?: string };
export type Stage = { stage: "Raw" | "Staging" | "Intermediate" | "Mart" | "App" | "Documents"; items: string[] };

export type ObjectType = {
  id: string; name: string; layer: Layer; description: string;
  primaryKey: string; title: string; props: Prop[]; backing: Stage[];
  rows?: number; rowsNote?: string; usedBy: string[]; source: string;
};

const seed = "Seed dataset v1";

export const objectTypes: ObjectType[] = [
  { id: "work_order", name: "Work Order", layer: "ops", primaryKey: "work_order_id", title: "work_order_id",
    description: "One task on a job site: base scope, rework, punch list or change-order work, which scope package it belongs to, which crew does it, and what it was estimated to cost versus what it has cost.",
    props: [
      { name: "work_order_id", type: "string", role: "primary key" }, { name: "work_type", type: "string" },
      { name: "priority", type: "enum", note: "low · normal · high · urgent" }, { name: "status", type: "string" },
      { name: "asset_id", type: "string", role: "foreign key", note: "→ Scope Package" }, { name: "crew_id", type: "string", role: "foreign key", note: "→ Crew, optional" }, { name: "location_id", type: "string", role: "foreign key", note: "→ Job Site" }, { name: "project_id", type: "string", role: "foreign key", note: "→ Project" }, { name: "subcontractor_id", type: "string", role: "foreign key", note: "→ Subcontractor, optional" },
      { name: "estimated_cost", type: "decimal" }, { name: "committed_cost", type: "decimal" }, { name: "actual_cost", type: "decimal" },
      { name: "estimated_hours", type: "decimal" }, { name: "actual_hours", type: "decimal" },
      { name: "created_at · scheduled_start · completed_at", type: "timestamp" }, { name: "description", type: "string" },
      { name: "cost_variance", type: "decimal", derived: "fn_cost_variance" }, { name: "cost_variance_pct", type: "decimal", derived: "fn_cost_variance_pct" },
      { name: "significant_cost_overrun", type: "boolean", derived: "fn_overrun" }, { name: "labor_variance_pct", type: "decimal", derived: "fn_labor" },
      { name: "material_shortage_flag", type: "boolean", derived: "fn_shortage" },
    ],
    backing: [{ stage: "Raw", items: ["raw.work_orders"] }, { stage: "Staging", items: ["stg_work_orders"] }, { stage: "Intermediate", items: ["int_work_order_costs", "int_work_order_labor", "int_work_order_material_status"] }, { stage: "Mart", items: ["mart_work_order_investigation"] }],
    rows: 5000, rowsNote: seed, usedBy: ["Overview triage", "Work orders list", "Work-order page"], source: "db/raw/create_raw_tables.sql" },

  { id: "crew", name: "Crew", layer: "ops", primaryKey: "crew_id", title: "crew_name",
    description: "A construction field crew that takes on work orders. Experience level is one of the signals the risk model uses.",
    props: [{ name: "crew_id", type: "string", role: "primary key" }, { name: "crew_name", type: "string", role: "title" }, { name: "region", type: "string" }, { name: "experience_level", type: "enum", note: "developing · experienced · expert" }, { name: "active", type: "boolean" }],
    backing: [{ stage: "Raw", items: ["raw.crews"] }, { stage: "Staging", items: ["stg_crews"] }, { stage: "Intermediate", items: ["int_work_order_labor"] }],
    rows: 40, rowsNote: seed, usedBy: ["Work-order page", "Analytics: crew experience"], source: "db/raw/create_raw_tables.sql" },

  { id: "asset", name: "Scope Package", layer: "ops", primaryKey: "asset_id", title: "asset_id",
    description: "A scope of work on a job site (sitework, concrete, structural steel, MEP or finishes) and the equipment assigned to it. Equipment condition, breakdowns, inspections and site incidents travel with it. Stored in raw.equipment (the id column keeps its original name, asset_id).",
    props: [{ name: "asset_id", type: "string", role: "primary key" }, { name: "asset_type", type: "string" }, { name: "manufacturer", type: "string" }, { name: "install_date", type: "date" }, { name: "condition", type: "enum", note: "good · fair · poor" }, { name: "criticality", type: "string" }, { name: "failure_count", type: "integer" }, { name: "location_id", type: "string", role: "foreign key", note: "→ Job Site" },
      { name: "asset_age_years", type: "integer", derived: "fn_asset_history" }, { name: "maintenance_event_count", type: "integer", derived: "fn_asset_history" }, { name: "incident_count", type: "integer", derived: "fn_asset_history" }],
    backing: [{ stage: "Raw", items: ["raw.equipment", "raw.site_inspections", "raw.site_incidents"] }, { stage: "Staging", items: ["stg_equipment", "stg_site_inspections", "stg_site_incidents"] }, { stage: "Intermediate", items: ["int_equipment_history"] }],
    rows: 500, rowsNote: seed, usedBy: ["Work-order page: job site / equipment history"], source: "db/raw/create_raw_tables.sql" },

  { id: "location", name: "Job Site", layer: "ops", primaryKey: "location_id", title: "area_code",
    description: "A fictional construction job site (commercial, residential or industrial). area_code holds the site name. Used to slice work orders and scope packages by region.",
    props: [{ name: "location_id", type: "string", role: "primary key" }, { name: "region", type: "string" }, { name: "area_code", type: "string", role: "title" }, { name: "location_type", type: "string" }, { name: "active", type: "boolean" }],
    backing: [{ stage: "Raw", items: ["raw.job_sites"] }, { stage: "Staging", items: ["stg_job_sites"] }, { stage: "Mart", items: ["mart_work_order_investigation", "mart_project_budget"] }],
    rows: 12, rowsNote: seed, usedBy: ["Region filter", "Work-order page header"], source: "db/raw/create_raw_tables.sql" },

  { id: "project", name: "Project", layer: "ops", primaryKey: "project_id", title: "project_name",
    description: "A construction contract on one job site, with a client, contract type, original budget and schedule. Approved change orders turn the original budget into the revised budget that actual and forecast cost are measured against.",
    props: [{ name: "project_id", type: "string", role: "primary key" }, { name: "project_name", type: "string", role: "title" }, { name: "location_id", type: "string", role: "foreign key", note: "→ Job Site" }, { name: "client_name", type: "string", note: "synthetic" }, { name: "contract_type", type: "enum", note: "gmp · lump_sum · cost_plus_fee" }, { name: "original_budget", type: "decimal" }, { name: "contract_value", type: "decimal" }, { name: "start_date · planned_finish_date", type: "date" }, { name: "project_status", type: "enum", note: "active · closeout" },
      { name: "revised_budget", type: "decimal", derived: "fn_revised_budget" }, { name: "forecast_final_cost", type: "decimal", derived: "fn_forecast" }, { name: "percent_complete", type: "decimal", derived: "fn_forecast" }],
    backing: [{ stage: "Raw", items: ["raw.projects"] }, { stage: "Staging", items: ["stg_projects"] }, { stage: "Mart", items: ["mart_project_budget"] }],
    rows: 12, rowsNote: seed, usedBy: ["Projects page", "Work-order page header"], source: "db/raw/create_raw_tables.sql" },

  { id: "change_order", name: "Change Order", layer: "ops", primaryKey: "change_order_id", title: "change_order_id",
    description: "A requested change to a work order's scope and price: owner request, design change, unforeseen conditions and so on. Approved change orders add to the project budget; pending ones are exposure.",
    props: [{ name: "change_order_id", type: "string", role: "primary key" }, { name: "work_order_id", type: "string", role: "foreign key", note: "→ Work Order" }, { name: "project_id", type: "string", role: "foreign key", note: "→ Project" }, { name: "amount", type: "decimal" }, { name: "status", type: "enum", note: "pending · approved · rejected" }, { name: "reason", type: "string" }, { name: "submitted_at · decided_at", type: "timestamp" }, { name: "description", type: "string" }],
    backing: [{ stage: "Raw", items: ["raw.change_orders"] }, { stage: "Staging", items: ["stg_change_orders"] }, { stage: "Intermediate", items: ["int_work_order_change_orders"] }, { stage: "Mart", items: ["mart_project_budget", "mart_work_order_investigation"] }],
    rows: 2135, rowsNote: seed, usedBy: ["Projects page", "Work-order page: change orders"], source: "db/raw/create_raw_tables.sql" },

  { id: "subcontractor", name: "Subcontractor", layer: "ops", primaryKey: "subcontractor_id", title: "subcontractor_name",
    description: "A trade partner (steel erection, electrical, concrete and so on) that a work order is subcontracted to. Its contract type is one of the risk model's signals. Subcontractor cost lines also carry the id.",
    props: [{ name: "subcontractor_id", type: "string", role: "primary key" }, { name: "subcontractor_name", type: "string", role: "title", note: "synthetic" }, { name: "trade", type: "string" }, { name: "scope", type: "string" }, { name: "contract_type", type: "enum", note: "lump_sum · unit_price · time_and_materials" }, { name: "active", type: "boolean" }],
    backing: [{ stage: "Raw", items: ["raw.subcontractors"] }, { stage: "Staging", items: ["stg_subcontractors"] }, { stage: "Mart", items: ["mart_work_order_investigation"] }],
    rows: 16, rowsNote: seed, usedBy: ["Analytics: subcontractors", "Why it's flagged: subcontractor"], source: "db/raw/create_raw_tables.sql" },

  { id: "material", name: "Material", layer: "ops", primaryKey: "material_id", title: "material_name",
    description: "A part or supply a job needs. Whether enough was on hand at assignment drives the shortage flag.",
    props: [{ name: "material_id", type: "string", role: "primary key" }, { name: "material_name", type: "string", role: "title" }, { name: "material_category", type: "string" }, { name: "unit_of_measure", type: "string" }, { name: "active", type: "boolean" }],
    backing: [{ stage: "Raw", items: ["raw.materials", "raw.work_order_materials"] }, { stage: "Staging", items: ["stg_materials", "stg_work_order_materials"] }, { stage: "Intermediate", items: ["int_work_order_material_status"] }],
    rows: 100, rowsNote: seed, usedBy: ["Material shortage filter", "Why it's flagged: materials"], source: "db/raw/create_raw_tables.sql" },

  { id: "cost_record", name: "Cost Record", layer: "ops", primaryKey: "cost_record_id", title: "cost_record_id",
    description: "One booked cost line on a work order: labor, material, contractor, equipment or other.",
    props: [{ name: "cost_record_id", type: "string", role: "primary key" }, { name: "work_order_id", type: "string", role: "foreign key", note: "→ Work Order" }, { name: "cost_type", type: "enum", note: "labor · material · contractor · equipment · other" }, { name: "amount", type: "decimal" }, { name: "recorded_at", type: "timestamp" }, { name: "description", type: "string" }],
    backing: [{ stage: "Raw", items: ["raw.cost_records"] }, { stage: "Staging", items: ["stg_cost_records"] }, { stage: "Intermediate", items: ["int_work_order_costs"] }],
    rows: 17967, rowsNote: seed, usedBy: ["Where the money went"], source: "db/raw/create_raw_tables.sql" },

  { id: "risk", name: "Risk Assessment", layer: "intel", primaryKey: "snapshot_id", title: "snapshot_id",
    description: "The model's view of one work order at one point in time: how likely it is to overrun by more than 25%, and the band that turns it into low, medium or high.",
    props: [{ name: "snapshot_id", type: "string", role: "primary key" }, { name: "work_order_id", type: "string", role: "foreign key", note: "→ Work Order" }, { name: "snapshot_date", type: "timestamp" }, { name: "percent_complete", type: "decimal" }, { name: "actual_cost_to_date", type: "decimal" },
      { name: "predicted_overrun_probability", type: "decimal", derived: "fn_probability" }, { name: "predicted_risk_band", type: "enum", note: "low · medium · high", derived: "fn_band" }, { name: "model_version", type: "string" }, { name: "cost_burn_pct", type: "decimal", derived: "fn_burn" }],
    backing: [{ stage: "Raw", items: ["raw.work_order_snapshots", "raw.work_order_snapshot_predictions"] }, { stage: "Staging", items: ["stg_work_order_snapshots", "stg_work_order_snapshot_predictions"] }, { stage: "Intermediate", items: ["int_work_order_snapshot_metrics"] }, { stage: "Mart", items: ["mart_work_order_tracking"] }],
    rows: 30158, rowsNote: seed, usedBy: ["Risk gauge", "Cost trajectory chart", "Needs attention list"], source: "db/raw/create_raw_tables.sql" },

  { id: "document", name: "Document", layer: "intel", primaryKey: "document_id", title: "title",
    description: "A work-order closeout note, an equipment condition note, a site incident review, or SOP-style guidance. Chunks are embedded so the AI investigation can retrieve and cite them.",
    props: [{ name: "document_id", type: "string", role: "primary key" }, { name: "document_type", type: "enum", note: "work_order_note · maintenance_note · incident_note · sop_guidance" }, { name: "title", type: "string", role: "title" }, { name: "work_order_id", type: "string", role: "foreign key", note: "→ Work Order, optional" }, { name: "asset_id", type: "string", role: "foreign key", note: "→ Asset, optional" }, { name: "content", type: "text" }],
    backing: [{ stage: "Documents", items: ["data/documents/v1/documents.jsonl"] }, { stage: "App", items: ["rag.document_chunks (pgvector)"] }],
    rows: 120, rowsNote: `${seed} · 12 are SOP guidance`, usedBy: ["AI investigation sources", "Citations"], source: "db/rag/create_document_chunks.sql" },

  { id: "action", name: "Action Proposal", layer: "gov", primaryKey: "action_id", title: "title",
    description: "A suggested next step on a work order. It sits pending until a person approves or rejects it, and keeps who decided, when, and why.",
    props: [{ name: "action_id", type: "string", role: "primary key" }, { name: "work_order_id", type: "string", role: "foreign key", note: "→ Work Order" }, { name: "action_type", type: "enum", note: "supervisor_review · review_labor_booking · review_material_shortage · validate_estimate" }, { name: "title", type: "string", role: "title" }, { name: "description", type: "string" }, { name: "status", type: "enum", note: "pending · approved · rejected" }, { name: "source", type: "enum", note: "ai_recommendation · analyst" }, { name: "created_by · created_at", type: "audit" }, { name: "reviewed_by · reviewed_at · review_comment", type: "audit" }],
    backing: [{ stage: "App", items: ["app.action_proposals"] }],
    rowsNote: "Created in the app; none in the seed data", usedBy: ["Approvals", "Work-order page: actions"], source: "db/actions/create_action_proposals.sql" },

  { id: "execution", name: "Action Execution", layer: "gov", primaryKey: "execution_id", title: "execution_id",
    description: "The record that an approved action was carried out. In this demo every execution is simulated; nothing touches an outside system.",
    props: [{ name: "execution_id", type: "string", role: "primary key" }, { name: "action_id", type: "string", role: "foreign key", note: "→ Action Proposal, unique" }, { name: "status", type: "enum", note: "pending · succeeded · failed" }, { name: "started_at · completed_at", type: "timestamp" }, { name: "executed_by", type: "string" }, { name: "result_summary", type: "string" }, { name: "error_message", type: "string" }],
    backing: [{ stage: "App", items: ["app.action_executions"] }],
    rowsNote: "Created in the app; none in the seed data", usedBy: ["Run simulated execution", "Work-order page: audit trail"], source: "db/actions/create_action_executions.sql" },
];

export type LinkType = {
  id: string; name: string; from: string; to: string; cardinality: string;
  backing: string; kind: "foreign key" | "join table" | "soft"; note?: string; linkProps?: string[];
  /** Left out of the diagram to keep it readable; still listed with the other link types. */
  diagramHidden?: boolean;
};

export const linkTypes: LinkType[] = [
  { id: "l_crew_wo", name: "is assigned to", from: "crew", to: "work_order", cardinality: "1 : N", kind: "foreign key", backing: "raw.work_orders.crew_id → raw.crews.crew_id", note: "A work order may have no crew yet (crew_id is optional)." },
  { id: "l_wo_asset", name: "is performed on", from: "work_order", to: "asset", cardinality: "N : 1", kind: "foreign key", backing: "raw.work_orders.asset_id → raw.equipment.asset_id" },
  { id: "l_wo_loc", name: "is located at", from: "work_order", to: "location", cardinality: "N : 1", kind: "foreign key", backing: "raw.work_orders.location_id → raw.job_sites.location_id", note: "The diagram shows this path through Project.", diagramHidden: true },
  { id: "l_asset_loc", name: "belongs to", from: "asset", to: "location", cardinality: "N : 1", kind: "foreign key", backing: "raw.equipment.location_id → raw.job_sites.location_id" },
  { id: "l_wo_project", name: "belongs to", from: "work_order", to: "project", cardinality: "N : 1", kind: "foreign key", backing: "raw.work_orders.project_id → raw.projects.project_id" },
  { id: "l_project_loc", name: "is at", from: "project", to: "location", cardinality: "1 : 1", kind: "foreign key", backing: "raw.projects.location_id → raw.job_sites.location_id", note: "One project per job site in this synthetic dataset." },
  { id: "l_co_wo", name: "changes", from: "change_order", to: "work_order", cardinality: "N : 1", kind: "foreign key", backing: "raw.change_orders.work_order_id → raw.work_orders.work_order_id" },
  { id: "l_co_project", name: "revises", from: "change_order", to: "project", cardinality: "N : 1", kind: "foreign key", backing: "raw.change_orders.project_id → raw.projects.project_id", note: "Only approved change orders count toward the revised budget." },
  { id: "l_wo_sub", name: "is subcontracted to", from: "work_order", to: "subcontractor", cardinality: "N : 1", kind: "foreign key", backing: "raw.work_orders.subcontractor_id → raw.subcontractors.subcontractor_id", note: "Optional. Subcontractor cost lines also carry raw.cost_records.subcontractor_id." },
  { id: "l_wo_mat", name: "consumes", from: "work_order", to: "material", cardinality: "N : N", kind: "join table", backing: "raw.work_order_materials (PK work_order_id + material_id)", linkProps: ["quantity_required", "quantity_available_at_assignment", "quantity_used", "unit_cost"], note: "The link carries its own properties. A line is short when available < required." },
  { id: "l_wo_cost", name: "incurs", from: "work_order", to: "cost_record", cardinality: "1 : N", kind: "foreign key", backing: "raw.cost_records.work_order_id → raw.work_orders.work_order_id" },
  { id: "l_wo_risk", name: "has", from: "work_order", to: "risk", cardinality: "1 : N", kind: "foreign key", backing: "raw.work_order_snapshots.work_order_id → raw.work_orders.work_order_id", note: "One assessment per snapshot; the latest is the current risk." },
  { id: "l_action_wo", name: "targets", from: "action", to: "work_order", cardinality: "N : 1", kind: "foreign key", backing: "app.action_proposals.work_order_id", note: "No database constraint. The API checks the work order exists before it saves a proposal." },
  { id: "l_exec_action", name: "records the run of", from: "execution", to: "action", cardinality: "1 : 1", kind: "foreign key", backing: "app.action_executions.action_id → app.action_proposals.action_id (unique)", note: "The unique key is what stops an action from running twice." },
  { id: "l_doc_wo", name: "is about", from: "document", to: "work_order", cardinality: "N : 1", kind: "foreign key", backing: "rag.document_chunks.work_order_id", note: "Optional. SOP guidance has no work order." },
  { id: "l_doc_asset", name: "is about", from: "document", to: "asset", cardinality: "N : 1", kind: "foreign key", backing: "rag.document_chunks.asset_id", note: "Optional." },
  { id: "l_sop_action", name: "guides", from: "document", to: "action", cardinality: "N : N", kind: "soft", backing: "No key. SOP guidance is retrieved by similarity into the AI investigation, whose recommendations become proposals (source = ai_recommendation).", note: "A semantic link rather than a stored one." },
];

export type Param = { name: string; type: string; required: boolean; rule?: string };
export type ActionType = {
  id: string; name: string; summary: string; endpoint: string; params: Param[];
  criteria: string[]; edits: { object: string; change: string }[]; audit: string[]; ui: string;
};

export const actionTypes: ActionType[] = [
  { id: "a_propose", name: "Propose action", summary: "Suggest a next step on a work order. Nothing happens yet; it waits for a person.", endpoint: "POST /api/v1/work-orders/{work_order_id}/actions",
    params: [
      { name: "work_order_id", type: "Work Order", required: true, rule: "must exist" },
      { name: "action_type", type: "enum", required: true, rule: "supervisor_review · review_labor_booking · review_material_shortage · validate_estimate" },
      { name: "title", type: "string", required: true, rule: "1–160 characters" },
      { name: "description", type: "string", required: true, rule: "1–2,000 characters" },
      { name: "source", type: "enum", required: false, rule: "ai_recommendation (default) · analyst" },
    ],
    criteria: ["The work order must exist, otherwise nothing is saved.", "Guidance, not a gate: the work-order page pre-selects a type from the data. High risk and urgent, or high risk alone, suggests supervisor_review; a material shortage suggests review_material_shortage; labor over plan by more than 10% suggests review_labor_booking; otherwise validate_estimate."],
    edits: [{ object: "action", change: "Creates an Action Proposal with status = pending" }],
    audit: ["created_by and created_at are stored", "source records whether the AI or an analyst proposed it"], ui: "Work-order page → Propose action" },
  { id: "a_approve", name: "Approve", summary: "A reviewer says yes, with an optional note.", endpoint: "POST /api/v1/actions/{action_id}/approve",
    params: [{ name: "action_id", type: "Action Proposal", required: true, rule: "must exist" }, { name: "review_comment", type: "string", required: false, rule: "up to 500 characters" }],
    criteria: ["The proposal must still be pending. A decided proposal is refused (HTTP 409), so a decision can't be changed.", "Approval is what allows execution later. Human approval comes before every simulated high-impact action."],
    edits: [{ object: "action", change: "status → approved; sets reviewed_by, reviewed_at, review_comment" }],
    audit: ["Reviewer, time and comment are written to the proposal", "The decision is permanent"], ui: "Approvals → Approve" },
  { id: "a_reject", name: "Reject", summary: "A reviewer says no, with an optional note.", endpoint: "POST /api/v1/actions/{action_id}/reject",
    params: [{ name: "action_id", type: "Action Proposal", required: true, rule: "must exist" }, { name: "review_comment", type: "string", required: false, rule: "up to 500 characters" }],
    criteria: ["The proposal must still be pending, same as approve."],
    edits: [{ object: "action", change: "status → rejected; sets reviewed_by, reviewed_at, review_comment" }],
    audit: ["Reviewer, time and comment are written to the proposal", "A rejected proposal can never be executed"], ui: "Approvals → Reject" },
  { id: "a_execute", name: "Run superintendent review (simulated)", summary: "Carry out an approved escalation. The result is recorded, but no outside system is touched.", endpoint: "POST /api/v1/actions/{action_id}/execute",
    params: [{ name: "action_id", type: "Action Proposal", required: true, rule: "must be approved" }],
    criteria: ["status must be approved.", "Only supervisor_review can run; the other three types are tracked by people, not run.", "It can run once: a unique key on action_id refuses a second run."],
    edits: [{ object: "execution", change: "Creates an Action Execution: pending → succeeded, with a result that starts “SIMULATED”" }],
    audit: ["executed_by, started_at and completed_at are stored", "The result text says no external action was executed"], ui: "Approvals and Work-order page → Run simulated execution" },
];

export type Fn = { id: string; name: string; on: string; returns: string; formula: string; where: string; note?: string };

export const functions: Fn[] = [
  { id: "fn_cost_variance", name: "cost_variance", on: "work_order", returns: "decimal", formula: "actual_cost − estimated_cost", where: "dbt/models/intermediate/int_work_order_costs.sql" },
  { id: "fn_cost_variance_pct", name: "cost_variance_pct", on: "work_order", returns: "decimal", formula: "(actual_cost − estimated_cost) ÷ estimated_cost", where: "dbt/models/intermediate/int_work_order_costs.sql", note: "Estimated cost can't be zero, so it is always defined." },
  { id: "fn_overrun", name: "significant_cost_overrun", on: "work_order", returns: "boolean", formula: "actual_cost > estimated_cost × 1.25", where: "dbt/models/intermediate/int_work_order_costs.sql", note: "The business's definition of a blown job, and the model's target." },
  { id: "fn_labor", name: "labor_variance_pct", on: "work_order", returns: "decimal", formula: "(actual_hours − estimated_hours) ÷ estimated_hours", where: "dbt/models/intermediate/int_work_order_labor.sql", note: "Unavailable when the estimate is zero hours." },
  { id: "fn_shortage", name: "material_shortage_flag", on: "work_order", returns: "boolean", formula: "any material line where quantity_available_at_assignment < quantity_required", where: "dbt/models/intermediate/int_work_order_material_status.sql" },
  { id: "fn_asset_history", name: "asset_age_years · maintenance_event_count · incident_count", on: "asset", returns: "integer", formula: "years since the equipment went into service (install_date); counts of inspections, equipment services and site incidents on the scope package", where: "dbt/models/intermediate/int_equipment_history.sql" },
  { id: "fn_revised_budget", name: "revised_budget", on: "project", returns: "decimal", formula: "original_budget + sum of approved change-order amounts", where: "dbt/models/marts/mart_project_budget.sql" },
  { id: "fn_forecast", name: "forecast_final_cost · percent_complete · forecast_variance", on: "project", returns: "decimal", formula: "finished jobs at actual cost, open jobs at the largest of committed, actual or estimate; percent complete weighted by estimate; variance = forecast − revised budget", where: "dbt/models/marts/mart_project_budget.sql" },
  { id: "fn_burn", name: "cost_burn_pct", on: "risk", returns: "decimal", formula: "actual_cost_to_date ÷ estimated_cost", where: "dbt/models/intermediate/int_work_order_snapshot_metrics.sql", note: "Spend so far against the full estimate; not earned value." },
  { id: "fn_probability", name: "predicted_overrun_probability", on: "risk", returns: "decimal 0–1", formula: "Logistic regression over 18 features (work type, priority, scope and equipment, crew experience, estimate, material status, subcontractor contract type, change orders raised before work started…)", where: "apps/api/app/ml.py · ml/score_work_order_snapshots.py", note: "ROC AUC 0.7605 on a 1,000-order test set from the synthetic data. Part of the change-order signal is built into the generator, so treat the gain as illustrative." },
  { id: "fn_band", name: "predicted_risk_band", on: "risk", returns: "enum", formula: "low below 0.35 · medium from 0.35 to below 0.65 · high at 0.65 and above", where: "apps/api/app/services/work_orders.py · ml/score_work_order_snapshots.py" },
  { id: "fn_ai", name: "AI investigation", on: "work_order", returns: "drivers, uncertainty, recommended actions, cited documents", formula: "Work-order evidence + retrieved Documents → AI explanation. Every call is logged to app.ai_investigation_events.", where: "apps/api/app/services/work_orders.py · apps/api/app/ai.py", note: "Off in this demo. Its recommendations are what the Propose action step takes in." },
];

export const objectById = new Map(objectTypes.map(o => [o.id, o]));
export const fnById = new Map(functions.map(f => [f.id, f]));

export type Selection = { kind: "object" | "link" | "action" | "function"; id: string } | null;

/** Object ids touched by a selection, for highlighting in the diagram. */
export function touched(sel: Selection): { nodes: Set<string>; links: Set<string> } {
  const nodes = new Set<string>(); const links = new Set<string>();
  if (!sel) return { nodes, links };
  if (sel.kind === "object") {
    nodes.add(sel.id);
    linkTypes.forEach(l => { if (l.from === sel.id || l.to === sel.id) { links.add(l.id); nodes.add(l.from); nodes.add(l.to); } });
  } else if (sel.kind === "link") {
    const l = linkTypes.find(x => x.id === sel.id); if (l) { links.add(l.id); nodes.add(l.from); nodes.add(l.to); }
  } else if (sel.kind === "action") {
    actionTypes.find(a => a.id === sel.id)?.edits.forEach(e => nodes.add(e.object));
    actionTypes.find(a => a.id === sel.id)?.params.forEach(p => { const o = objectTypes.find(x => x.name === p.type); if (o) nodes.add(o.id); });
  } else {
    const f = fnById.get(sel.id); if (f) nodes.add(f.on);
  }
  return { nodes, links };
}
