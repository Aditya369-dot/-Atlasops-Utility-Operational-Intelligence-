"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Page, PageHeader, Panel, Skeleton, SyntheticTag } from "@/components/app-shell";
import { countWorkOrders, getSubcontractorSummary, getWorkOrders, getWorkOrderSummary } from "@/lib/api";
import type { SubcontractorSummaryItem, WorkOrderListItem, WorkOrderQuery, WorkOrderSummaryResponse } from "@/lib/types";
import { currencyShort, humanize, lower, pct, signedPct } from "@/lib/format";

const metrics = [
  ["ROC-AUC", "0.748", "How well the model ranks jobs that overran above jobs that didn't. 0.5 is a coin flip, 1.0 is perfect.", 0.7479],
  ["Precision", "0.605", "Of the jobs it flagged, the share that really overran.", 0.605],
  ["Recall", "0.574", "Of the jobs that really overran, the share it caught.", 0.5737],
  ["Brier score", "0.197", "Average error of its probabilities. Lower is better.", 1 - 0.1969],
] as const;
type Factor = { name: string; withLabel: string; withoutLabel: string; with: Omit<WorkOrderQuery, "page" | "pageSize">; without: Omit<WorkOrderQuery, "page" | "pageSize"> };
const factors: Factor[] = [
  { name: "Material shortage", withLabel: "Short on material", withoutLabel: "Fully supplied", with: { materialShortageFlag: "true" }, without: { materialShortageFlag: "false" } },
  { name: "Equipment condition", withLabel: "Poor equipment", withoutLabel: "Good equipment", with: { assetCondition: "poor" }, without: { assetCondition: "good" } },
  { name: "Crew experience", withLabel: "Developing crew", withoutLabel: "Expert crew", with: { crewExperience: "developing" }, without: { crewExperience: "expert" } },
];
type FactorRow = { name: string; withLabel: string; withoutLabel: string; a: number; b: number; aNote: string; bNote: string };
async function rate(q: Omit<WorkOrderQuery, "page" | "pageSize">) { const [all, flagged] = await Promise.all([countWorkOrders(q), countWorkOrders({ ...q, significantCostOverrun: "true" })]); return { r: all ? flagged / all : 0, note: `${flagged.toLocaleString()} of ${all.toLocaleString()}` }; }

export default function AnalyticsPage() {
  const [summary, setSummary] = useState<WorkOrderSummaryResponse | null>(null);
  const [rows, setRows] = useState<FactorRow[] | null>(null);
  const [top, setTop] = useState<WorkOrderListItem[] | null>(null);
  const [subs, setSubs] = useState<SubcontractorSummaryItem[] | null>(null);
  useEffect(() => {
    getSubcontractorSummary().then(setSubs).catch(() => setSubs([]));
    getWorkOrderSummary().then(setSummary).catch(() => undefined);
    getWorkOrders({ page: 1, pageSize: 8, sortBy: "cost_variance_pct", sortOrder: "desc" }).then(r => setTop(r.items)).catch(() => undefined);
    Promise.all(factors.map(async f => { const [a, b] = await Promise.all([rate(f.with), rate(f.without)]); return { name: f.name, withLabel: f.withLabel, withoutLabel: f.withoutLabel, a: a.r, b: b.r, aNote: a.note, bNote: b.note }; }))
      .then(setRows).catch(() => undefined);
  }, []);
  return <Page>
    <PageHeader title="Analytics" description="How often jobs overrun, and how much to trust the model that predicts it."><SyntheticTag /></PageHeader>

    <Panel title="Model quality" aside="Tested on completed historical jobs" className="mb-6">
      <div className="grid gap-px overflow-hidden rounded-xl bg-line/70 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map(([name, value, note, bar]) => <div key={name} className="bg-panel p-4">
          <p className="text-sm text-muted">{name}</p>
          <p className="wider mt-1 text-3xl font-semibold tracking-tight text-fg">{value}</p>
          <div className="my-3 h-1.5 rounded-full bg-raised"><div className="h-full rounded-full bg-cyan" style={{ width: `${bar * 100}%` }} /></div>
          <p className="text-xs leading-5 text-faint">{note}</p>
        </div>)}
      </div>
      <p className="mt-4 text-sm text-muted">A logistic-regression model. Good enough to rank which jobs to look at first, not to promise a dollar figure. That&apos;s why every flag goes to a person.</p>
    </Panel>

    <div className="mb-6 grid gap-6 lg:grid-cols-2">
      <Panel title="What goes with an overrun" aside="Share of jobs flagged">
        {rows ? <ul className="space-y-5">{rows.map(r => <li key={r.name}>
          <div className="mb-2 flex items-baseline justify-between"><p className="font-medium text-fg">{r.name}</p><p className="text-sm text-muted"><span className="wide font-semibold text-ember">{(r.a / r.b).toFixed(1)}×</span> as likely</p></div>
          {[[r.withLabel, r.a, r.aNote, "bg-ember"], [r.withoutLabel, r.b, r.bNote, "bg-violet/60"]].map(([label, v, note, color]) => <div key={label as string} className="mb-1.5 grid grid-cols-[130px_1fr_44px] items-center gap-3 text-sm"><span className="text-muted">{label}</span><span className="h-2 rounded-full bg-raised" title={note as string}><span className={`block h-full rounded-full ${color}`} style={{ width: `${(v as number) * 100 / 0.5}%` }} /></span><span className="text-right text-fg">{((v as number) * 100).toFixed(0)}%</span></div>)}
        </li>)}</ul> : <div className="space-y-4">{factors.map(f => <Skeleton key={f.name} className="h-14 w-full" />)}</div>}
        <p className="mt-4 text-xs leading-5 text-faint">Bars run from 0 to 50%. Straight counts from the work-order table, not model weights.</p>
      </Panel>
      <Panel title="Portfolio cost" aside={summary ? `${summary.total_work_orders.toLocaleString()} jobs` : undefined}>
        {summary ? <dl className="grid grid-cols-2 gap-5">
          {[["Estimated", currencyShort(summary.total_estimated_cost), "text-fg"], ["Actual", currencyShort(summary.total_actual_cost), "text-fg"], ["Jobs flagged", `${summary.significant_overrun_count.toLocaleString()} (${pct(summary.significant_overrun_pct)})`, "text-ember"], ["Average variance", signedPct(summary.average_cost_variance_pct), Number(summary.average_cost_variance_pct) > 0 ? "text-ember" : "text-mint"]].map(([k, v, tone]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className={`wide mt-1 text-2xl font-semibold ${tone}`}>{v}</dd></div>)}
        </dl> : <Skeleton className="h-32 w-full" />}
        <p className="mt-5 text-xs leading-5 text-faint">The portfolio lands under estimate on average, which hides the jobs that blow up. That long tail is what AtlasOps is built to catch. Savings aren&apos;t claimed: no intervention outcomes are recorded yet.</p>
      </Panel>
    </div>

    <Panel title="Subcontractors" aside="Cost and overrun rate by trade partner" bodyClass="p-0" className="mb-6">
      {subs ? <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm">
        <thead><tr className="border-b border-line/70 text-left text-xs text-faint">{["Subcontractor", "Contract", "Jobs", "Cost", "Overrun rate", "Avg variance"].map((h, i) => <th key={h} scope="col" className={`px-5 py-2.5 font-medium ${i > 1 ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line/70">{subs.map(s => <tr key={s.subcontractor_id}>
          <td className="px-5 py-2.5"><span className="block font-medium text-fg">{s.subcontractor_name.replace(" (synthetic)", "")}</span><span className="text-xs text-muted">{s.trade}</span></td>
          <td className="px-5 py-2.5 text-muted">{humanize(s.contract_type)}</td>
          <td className="px-5 py-2.5 text-right text-fg">{s.work_order_count.toLocaleString()}</td>
          <td className="px-5 py-2.5 text-right text-fg">{currencyShort(s.subcontractor_cost)}</td>
          <td className="px-5 py-2.5 text-right"><span className="inline-flex items-center gap-2"><span className="h-1.5 w-16 rounded-full bg-raised"><span className="block h-full rounded-full bg-ember" style={{ width: `${Math.min(100, Number(s.overrun_rate) * 200)}%` }} /></span><span className={Number(s.overrun_rate) > 0.3 ? "text-ember" : "text-fg"}>{pct(s.overrun_rate, 0)}</span></span></td>
          <td className={`px-5 py-2.5 text-right ${Number(s.average_cost_variance_pct) > 0 ? "text-ember" : "text-mint"}`}>{signedPct(s.average_cost_variance_pct)}</td>
        </tr>)}</tbody>
      </table></div> : <div className="p-5"><Skeleton className="h-64 w-full" /></div>}
      <p className="px-5 py-3 text-xs leading-5 text-faint">Overrun bars run 0 to 50%. Counts jobs with subcontractor cost on record; names are synthetic.</p>
    </Panel>

    <Panel title="Largest overruns on record" bodyClass="p-0">
      <ul className="divide-y divide-line/70">{top ? top.map(r => <li key={r.work_order_id}><Link href={`/work-orders/${r.work_order_id}`} className="grid grid-cols-[110px_1fr_70px] items-center gap-4 px-5 py-3 text-sm hover:bg-raised/60 sm:grid-cols-[120px_1fr_1.2fr_80px]">
        <span className="font-semibold text-fg">{r.work_order_id}</span>
        <span className="hidden truncate text-muted sm:block">{humanize(r.work_type)} · {r.job_site_name ?? `${lower(r.asset_type)} scope`} · {humanize(r.status)}</span>
        <span className="h-2 rounded-full bg-raised"><span className="block h-full rounded-full bg-ember" style={{ width: `${Math.min(100, Number(r.cost_variance_pct) * 100)}%` }} /></span>
        <span className="text-right font-semibold text-ember">{signedPct(r.cost_variance_pct, 0)}</span>
      </Link></li>) : <li className="p-5"><Skeleton className="h-40 w-full" /></li>}</ul>
    </Panel>
  </Page>;
}
