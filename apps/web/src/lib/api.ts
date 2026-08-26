import type { WorkOrderInvestigationResponse, WorkOrderListResponse, WorkOrderQuery, WorkOrderRiskResponse, WorkOrderSummaryResponse } from "./types";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`);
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
  return getJson<WorkOrderListResponse>(`/api/v1/work-orders?${params}`);
}

export function getWorkOrderSummary() {
  return getJson<WorkOrderSummaryResponse>("/api/v1/work-orders/summary");
}

export function getWorkOrderInvestigation(workOrderId: string) {
  return getJson<WorkOrderInvestigationResponse>(`/api/v1/work-orders/${encodeURIComponent(workOrderId)}/investigation`);
}

export function getWorkOrderRisk(workOrderId: string) {
  return getJson<WorkOrderRiskResponse>(`/api/v1/work-orders/${encodeURIComponent(workOrderId)}/risk`);
}
