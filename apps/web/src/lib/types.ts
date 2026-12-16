export type WorkOrderListItem = {
  work_order_id: string;
  work_type: string;
  priority: string;
  status: string;
  asset_id: string;
  asset_type: string;
  condition: string;
  crew_name: string | null;
  experience_level: string | null;
  estimated_cost: string;
  actual_cost: string;
  cost_variance: string;
  cost_variance_pct: string;
  significant_cost_overrun: boolean;
  material_shortage_flag: boolean;
  job_site_name?: string | null;
  project_name?: string | null;
};

export type PaginationMetadata = {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
};

export type WorkOrderListResponse = {
  items: WorkOrderListItem[];
  pagination: PaginationMetadata;
};

export type WorkOrderSummaryResponse = {
  total_work_orders: number;
  significant_overrun_count: number;
  significant_overrun_pct: string;
  total_estimated_cost: string;
  total_actual_cost: string;
  total_cost_variance: string;
  average_cost_variance_pct: string;
};

export type WorkOrderSummary = {
  work_order_id: string; work_type: string; priority: string; status: string; description: string;
};
export type CostEvidence = {
  estimated_cost: string; committed_cost: string; actual_cost: string; cost_variance: string; cost_variance_pct: string; significant_cost_overrun: boolean;
  labor_cost: string; material_cost: string; contractor_cost: string; equipment_cost: string; other_cost: string; cost_record_total: string;
};
export type LaborEvidence = {
  estimated_hours: string; actual_hours: string; labor_variance_hours: string; labor_variance_pct: string | null; crew_name: string | null; experience_level: string | null;
};
export type MaterialEvidence = {
  material_line_count: number; material_shortage_flag: boolean; shortage_line_count: number;
};
export type AssetEvidence = {
  asset_id: string; asset_type: string; condition: string; criticality: string; failure_count: number; asset_age_years: number | null; maintenance_event_count: number; incident_count: number;
};
export type LocationContext = { location_id: string; region: string; job_site_name?: string | null };
export type ProjectContext = { project_id: string; project_name: string };
export type SubcontractorContext = { subcontractor_id: string; subcontractor_name: string; trade: string; contract_type: string };
export type ChangeOrderSummary = {
  change_order_count: number; approved_change_order_count: number; approved_change_order_amount: string;
  pending_change_order_count: number; pending_change_order_amount: string; revised_budget: string;
};

export type WorkOrderInvestigationResponse = {
  work_order: WorkOrderSummary;
  cost: CostEvidence;
  labor: LaborEvidence;
  materials: MaterialEvidence;
  asset: AssetEvidence;
  location: LocationContext;
  project?: ProjectContext | null;
  subcontractor?: SubcontractorContext | null;
  change_orders?: ChangeOrderSummary | null;
};

export type ChangeOrder = {
  change_order_id: string; work_order_id: string; project_id: string; amount: string;
  status: "pending" | "approved" | "rejected"; reason: string; submitted_at: string; decided_at: string | null; description: string;
};

export type ProjectBudget = {
  project_id: string; project_name: string; location_id: string; region: string; client_name: string;
  contract_type: string; project_status: string; start_date: string; planned_finish_date: string;
  contract_value: string; original_budget: string;
  approved_change_order_count: number; approved_change_order_amount: string;
  pending_change_order_count: number; pending_change_order_amount: string; rejected_change_order_count: number;
  revised_budget: string; work_order_count: number; open_work_order_count: number; overrun_work_order_count: number;
  estimated_cost_total: string; committed_cost: string; actual_cost_to_date: string; forecast_final_cost: string;
  percent_complete: string; forecast_variance: string; forecast_variance_pct: string;
};
export type ProjectListResponse = {
  items: ProjectBudget[];
  totals: { project_count: number; original_budget: string; approved_change_order_amount: string; pending_change_order_amount: string; revised_budget: string; actual_cost_to_date: string; forecast_final_cost: string; forecast_variance: string };
};
export type ProjectDetailResponse = {
  project: ProjectBudget;
  change_orders_by_reason: { reason: string; change_order_count: number; approved_amount: string; pending_amount: string }[];
  recent_change_orders: ChangeOrder[];
};
export type SubcontractorSummaryItem = {
  subcontractor_id: string; subcontractor_name: string; trade: string; contract_type: string;
  work_order_count: number; subcontractor_cost: string; overrun_count: number; overrun_rate: string; average_cost_variance_pct: string;
};

export type WorkOrderRiskResponse = {
  work_order_id: string;
  cost_overrun_probability: number;
  risk_band: "low" | "medium" | "high";
  model: {
    model_type: string;
    model_version: string;
  };
};

export type WorkOrderTrackingPoint = {
  snapshot_date: string; status: string; percent_complete: string;
  estimated_cost: string; actual_cost_to_date: string; committed_cost_to_date: string;
  cost_variance_pct_to_date: string; predicted_overrun_probability: number;
  predicted_risk_band: "low" | "medium" | "high";
};
export type WorkOrderTrackingResponse = { work_order_id: string; points: WorkOrderTrackingPoint[] };

export type AIInvestigationDriver = {
  name: string;
  evidence: string;
  confidence: "low" | "medium" | "high";
  source_ids: string[];
};

export type AIInvestigationSource = {
  document_id: string;
  document_type: string;
  title: string;
  excerpt: string;
};

export type AIInvestigationResponse = {
  work_order_id: string;
  summary: string;
  likely_drivers: AIInvestigationDriver[];
  uncertainty: string;
  recommended_actions: string[];
  sources: AIInvestigationSource[];
  model: {
    name: string;
    input_tokens: number | null;
    output_tokens: number | null;
    total_tokens: number | null;
  };
  observability: {
    investigation_id: string;
    latency_ms: number;
    retrieved_document_count: number;
    rag_fallback_used: boolean;
  } | null;
};

export type OfflineEvalSummary = {
  case_count: number;
  schema_validity_pct: number;
  grounding_pass_pct: number;
  citation_validity_pct: number;
  status_language_pct: number;
  operational_safety_pct: number;
  avg_tokens: number;
  median_tokens: number;
  max_tokens: number;
  latency_scope: "offline_evaluator" | "live_ai";
};

export type LiveEvalSummary = {
  generated_at: string;
  model: string;
  case_count: number;
  case_ids: string[];
  grounding_pass_pct: number;
  citation_validity_pct: number;
  status_language_pct: number;
  operational_safety_pct: number;
  avg_tokens: number;
  median_tokens: number;
  max_tokens: number;
  avg_latency_ms: number;
  median_latency_ms: number;
  p95_latency_ms: number;
  retrieved_document_count: number;
  invalid_citation_count: number;
  rag_fallback_count: number;
};

export type EvalSummaryResponse = {
  offline: OfflineEvalSummary;
  live: LiveEvalSummary | null;
};
export type ReadinessResponse = {
  status: "ready" | "degraded" | "not_ready"; core_app: "available" | "unavailable";
  database: "ok" | "unavailable"; ml: "ok" | "unavailable"; rag: "ok" | "unavailable"; ai_configured: boolean;
};

export type WorkOrderQuery = {
  page: number;
  pageSize?: number;
  status?: string;
  workType?: string;
  significantCostOverrun?: string;
  materialShortageFlag?: string;
  region?: string;
  priority?: "low" | "normal" | "high" | "urgent";
  assetCondition?: "good" | "fair" | "poor";
  crewExperience?: "developing" | "experienced" | "expert";
  sortBy?: "cost_variance_pct" | "actual_cost" | "estimated_cost" | "work_order_id";
  sortOrder?: "asc" | "desc";
};

export type ActionType = "supervisor_review" | "review_labor_booking" | "review_material_shortage" | "validate_estimate";
export type ActionProposal = {
  action_id: string;
  work_order_id: string;
  action_type: ActionType;
  title: string;
  description: string;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  created_by: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  review_comment: string | null;
  source: "ai_recommendation" | "analyst";
  execution: ActionExecution | null;
};
export type ActionExecution = {
  execution_id: string; action_id: string; status: "pending" | "succeeded" | "failed";
  started_at: string; completed_at: string | null; executed_by: string;
  result_summary: string | null; error_message: string | null;
};
export type ActionProposalCreate = Pick<ActionProposal, "action_type" | "title" | "description" | "source">;
