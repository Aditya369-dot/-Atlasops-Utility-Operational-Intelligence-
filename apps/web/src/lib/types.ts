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
export type LocationContext = { location_id: string; region: string };

export type WorkOrderInvestigationResponse = {
  work_order: WorkOrderSummary;
  cost: CostEvidence;
  labor: LaborEvidence;
  materials: MaterialEvidence;
  asset: AssetEvidence;
  location: LocationContext;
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

export type WorkOrderQuery = {
  page: number;
  pageSize?: number;
  status?: string;
  workType?: string;
  significantCostOverrun?: string;
  materialShortageFlag?: string;
  sortBy?: "cost_variance_pct";
  sortOrder?: "asc" | "desc";
};
