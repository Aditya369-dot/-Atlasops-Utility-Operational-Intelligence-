"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ErrorNote, Icon, Page, PageHeader, Pill, Skeleton, SyntheticTag } from "@/components/app-shell";
import { VarianceBar } from "@/components/charts";
import { getWorkOrders } from "@/lib/api";
import type { WorkOrderListResponse, WorkOrderQuery } from "@/lib/types";
import { currency, humanize, lower, normalizeWorkOrderId, signedPct } from "@/lib/format";

const statuses = ["in_progress", "scheduled", "planned", "completed", "cancelled"];
const types = ["change_order", "rework", "base_scope", "punch_list"];
const sorts: [NonNullable<WorkOrderQuery["sortBy"]>, string][] = [["cost_variance_pct", "Most over budget"], ["actual_cost", "Highest spend"], ["estimated_cost", "Largest estimate"], ["work_order_id", "Work order ID"]];

export default function WorkOrdersPage() {
  const router = useRouter();
  const [query, setQuery] = useState<WorkOrderQuery>({ page: 1, pageSize: 25, sortBy: "cost_variance_pct", sortOrder: "desc", status: "in_progress" });
  const [data, setData] = useState<WorkOrderListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [jump, setJump] = useState("");
  const [jumpError, setJumpError] = useState(false);

  useEffect(() => {
    let live = true;
    getWorkOrders(query).then(d => { if (live) { setData(d); setError(false); } }).catch(() => live && setError(true)).finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [query]);

  const update = (v: Partial<WorkOrderQuery>) => { setLoading(true); setQuery(q => ({ ...q, ...v, page: v.page ?? 1 })); };
  const onJump = (e: FormEvent) => { e.preventDefault(); const id = normalizeWorkOrderId(jump); if (!id) { setJumpError(true); return; } router.push(`/work-orders/${id}`); };
  const rows = data?.items ?? [];
  const scale = rows.length ? Math.max(...rows.map(r => Math.max(Number(r.estimated_cost), Number(r.actual_cost)))) : 1;
  const filtersOn = [query.status, query.workType, query.significantCostOverrun, query.materialShortageFlag].filter(Boolean).length;

  return <Page>
    <PageHeader title="Work orders" description="Every job in the network, with how its spend compares to the estimate. Open one to see its risk, cost curve and actions.">
      <SyntheticTag />
    </PageHeader>
    {error && <ErrorNote>Work orders didn&apos;t load from the AtlasOps API. Change a filter or refresh to try again.</ErrorNote>}

    <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-line bg-panel p-3 lg:flex-row lg:items-center">
      <form onSubmit={onJump} className="flex min-w-0 items-center gap-2 rounded-lg border border-line bg-ink px-3 focus-within:border-violet lg:w-64">
        <Icon name="search" className="h-4 w-4 shrink-0 text-faint" />
        <label htmlFor="jump" className="sr-only">Go to work order</label>
        <input id="jump" value={jump} onChange={e => { setJump(e.target.value); setJumpError(false); }} placeholder="Go to work order, e.g. 1776" className="min-h-10 w-full bg-transparent text-sm text-fg placeholder:text-faint focus:outline-none" />
      </form>
      <div className="scrollbar-none -mx-1 flex gap-2 overflow-x-auto px-1">
        <Select label="Status" value={query.status} onChange={v => update({ status: v })} options={statuses} all="Any status" />
        <Select label="Work type" value={query.workType} onChange={v => update({ workType: v })} options={types} all="Any work type" />
        <Toggle on={query.significantCostOverrun === "true"} onClick={() => update({ significantCostOverrun: query.significantCostOverrun === "true" ? undefined : "true" })}>Flagged overruns</Toggle>
        <Toggle on={query.materialShortageFlag === "true"} onClick={() => update({ materialShortageFlag: query.materialShortageFlag === "true" ? undefined : "true" })}>Material shortage</Toggle>
      </div>
      <div className="flex items-center gap-2 lg:ml-auto">
        <label htmlFor="sort" className="text-xs text-faint">Sort</label>
        <select id="sort" value={query.sortBy} onChange={e => update({ sortBy: e.target.value as WorkOrderQuery["sortBy"], sortOrder: e.target.value === "work_order_id" ? "asc" : "desc" })} className="min-h-10 rounded-lg border border-line bg-ink px-3 text-sm text-fg">{sorts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </div>
    </div>
    {jumpError && <p role="alert" className="-mt-2 mb-3 text-sm text-ember">Enter a work-order number like 1776 or WO-001776.</p>}

    <div className="mb-3 flex items-center justify-between text-sm text-muted">
      <p>{data ? <><span className="font-semibold text-fg">{data.pagination.total_items.toLocaleString()}</span> work orders{filtersOn ? " match" : ""}</> : "Loading…"}</p>
      {filtersOn > 0 && <button onClick={() => update({ status: undefined, workType: undefined, significantCostOverrun: undefined, materialShortageFlag: undefined })} className="min-h-9 text-violet hover:underline">Clear filters</button>}
    </div>

    <div className="overflow-hidden rounded-2xl border border-line bg-panel">
      <div className="hidden grid-cols-[150px_minmax(0,1.3fr)_minmax(0,1.4fr)_110px_100px_24px] gap-5 border-b border-line/70 px-5 py-3 text-xs text-faint md:grid">
        <span>Work order</span><span>Job</span><span>Spend against estimate</span><span>Status</span><span className="text-right">Variance</span><span />
      </div>
      <ul className={`divide-y divide-line/70 transition-opacity ${loading && data ? "opacity-50" : ""}`}>
        {!data && Array.from({ length: 8 }).map((_, i) => <li key={i} className="px-5 py-4"><Skeleton className="h-9 w-full" /></li>)}
        {data && rows.length === 0 && <li className="px-5 py-12 text-center text-muted">No work orders match these filters. Clear one to widen the list.</li>}
        {rows.map(r => <li key={r.work_order_id}>
          <Link href={`/work-orders/${r.work_order_id}`} className="group grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 px-5 py-3.5 hover:bg-raised/60 md:grid-cols-[150px_minmax(0,1.3fr)_minmax(0,1.4fr)_110px_100px_24px] md:items-center md:gap-5">
            <div className="flex items-center gap-2"><span className="font-semibold text-fg">{r.work_order_id}</span>{r.significant_cost_overrun && <span className="h-1.5 w-1.5 rounded-full bg-ember" title="Flagged overrun" />}</div>
            <span className={`text-right font-semibold md:hidden ${Number(r.cost_variance_pct) > 0 ? "text-ember" : "text-mint"}`}>{signedPct(r.cost_variance_pct, 0)}</span>
            <div className="col-span-2 min-w-0 text-sm md:col-span-1"><p className="truncate text-fg">{humanize(r.work_type)} · {lower(r.asset_type)} scope</p><p className="truncate text-xs text-faint">{r.job_site_name ? `${r.job_site_name} · ` : ""}{r.crew_name ?? "No crew"}{r.material_shortage_flag ? " · material short" : ""}</p></div>
            <div className="col-span-2 md:col-span-1"><VarianceBar estimate={Number(r.estimated_cost)} actual={Number(r.actual_cost)} scale={scale} /><p className="mt-1.5 text-xs text-faint">{currency(r.actual_cost)} of {currency(r.estimated_cost)}</p></div>
            <div className="hidden md:block"><Pill value={r.status} /></div>
            <span className={`hidden text-right font-semibold md:block ${Number(r.cost_variance_pct) > 0 ? "text-ember" : "text-mint"}`}>{signedPct(r.cost_variance_pct)}</span>
            <Icon name="arrow" className="hidden h-4 w-4 text-faint group-hover:text-violet md:block" />
          </Link>
        </li>)}
      </ul>
      <div className="flex items-center justify-between border-t border-line/70 px-5 py-3 text-sm">
        <button disabled={query.page <= 1} onClick={() => update({ page: query.page - 1 })} className="min-h-10 rounded-lg px-3 text-violet hover:bg-raised disabled:text-faint disabled:hover:bg-transparent">Previous</button>
        <span className="text-muted">Page {data?.pagination.page ?? query.page} of {Math.max(1, data?.pagination.total_pages ?? 1).toLocaleString()}</span>
        <button disabled={!data || query.page >= data.pagination.total_pages} onClick={() => update({ page: query.page + 1 })} className="min-h-10 rounded-lg px-3 text-violet hover:bg-raised disabled:text-faint disabled:hover:bg-transparent">Next</button>
      </div>
    </div>
  </Page>;
}

function Select({ label, value, onChange, options, all }: { label: string; value?: string; onChange: (v?: string) => void; options: string[]; all: string }) {
  return <select aria-label={label} value={value ?? ""} onChange={e => onChange(e.target.value || undefined)} className={`min-h-10 shrink-0 rounded-lg border bg-ink px-3 text-sm ${value ? "border-violet/60 text-fg" : "border-line text-muted"}`}><option value="">{all}</option>{options.map(o => <option key={o} value={o}>{humanize(o)}</option>)}</select>;
}
function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) {
  return <button type="button" aria-pressed={on} onClick={onClick} className={`min-h-10 shrink-0 rounded-lg border px-3 text-sm ${on ? "border-violet bg-violet/15 text-fg" : "border-line text-muted hover:text-fg"}`}>{children}</button>;
}
