"use client";

import { useEffect, useRef, useState } from "react";
import { getWorkOrderInvestigation, getWorkOrderRisk, getWorkOrders, getWorkOrderSummary } from "@/lib/api";
import type { WorkOrderInvestigationResponse, WorkOrderListResponse, WorkOrderQuery, WorkOrderRiskResponse, WorkOrderSummaryResponse } from "@/lib/types";

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const formatCurrency = (value: string) => currency.format(Number(value));
const formatPercentage = (value: string | null) => value === null ? "—" : `${(Number(value) * 100).toFixed(1)}%`;
const label = (value: string | null) => value ? value.replaceAll("_", " ") : "—";

export default function Home() {
  const detailPanelRef = useRef<HTMLElement>(null);
  const [summary, setSummary] = useState<WorkOrderSummaryResponse | null>(null);
  const [list, setList] = useState<WorkOrderListResponse | null>(null);
  const [detail, setDetail] = useState<WorkOrderInvestigationResponse | null>(null);
  const [risk, setRisk] = useState<WorkOrderRiskResponse | null>(null);
  const [query, setQuery] = useState<WorkOrderQuery>({ page: 1, pageSize: 25, sortBy: "cost_variance_pct", sortOrder: "desc" });
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [riskLoading, setRiskLoading] = useState(false);
  const [summaryError, setSummaryError] = useState(false);
  const [listError, setListError] = useState(false);
  const [detailError, setDetailError] = useState(false);
  const [riskError, setRiskError] = useState(false);

  useEffect(() => {
    getWorkOrderSummary()
      .then((data) => {
        setSummary(data);
        setSummaryError(false);
      })
      .catch(() => setSummaryError(true));
  }, []);

  useEffect(() => {
    let active = true;
    getWorkOrders(query)
      .then((data) => {
        if (active) {
          setList(data);
          setListError(false);
        }
      })
      .catch(() => active && setListError(true))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [query]);

  useEffect(() => {
    if (detailLoading) {
      detailPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [detailLoading]);

  function updateQuery(values: Partial<WorkOrderQuery>) {
    setLoading(true);
    setQuery((current) => ({ ...current, ...values, page: values.page ?? 1 }));
  }

  function clearFilters() {
    setLoading(true);
    setQuery({ page: 1, pageSize: 25, sortBy: "cost_variance_pct", sortOrder: "desc" });
  }

  async function openInvestigation(workOrderId: string) {
    setDetailLoading(true);
    setDetailError(false);
    setRisk(null);
    setRiskLoading(true);
    setRiskError(false);
    getWorkOrderRisk(workOrderId)
      .then(setRisk)
      .catch(() => setRiskError(true))
      .finally(() => setRiskLoading(false));
    try {
      setDetail(await getWorkOrderInvestigation(workOrderId));
    } catch {
      setDetailError(true);
    } finally {
      setDetailLoading(false);
    }
  }

  const cards = summary ? [
    ["Total Work Orders", summary.total_work_orders.toLocaleString()],
    ["Significant Overruns", summary.significant_overrun_count.toLocaleString()],
    ["Total Cost Variance", formatCurrency(summary.total_cost_variance)],
    ["Average Cost Variance %", formatPercentage(summary.average_cost_variance_pct)],
  ] : [];

  return <main className="min-h-screen bg-slate-50 text-slate-900">
    <header className="border-b border-slate-200 bg-white px-4 py-5 sm:px-8">
      <div className="mx-auto max-w-7xl"><h1 className="text-2xl font-semibold">AtlasOps</h1><p className="text-sm text-slate-500">Industrial Operations Intelligence</p><p className="mt-2 text-sm font-medium">Cost Overrun Investigation</p><p className="text-sm text-slate-500">Monitor work-order cost exposure and investigate operational drivers.</p></div>
    </header>
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-8">
      {(summaryError || listError) && <div className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">AtlasOps data is temporarily unavailable. Please try again.</div>}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.length ? cards.map(([title, value]) => <div key={title} className="rounded-lg border border-slate-200 bg-white p-4"><p className="text-sm text-slate-500">{title}</p><p className="mt-2 text-2xl font-semibold">{value}</p></div>) :
          Array.from({ length: 4 }, (_, index) => <div key={index} className="h-24 animate-pulse rounded-lg bg-slate-200" />)}
      </section>

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 p-4"><div className="flex items-center justify-between gap-4"><h2 className="text-lg font-semibold">Work Orders</h2><button type="button" onClick={clearFilters} className="text-sm font-medium text-blue-700 hover:text-blue-900">Clear Filters</button></div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Filter title="Status" value={query.status} onChange={(status) => updateQuery({ status })} options={["planned", "scheduled", "in_progress", "completed", "cancelled"]} />
            <Filter title="Work type" value={query.workType} onChange={(workType) => updateQuery({ workType })} options={["inspection", "preventive", "corrective", "emergency"]} />
            <Filter title="Significant overrun" value={query.significantCostOverrun} onChange={(significantCostOverrun) => updateQuery({ significantCostOverrun })} options={["true", "false"]} />
            <Filter title="Material shortage" value={query.materialShortageFlag} onChange={(materialShortageFlag) => updateQuery({ materialShortageFlag })} options={["true", "false"]} />
            <Filter title="Cost variance sort" value={query.sortOrder} onChange={(sortOrder) => updateQuery({ sortOrder: sortOrder as "asc" | "desc" })} options={["desc", "asc"]} optionLabels={{ desc: "Highest variance first", asc: "Lowest variance first" }} includeAll={false} />
          </div>
        </div>

        <div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{["Work Order", "Type", "Priority", "Asset", "Crew", "Estimated Cost", "Actual Cost", "Cost Variance %", "Material Shortage", "Status"].map((heading) => <th key={heading} className="px-4 py-3 font-medium">{heading}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">{!loading && list?.items.map((item) =>
            <tr key={item.work_order_id} tabIndex={0} role="button" aria-label={`View investigation ${item.work_order_id}`} onClick={() => openInvestigation(item.work_order_id)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") openInvestigation(item.work_order_id); }} className={`cursor-pointer hover:bg-slate-50 focus:bg-blue-50 focus:outline-none ${item.significant_cost_overrun ? "bg-red-50/40" : ""}`}>
              <td className="px-4 py-3 font-medium text-blue-700">{item.work_order_id}</td><td className="px-4 py-3 capitalize">{label(item.work_type)}</td><td className="px-4 py-3 capitalize"><span className={item.priority === "urgent" || item.priority === "high" ? "rounded bg-orange-100 px-2 py-1 text-orange-800" : ""}>{item.priority}</span></td>
              <td className="px-4 py-3">{item.asset_id}<span className="block text-xs capitalize text-slate-500">{label(item.asset_type)}</span></td><td className="px-4 py-3">{item.crew_name ?? "Unassigned"}</td>
              <td className="px-4 py-3 tabular-nums">{formatCurrency(item.estimated_cost)}</td><td className="px-4 py-3 tabular-nums">{formatCurrency(item.actual_cost)}</td>
              <td className={`px-4 py-3 font-medium tabular-nums ${Number(item.cost_variance_pct) > 0 ? "text-red-700" : "text-emerald-700"}`}>{formatPercentage(item.cost_variance_pct)}</td>
              <td className="px-4 py-3"><span className={item.material_shortage_flag ? "rounded bg-amber-100 px-2 py-1 text-amber-800" : ""}>{item.material_shortage_flag ? "Yes" : "No"}</span></td><td className="px-4 py-3 capitalize">{label(item.status)}</td>
            </tr>)}</tbody>
        </table>
        {loading && <p className="p-8 text-center text-sm text-slate-500">Loading work orders…</p>}
        {!loading && list?.items.length === 0 && <p className="p-8 text-center text-sm text-slate-500">No work orders match the selected filters.</p>}</div>

        {list && <div className="flex items-center justify-between border-t border-slate-200 p-4 text-sm">
          <button disabled={query.page <= 1} onClick={() => updateQuery({ page: query.page - 1 })} className="rounded border border-slate-300 px-3 py-2 disabled:opacity-40">Previous</button>
          <span>Page {list.pagination.page} of {Math.max(list.pagination.total_pages, 1)}</span>
          <button disabled={query.page >= list.pagination.total_pages} onClick={() => updateQuery({ page: query.page + 1 })} className="rounded border border-slate-300 px-3 py-2 disabled:opacity-40">Next</button>
        </div>}
      </section>

      {(detailLoading || detail || detailError) && <section ref={detailPanelRef} className="scroll-mt-4 rounded-lg border border-slate-200 bg-white p-5">
        {detailError ? <p className="text-sm text-red-700">Unable to load this investigation. Please try again.</p> : detailLoading ? <p className="text-sm text-slate-500">Loading investigation…</p> : detail && <Investigation detail={detail} risk={risk} riskLoading={riskLoading} riskError={riskError} />}
      </section>}
    </div>
  </main>;
}

function Filter({ title, value, options, onChange, optionLabels = {}, includeAll = true }: { title: string; value?: string; options: string[]; onChange: (value: string) => void; optionLabels?: Record<string, string>; includeAll?: boolean }) {
  return <label className="text-xs font-medium text-slate-600">{title}<select value={value ?? ""} onChange={(event) => onChange(event.target.value)} className="mt-1 block w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900">
    {includeAll && <option value="">All</option>}{options.map((option) => <option key={option} value={option}>{optionLabels[option] ?? label(option)}</option>)}
  </select></label>;
}

function Investigation({ detail, risk, riskLoading, riskError }: { detail: WorkOrderInvestigationResponse; risk: WorkOrderRiskResponse | null; riskLoading: boolean; riskError: boolean }) {
  const sections = [
    ["Work Order", { Type: label(detail.work_order.work_type), Priority: detail.work_order.priority, Status: label(detail.work_order.status), Description: detail.work_order.description }],
    ["Cost", { Estimated: formatCurrency(detail.cost.estimated_cost), Committed: formatCurrency(detail.cost.committed_cost), Actual: formatCurrency(detail.cost.actual_cost), Variance: formatCurrency(detail.cost.cost_variance), "Variance %": formatPercentage(detail.cost.cost_variance_pct), "Significant overrun": detail.cost.significant_cost_overrun ? "Yes" : "No" }],
    ["Labor", { Crew: detail.labor.crew_name ?? "Unassigned", Experience: label(detail.labor.experience_level), "Estimated hours": detail.labor.estimated_hours, "Actual hours": detail.labor.actual_hours, "Variance hours": detail.labor.labor_variance_hours, "Variance %": formatPercentage(detail.labor.labor_variance_pct) }],
    ["Materials", { Lines: detail.materials.material_line_count, "Material shortage": detail.materials.material_shortage_flag ? "Yes" : "No", "Shortage lines": detail.materials.shortage_line_count }],
    ["Asset", { Asset: detail.asset.asset_id, Type: label(detail.asset.asset_type), Condition: detail.asset.condition, Criticality: detail.asset.criticality, Failures: detail.asset.failure_count, "Age (years)": detail.asset.asset_age_years ?? "—", Maintenance: detail.asset.maintenance_event_count, Incidents: detail.asset.incident_count }],
    ["Location", { Location: detail.location.location_id, Region: detail.location.region }],
  ] as const;
  const riskStyle = risk?.risk_band === "high" ? "border-red-200 bg-red-50 text-red-800" : risk?.risk_band === "medium" ? "border-amber-200 bg-amber-50 text-amber-800" : "border-emerald-200 bg-emerald-50 text-emerald-800";
  return <><h2 className="text-lg font-semibold">Investigation: {detail.work_order.work_order_id}</h2>
    <div className={`mt-4 rounded border p-4 ${risk ? riskStyle : "border-slate-200 bg-slate-50 text-slate-700"}`}>
      <h3 className="text-sm font-medium">Cost Overrun Risk</h3>
      {riskLoading ? <p className="mt-2 text-sm">Calculating risk...</p> : riskError || !risk ? <p className="mt-2 text-sm font-medium">Risk score unavailable</p> : <div className="mt-2"><p className="text-2xl font-semibold">{(risk.cost_overrun_probability * 100).toFixed(1)}%</p><p className="font-medium capitalize">{risk.risk_band} Risk</p><p className="mt-2 text-xs">Predicted using the AtlasOps {risk.model.model_version.toUpperCase()} cost-overrun model.</p></div>}
    </div>
    <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">{sections.map(([title, values]) =>
    <div key={title} className="rounded border border-slate-200 p-4"><h3 className="font-medium">{title}</h3><dl className="mt-3 space-y-2 text-sm">{Object.entries(values).map(([key, value]) =>
      <div key={key} className="flex justify-between gap-4"><dt className="text-slate-500">{key}</dt><dd className="text-right">{value}</dd></div>)}</dl></div>)}</div></>;
}
