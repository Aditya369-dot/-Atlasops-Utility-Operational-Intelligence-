"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ActionCard, ProposeAction } from "@/components/actions";
import { AIInvestigation } from "@/components/ai-investigation";
import { Icon, Page, Panel, Pill, Skeleton, SyntheticTag } from "@/components/app-shell";
import { RiskGauge, StackedBar, TrajectoryChart, earlyWarning } from "@/components/charts";
import { getActionProposals, getWorkOrderChangeOrders, getWorkOrderInvestigation, getWorkOrderRisk, getWorkOrderTracking } from "@/lib/api";
import type { ActionProposal, ActionType, ChangeOrder, WorkOrderInvestigationResponse, WorkOrderRiskResponse, WorkOrderTrackingResponse } from "@/lib/types";
import { currency, currencyShort, humanize, lower, shortDate, signedPct } from "@/lib/format";
import { rememberWorkOrder } from "@/lib/recent";
import { colors } from "@/lib/tokens";

type Tone = "concern" | "watch" | "ok";
type Signal = { name: string; value: string; detail: string; tone: Tone };
const toneStyle: Record<Tone, { dot: string; text: string; label: string }> = {
  concern: { dot: "bg-ember", text: "text-ember", label: "Concern" },
  watch: { dot: "bg-amber", text: "text-amber", label: "Watch" },
  ok: { dot: "bg-mint", text: "text-mint", label: "Normal" },
};

function signals(d: WorkOrderInvestigationResponse): Signal[] {
  const variance = Number(d.cost.cost_variance_pct);
  const committedOver = Number(d.cost.committed_cost) - Number(d.cost.estimated_cost);
  const laborPct = d.labor.labor_variance_pct === null ? null : Number(d.labor.labor_variance_pct);
  const s: Signal[] = [
    { name: "Cost so far vs estimate", value: signedPct(variance), detail: `${currency(d.cost.actual_cost)} spent against a ${currency(d.cost.estimated_cost)} estimate.`, tone: variance > 0.15 ? "concern" : variance > 0 ? "watch" : "ok" },
    { name: "Committed spend", value: committedOver > 0 ? `${currency(committedOver)} over` : "Within estimate", detail: `${currency(d.cost.committed_cost)} committed, including orders not yet invoiced.`, tone: committedOver > 0 ? "concern" : "ok" },
    { name: "Materials", value: d.materials.material_shortage_flag ? `${d.materials.shortage_line_count} of ${d.materials.material_line_count} lines short` : "No shortages", detail: d.materials.material_shortage_flag ? "Short material can stall crews on site and push up labor and equipment rental costs." : `${d.materials.material_line_count} material lines, all supplied.`, tone: d.materials.material_shortage_flag ? "concern" : "ok" },
    { name: "Crew hours", value: laborPct === null ? "No plan" : signedPct(laborPct), detail: `${Number(d.labor.actual_hours).toFixed(0)} hours booked against ${Number(d.labor.estimated_hours).toFixed(0)} planned.`, tone: laborPct !== null && laborPct > 0.15 ? "concern" : laborPct !== null && laborPct > 0.05 ? "watch" : "ok" },
    { name: "Crew experience", value: d.labor.experience_level ? humanize(d.labor.experience_level) : "Unknown", detail: `${d.labor.crew_name ?? "Unassigned crew"}.`, tone: d.labor.experience_level === "developing" ? "watch" : "ok" },
    { name: "Job site / equipment history", value: `Equipment in ${d.asset.condition} condition`, detail: `${d.location.job_site_name ? `${d.location.job_site_name}, ` : ""}${lower(d.asset.asset_type)} scope. Equipment ${d.asset.asset_age_years ?? "unknown"} years old, ${d.asset.failure_count} past breakdowns, ${d.asset.incident_count} site incidents, ${humanize(d.asset.criticality).toLowerCase()} schedule criticality.`, tone: d.asset.condition === "poor" || d.asset.failure_count > 2 ? "watch" : "ok" },
  ];
  if (d.subcontractor) s.push({ name: "Subcontractor", value: humanize(d.subcontractor.contract_type), detail: `${d.subcontractor.subcontractor_name}, ${lower(d.subcontractor.trade)}.`, tone: d.subcontractor.contract_type === "time_and_materials" ? "watch" : "ok" });
  if (d.change_orders && d.change_orders.change_order_count > 0) s.push({ name: "Change orders", value: `${currency(d.change_orders.approved_change_order_amount)} approved`, detail: `${d.change_orders.change_order_count} on record, ${d.change_orders.pending_change_order_count} pending. Budget revised to ${currency(d.change_orders.revised_budget)}.`, tone: d.change_orders.pending_change_order_count > 0 ? "watch" : "ok" });
  const order: Record<Tone, number> = { concern: 0, watch: 1, ok: 2 };
  return s.sort((a, b) => order[a.tone] - order[b.tone]);
}

function suggestAction(d: WorkOrderInvestigationResponse, r: WorkOrderRiskResponse | null): ActionType {
  if (r?.risk_band === "high" && d.work_order.priority === "urgent") return "supervisor_review";
  if (d.materials.material_shortage_flag) return "review_material_shortage";
  if (d.labor.labor_variance_pct !== null && Number(d.labor.labor_variance_pct) > 0.1) return "review_labor_booking";
  if (r?.risk_band === "high") return "supervisor_review";
  return "validate_estimate";
}

export default function WorkOrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const workOrderId = decodeURIComponent(id).toUpperCase();
  const [detail, setDetail] = useState<WorkOrderInvestigationResponse | null>(null);
  const [risk, setRisk] = useState<WorkOrderRiskResponse | null>(null);
  const [tracking, setTracking] = useState<WorkOrderTrackingResponse | null>(null);
  const [actions, setActions] = useState<ActionProposal[] | null>(null);
  const [changeOrders, setChangeOrders] = useState<ChangeOrder[] | null>(null);
  const [missing, setMissing] = useState(false);
  const [riskSettled, setRiskSettled] = useState(false);

  useEffect(() => {
    rememberWorkOrder(workOrderId);
    getWorkOrderInvestigation(workOrderId).then(setDetail).catch(() => setMissing(true));
    getWorkOrderRisk(workOrderId).then(setRisk).catch(() => undefined).finally(() => setRiskSettled(true));
    getWorkOrderTracking(workOrderId).then(setTracking).catch(() => setTracking({ work_order_id: workOrderId, points: [] }));
    getActionProposals(workOrderId).then(setActions).catch(() => setActions([]));
    getWorkOrderChangeOrders(workOrderId).then(setChangeOrders).catch(() => setChangeOrders([]));
  }, [workOrderId]);

  if (missing) return <Page><BackLink /><div className="rounded-2xl border border-line bg-panel p-10 text-center"><p className="wide text-xl font-semibold text-fg">{workOrderId} didn&apos;t load</p><p className="mt-2 text-muted">Check the ID, or open one from the work-order list.</p><Link href="/work-orders" className="mt-4 inline-flex min-h-10 items-center rounded-lg bg-violet px-4 text-sm font-semibold text-ink">Browse work orders</Link></div></Page>;

  const warn = tracking ? earlyWarning(tracking.points) : null;
  const latest = tracking?.points.at(-1);
  const weeks = warn?.leadDays !== undefined ? Math.round(warn.leadDays / 7) : undefined;
  const headline = !warn ? null
    : warn.flaggedAt && warn.crossedAt && (warn.leadDays ?? 0) > 0 ? `The model flagged this job ${weeks! >= 2 ? `${weeks} weeks` : `${warn.leadDays} days`} before spend passed the estimate.`
    : warn.flaggedAt && !warn.crossedAt ? `Flagged high risk at ${warn.flaggedPctComplete?.toFixed(0)}% complete. Spend hasn't passed the estimate yet.`
    : warn.crossedAt ? `Spend passed the estimate on ${shortDate(warn.crossedAt.snapshot_date)}.`
    : "Spend has stayed within the estimate so far.";
  const sigs = detail ? signals(detail) : null;
  const pending = actions?.filter(a => a.status === "pending").length ?? 0;

  return <Page>
    <BackLink />
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="wider text-3xl font-semibold tracking-tight text-fg sm:text-4xl">{workOrderId}</h1>
          {detail && <><Pill value={detail.work_order.status} /><Pill value={detail.work_order.priority}>{`${humanize(detail.work_order.priority)} priority`}</Pill></>}
        </div>
        {detail ? <p className="mt-2 text-[15px] text-muted">{humanize(detail.work_order.work_type)} · {lower(detail.asset.asset_type)} scope · {detail.project ? <Link href="/projects" className="text-fg/90 hover:text-violet">{detail.location.job_site_name ?? detail.project.project_name}</Link> : `Job site ${detail.location.job_site_name ?? detail.location.location_id}`} ({humanize(detail.location.region)}) · {detail.labor.crew_name ?? "No crew"}</p> : <Skeleton className="mt-3 h-5 w-80 max-w-full" />}
      </div>
      <SyntheticTag />
    </header>

    <div className="mb-6 grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
      <Panel title="Overrun risk" aside={risk ? `${risk.model.model_type} ${risk.model.model_version}` : undefined}>
        {risk ? <div className="flex flex-col items-center">
          <RiskGauge probability={risk.cost_overrun_probability} band={risk.risk_band} />
          <p className="mt-2 text-center text-sm leading-6 text-muted">Chance this job ends well over its estimate, scored from the latest snapshot.</p>
          {latest && <dl className="mt-4 grid w-full grid-cols-2 gap-3 border-t border-line/70 pt-4 text-sm">
            <div><dt className="text-xs text-faint">Complete</dt><dd className="wide text-lg font-semibold text-fg">{Number(latest.percent_complete).toFixed(0)}%</dd></div>
            <div><dt className="text-xs text-faint">Over by</dt><dd className={`wide text-lg font-semibold ${detail && Number(detail.cost.cost_variance_pct) > 0 ? "text-ember" : "text-mint"}`}>{detail ? signedPct(detail.cost.cost_variance_pct, 0) : "…"}</dd></div>
          </dl>}
        </div> : <div className="flex flex-col items-center gap-3"><Skeleton className="h-28 w-52" /><Skeleton className="h-4 w-44" /></div>}
      </Panel>
      <Panel title="Cost trajectory" aside={tracking ? `${tracking.points.length} snapshots` : undefined}>
        {headline ? <p className="wide mb-4 text-lg font-semibold leading-snug text-fg sm:text-xl">{headline}</p> : <Skeleton className="mb-4 h-6 w-3/4" />}
        {tracking ? <TrajectoryChart points={tracking.points} /> : <Skeleton className="h-[280px] w-full" />}
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
          <span className="flex items-center gap-2"><span className="h-0.5 w-4 bg-violet" />Spent to date</span>
          <span className="flex items-center gap-2"><span className="h-0 w-4 border-t-2 border-dashed border-cyan" />Committed</span>
          <span className="flex items-center gap-2"><span className="h-0 w-4 border-t-2 border-dashed border-fg/70" />Estimate</span>
          <span className="flex items-center gap-2"><span className="h-1.5 w-4 rounded-sm bg-[linear-gradient(90deg,#4ade9b,#f2b84b,#ff8f72)]" />Model risk at each snapshot</span>
        </div>
      </Panel>
    </div>

    <div className="mb-6 grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <Panel title="Why it's flagged" aside="Facts from the record">
        {sigs ? <ul className="divide-y divide-line">{sigs.map(s => <li key={s.name} className="grid grid-cols-[10px_1fr_auto] items-start gap-3 py-3 first:pt-0 last:pb-0">
          <span className={`mt-2 h-2 w-2 rounded-full ${toneStyle[s.tone].dot}`} title={toneStyle[s.tone].label} />
          <div className="min-w-0"><p className="font-medium text-fg">{s.name}</p><p className="mt-0.5 text-sm leading-5 text-muted">{s.detail}</p></div>
          <p className={`text-right text-sm font-semibold ${toneStyle[s.tone].text}`}>{s.value}</p>
        </li>)}</ul> : <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-11 w-full" />)}</div>}
        <p className="mt-4 text-xs leading-5 text-faint">These are the record&apos;s own numbers, shown next to the model score. They are not the model&apos;s internal weights.</p>
      </Panel>
      <div className="space-y-6">
        <Panel title="Where the money went">
          {detail ? <StackedBar parts={[
            { label: "Labor", value: Number(detail.cost.labor_cost), color: colors.violet },
            { label: "Subcontractor", value: Number(detail.cost.contractor_cost), color: colors.cyan },
            { label: "Equipment", value: Number(detail.cost.equipment_cost), color: colors.amber },
            { label: "Material", value: Number(detail.cost.material_cost), color: colors.ember },
            { label: "Other", value: Number(detail.cost.other_cost), color: colors.other },
          ]} /> : <Skeleton className="h-20 w-full" />}
        </Panel>
        <Panel title="Change orders" aside={detail?.change_orders ? `Budget ${currencyShort(detail.cost.estimated_cost)} → ${currencyShort(detail.change_orders.revised_budget)}` : undefined}>
          {changeOrders === null ? <Skeleton className="h-16 w-full" />
            : changeOrders.length === 0 ? <p className="text-sm text-muted">No change orders on this job.</p>
            : <ul className="divide-y divide-line/70">{changeOrders.map(c => <li key={c.change_order_id} className="grid grid-cols-[1fr_auto] gap-x-3 py-2.5 text-sm first:pt-0 last:pb-0">
              <span className="font-medium text-fg">{c.change_order_id} · {humanize(c.reason)}</span>
              <span className="text-right font-semibold text-fg">{currency(c.amount)}</span>
              <span className="text-muted">Submitted {shortDate(c.submitted_at)}{c.decided_at ? `, decided ${shortDate(c.decided_at)}` : ""}</span>
              <span className={`text-right ${c.status === "approved" ? "text-mint" : c.status === "pending" ? "text-amber" : "text-faint"}`}>{humanize(c.status)}</span>
            </li>)}</ul>}
          {detail?.project && <p className="mt-3 text-xs text-faint">Part of <Link href="/projects" className="text-violet hover:underline">{detail.project.project_name}</Link> ({detail.project.project_id}).</p>}
        </Panel>
        <Panel title="AI investigation"><AIInvestigation workOrderId={workOrderId} compact /></Panel>
      </div>
    </div>

    <Panel title="Actions and audit trail" aside={actions ? (pending ? `${pending} waiting for approval` : `${actions.length} on record`) : undefined}>
      <div className="grid gap-4 lg:grid-cols-2">
        {detail && riskSettled ? <ProposeAction key={suggestAction(detail, risk)} workOrderId={workOrderId} suggested={suggestAction(detail, risk)} onCreated={a => setActions(cur => [a, ...(cur ?? [])])} /> : <Skeleton className="h-56 w-full" />}
        <div className="space-y-3">
          {actions === null && <Skeleton className="h-40 w-full" />}
          {actions?.length === 0 && <div className="grid h-full min-h-40 place-items-center rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">No actions yet. Proposals you submit appear here with every review step.</div>}
          {actions?.map(a => <ActionCard key={a.action_id} action={a} onChange={next => setActions(cur => cur?.map(x => x.action_id === next.action_id ? next : x) ?? null)} />)}
        </div>
      </div>
    </Panel>
  </Page>;
}

function BackLink() {
  return <Link href="/work-orders" className="mb-4 inline-flex min-h-9 items-center gap-1.5 text-sm text-muted hover:text-fg"><Icon name="back" />All work orders</Link>;
}
