"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Page, PageHeader, Panel, Skeleton, SyntheticTag } from "@/components/app-shell";
import { getProject, getProjects } from "@/lib/api";
import type { ProjectBudget, ProjectDetailResponse, ProjectListResponse } from "@/lib/types";
import { currency, currencyShort, humanize, pct, shortDate, signedPct } from "@/lib/format";

const statusTone: Record<string, string> = { approved: "text-mint", pending: "text-amber", rejected: "text-faint" };

function BudgetBars({ p, scale }: { p: ProjectBudget; scale: number }) {
  const w = (v: string) => `${Math.max(0, Math.min(100, (Number(v) / scale) * 100))}%`;
  const over = Number(p.forecast_variance) > 0;
  return <div className="space-y-1.5" aria-hidden>
    <div className="relative h-2 rounded-full bg-raised">
      <span className="absolute inset-y-0 left-0 rounded-full bg-violet/50" style={{ width: w(p.revised_budget) }} />
      <span className="absolute inset-y-0 left-0 rounded-full bg-violet" style={{ width: w(p.original_budget) }} />
    </div>
    <div className="relative h-2 rounded-full bg-raised">
      <span className={`absolute inset-y-0 left-0 rounded-full ${over ? "bg-ember/45" : "bg-mint/45"}`} style={{ width: w(p.forecast_final_cost) }} />
      <span className={`absolute inset-y-0 left-0 rounded-full ${over ? "bg-ember" : "bg-mint"}`} style={{ width: w(p.actual_cost_to_date) }} />
    </div>
  </div>;
}

function ProjectDetail({ id }: { id: string }) {
  const [detail, setDetail] = useState<ProjectDetailResponse | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { getProject(id).then(setDetail).catch(() => setFailed(true)); }, [id]);
  if (failed) return <p className="text-sm text-muted">Couldn&apos;t load this project. Try again in a moment.</p>;
  if (!detail) return <Skeleton className="h-64 w-full" />;
  const p = detail.project;
  const maxReason = Math.max(1, ...detail.change_orders_by_reason.map(r => Number(r.approved_amount) + Number(r.pending_amount)));
  return <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
    <div>
      <dl className="mb-5 grid grid-cols-2 gap-4 text-sm">
        {[["Client", p.client_name], ["Contract", humanize(p.contract_type)], ["Contract value", currency(p.contract_value)], ["Schedule", `${shortDate(p.start_date)} – ${shortDate(p.planned_finish_date)}`], ["Original budget", currency(p.original_budget)], ["Revised budget", currency(p.revised_budget)], ["Actual to date", currency(p.actual_cost_to_date)], ["Forecast at completion", currency(p.forecast_final_cost)]].map(([k, v]) => <div key={k}><dt className="text-muted">{k}</dt><dd className="mt-0.5 font-medium text-fg">{v}</dd></div>)}
      </dl>
      <h3 className="mb-3 text-sm font-semibold text-fg">Change orders by reason</h3>
      <ul className="space-y-2.5">{detail.change_orders_by_reason.map(r => <li key={r.reason} className="grid grid-cols-[130px_1fr_80px] items-center gap-3 text-sm">
        <span className="text-muted">{humanize(r.reason)} <span className="text-faint">· {r.change_order_count}</span></span>
        <span className="relative h-2 rounded-full bg-raised"><span className="absolute inset-y-0 left-0 rounded-full bg-amber/50" style={{ width: `${((Number(r.approved_amount) + Number(r.pending_amount)) / maxReason) * 100}%` }} /><span className="absolute inset-y-0 left-0 rounded-full bg-cyan" style={{ width: `${(Number(r.approved_amount) / maxReason) * 100}%` }} /></span>
        <span className="text-right text-fg">{currencyShort(r.approved_amount)}</span>
      </li>)}</ul>
      <p className="mt-3 text-xs text-faint">Solid: approved. Faded: still pending.</p>
    </div>
    <div>
      <h3 className="mb-3 text-sm font-semibold text-fg">Latest change orders</h3>
      <ul className="divide-y divide-line/70 rounded-xl border border-line/70">{detail.recent_change_orders.map(c => <li key={c.change_order_id} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 px-4 py-2.5 text-sm">
        <span className="font-medium text-fg">{c.change_order_id} · <Link href={`/work-orders/${c.work_order_id}`} className="text-violet hover:underline">{c.work_order_id}</Link></span>
        <span className="text-right font-semibold text-fg">{currency(c.amount)}</span>
        <span className="text-muted">{humanize(c.reason)} · {shortDate(c.submitted_at)}</span>
        <span className={`text-right ${statusTone[c.status] ?? "text-muted"}`}>{humanize(c.status)}</span>
      </li>)}</ul>
    </div>
  </div>;
}

export default function ProjectsPage() {
  const [data, setData] = useState<ProjectListResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => { getProjects().then(d => { setData(d); setSelected(d.items.find(p => p.project_id === "PRJ-006")?.project_id ?? d.items[0]?.project_id ?? null); }).catch(() => setFailed(true)); }, []);
  const scale = data ? Math.max(...data.items.map(p => Math.max(Number(p.revised_budget), Number(p.forecast_final_cost)))) : 1;
  const t = data?.totals;
  const current = data?.items.find(p => p.project_id === selected);
  return <Page>
    <PageHeader title="Projects" description="Budget against actual and forecast cost for each job, with the change orders that moved the budget."><SyntheticTag /></PageHeader>

    {failed && <Panel className="mb-6"><p className="text-sm text-muted">Project data isn&apos;t available right now. Try again in a moment.</p></Panel>}

    <div className="mb-6 grid gap-px overflow-hidden rounded-2xl border border-line bg-line/70 sm:grid-cols-2 lg:grid-cols-4">
      {(t ? [["Original budget", currencyShort(t.original_budget), `${t.project_count} projects`, "text-fg"], ["Approved change orders", currencyShort(t.approved_change_order_amount), `${currencyShort(t.pending_change_order_amount)} still pending`, "text-cyan"], ["Actual cost to date", currencyShort(t.actual_cost_to_date), `of ${currencyShort(t.revised_budget)} revised budget`, "text-fg"], ["Forecast vs revised budget", `${Number(t.forecast_variance) > 0 ? "+" : ""}${currencyShort(t.forecast_variance)}`, `forecast ${currencyShort(t.forecast_final_cost)}`, Number(t.forecast_variance) > 0 ? "text-ember" : "text-mint"]] : [0, 1, 2, 3].map(i => [String(i), "", "", ""])).map(([k, v, note, tone]) => <div key={k} className="bg-panel p-4">
        {t ? <><p className="text-sm text-muted">{k}</p><p className={`wide mt-1 text-2xl font-semibold ${tone}`}>{v}</p><p className="mt-1 text-xs text-faint">{note}</p></> : <Skeleton className="h-16 w-full" />}
      </div>)}
    </div>

    <Panel title="Budget vs actual by project" aside={<span className="hidden sm:inline">Top bar: budget (original, then approved changes) · Bottom: actual, then forecast</span>} bodyClass="p-0" className="mb-6">
      {data ? <ul className="divide-y divide-line/70">{data.items.map(p => {
        const over = Number(p.forecast_variance) > 0;
        return <li key={p.project_id}><button type="button" onClick={() => setSelected(p.project_id)} aria-pressed={selected === p.project_id} className={`grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-5 py-3.5 text-left text-sm transition-colors hover:bg-raised/60 lg:grid-cols-[1.4fr_2fr_110px_90px] ${selected === p.project_id ? "bg-raised/70" : ""}`}>
          <span className="min-w-0"><span className="block truncate font-medium text-fg">{p.project_name}</span><span className="text-xs text-muted">{p.project_id} · {pct(Number(p.percent_complete) / 100, 0)} complete · {p.approved_change_order_count} approved COs</span></span>
          <span className={`text-right font-semibold lg:order-last ${over ? "text-ember" : "text-mint"}`}>{signedPct(p.forecast_variance_pct)}</span>
          <span className="col-span-2 lg:col-span-1"><BudgetBars p={p} scale={scale} /></span>
          <span className="hidden text-right text-muted lg:block">{currencyShort(p.forecast_final_cost)}<span className="block text-xs text-faint">vs {currencyShort(p.revised_budget)}</span></span>
        </button></li>;
      })}</ul> : <div className="p-5"><Skeleton className="h-96 w-full" /></div>}
    </Panel>

    {selected && <Panel title={current ? `${current.project_name} · change orders` : "Change orders"} aside={current ? `${currencyShort(current.approved_change_order_amount)} approved · ${current.pending_change_order_count} pending` : undefined}>
      <ProjectDetail key={selected} id={selected} />
    </Panel>}

    <p className="mt-6 text-xs leading-5 text-faint">Forecast at completion counts finished jobs at actual cost and open jobs at the largest of committed, actual or estimated cost. Percent complete is weighted by estimate. All projects, clients and figures are synthetic.</p>
  </Page>;
}
