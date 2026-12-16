import type { ChangeOrder, ProjectDetailResponse, ProjectListResponse, SubcontractorSummaryItem, ActionProposal, ActionProposalCreate, AIInvestigationResponse, EvalSummaryResponse, ReadinessResponse, WorkOrderInvestigationResponse, WorkOrderListResponse, WorkOrderQuery, WorkOrderRiskResponse, WorkOrderSummaryResponse, WorkOrderTrackingResponse } from "./types";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`);
  if (!response.ok) throw new Error("AtlasOps API request failed");
  return response.json() as Promise<T>;
}

async function postJson<T>(path: string, body: object): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error("AtlasOps API request failed");
  return response.json() as Promise<T>;
}

export function getWorkOrders(query: WorkOrderQuery) {
  const params = new URLSearchParams({
    page: String(query.page),
    page_size: String(query.pageSize ?? 25),
    sort_by: query.sortBy ?? "cost_variance_pct",
    sort_order: query.sortOrder ?? "desc",
  });
  if (query.status) params.set("status", query.status);
  if (query.workType) params.set("work_type", query.workType);
  if (query.significantCostOverrun) params.set("significant_cost_overrun", query.significantCostOverrun);
  if (query.materialShortageFlag) params.set("material_shortage_flag", query.materialShortageFlag);
  if (query.region) params.set("region", query.region);
  if (query.priority) params.set("priority", query.priority);
  if (query.assetCondition) params.set("asset_condition", query.assetCondition);
  if (query.crewExperience) params.set("crew_experience_level", query.crewExperience);
  return getJson<WorkOrderListResponse>(`/api/v1/work-orders?${params}`);
}

export function getWorkOrderSummary() {
  return getJson<WorkOrderSummaryResponse>("/api/v1/work-orders/summary");
}

export function getEvalSummary() {
  return getJson<EvalSummaryResponse>("/api/v1/evals/summary");
}

export function getReadiness() { return getJson<ReadinessResponse>("/ready"); }

export function getWorkOrderInvestigation(workOrderId: string) {
  return getJson<WorkOrderInvestigationResponse>(`/api/v1/work-orders/${encodeURIComponent(workOrderId)}/investigation`);
}

export function getWorkOrderRisk(workOrderId: string) {
  return getJson<WorkOrderRiskResponse>(`/api/v1/work-orders/${encodeURIComponent(workOrderId)}/risk`);
}

export function getWorkOrderTracking(workOrderId: string) {
  return getJson<WorkOrderTrackingResponse>(`/api/v1/work-orders/${encodeURIComponent(workOrderId)}/tracking`);
}

export async function runAIInvestigation(workOrderId: string) {
  const response = await fetch(`${API_BASE_URL}/api/v1/work-orders/${encodeURIComponent(workOrderId)}/ai-investigation`, { method: "POST" });
  if (!response.ok) {
    if (process.env.NODE_ENV === "development") {
      console.error("AI investigation request failed", { status: response.status });
    }
    throw new Error("AI investigation is temporarily unavailable");
  }
  return response.json() as Promise<AIInvestigationResponse>;
}

export function getActionProposals(workOrderId: string) {
  return getJson<ActionProposal[]>(`/api/v1/work-orders/${encodeURIComponent(workOrderId)}/actions`);
}

export function createActionProposal(workOrderId: string, proposal: ActionProposalCreate) {
  return postJson<ActionProposal>(`/api/v1/work-orders/${encodeURIComponent(workOrderId)}/actions`, proposal);
}

export function decideActionProposal(actionId: string, decision: "approve" | "reject", reviewComment?: string) {
  return postJson<ActionProposal>(`/api/v1/actions/${encodeURIComponent(actionId)}/${decision}`, { review_comment: reviewComment || null });
}

export function executeActionProposal(actionId: string) {
  return postJson<import("./types").ActionExecution>(`/api/v1/actions/${encodeURIComponent(actionId)}/execute`, {});
}

/** Total matching rows for a filter, using the existing list endpoint with page_size=1. */
export async function countWorkOrders(query: Omit<WorkOrderQuery, "page" | "pageSize">) {
  const result = await getWorkOrders({ ...query, page: 1, pageSize: 1 });
  return result.pagination.total_items;
}

export function getProjects() { return getJson<ProjectListResponse>("/api/v1/projects"); }
export function getProject(projectId: string) { return getJson<ProjectDetailResponse>(`/api/v1/projects/${encodeURIComponent(projectId)}`); }
export function getWorkOrderChangeOrders(workOrderId: string) {
  return getJson<ChangeOrder[]>(`/api/v1/work-orders/${encodeURIComponent(workOrderId)}/change-orders`);
}
export async function getSubcontractorSummary() {
  return (await getJson<{ items: SubcontractorSummaryItem[] }>("/api/v1/subcontractors/summary")).items;
}
