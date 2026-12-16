"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ButtonLink, ErrorNote, Icon, Page, Panel, Pill, Skeleton, SyntheticTag } from "@/components/app-shell";
import { BarList, RiskMeter, VarianceBar } from "@/components/charts";
import { countWorkOrders, getWorkOrderRisk, getWorkOrders, getWorkOrderSummary } from "@/lib/api";
import type { WorkOrderListItem, WorkOrderRiskResponse, WorkOrderSummaryResponse } from "@/lib/types";
import { currency, humanize, lower, pct, signedPct } from "@/lib/format";

const workTypes = ["change_order", "rework", "base_scope", "punch_list"] as const;

export default function OverviewPage() {
  const [summary, setSummary] = useState<WorkOrderSummaryResponse | null>(null);
  const [triage, setTriage] = useState<WorkOrderListItem[] | null>(null);
  const [risks, setRisks] = useState<Record<string, WorkOrderRiskResponse>>({});
  const [active, setActive] = useState<number | null>(null);
  const [byType, setByType] = useState<{ label: string; value: number; note: string }[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    getWorkOrderSummary().then(setSummary).catch(() => setError(true));
    countWorkOrders({ status: "in_progress" }).then(setActive).catch(() => undefined);
    getWorkOrders({ page: 1, pageSize: 8, status: "in_progress", significantCostOverrun: "true", sortBy: "cost_variance_pct", sortOrder: "desc" })
      .then(res => {
        setTriage(res.items);
        res.items.forEach(item => getWorkOrderRisk(item.work_order_id).then(r => setRisks(cur => ({ ...cur, [item.work_order_id]: r }))).catch(() => undefined));
      })
      .catch(() => setError(true));
    Promise.all(workTypes.map(async t => {
      const [all, flagged] = await Promise.all([countWorkOrders({ workType: t }), countWorkOrders({ workType: t, significantCostOverrun: "true" })]);
      return { label: humanize(t), value: all ? flagged / all : 0, note: `${flagged.toLocaleString()} of ${all.toLocaleString()}` };
    })).then(rows => setByType(rows.sort((a, b) => b.value - a.value))).catch(() => undefined);
  }, []);

  const overBy = triage?.reduce((s, i) => s + Number(i.cost_variance), 0) ?? 0;
  const scale = triage?.length ? Math.max(...triage.map(i => Math.max(Number(i.estimated_cost), Number(i.actual_cost)))) * 1.04 : 1;

  return <Page>
    {error && <ErrorNote>Some numbers didn&apos;t load from the AtlasOps API. Refresh the page to try again.</ErrorNote>}
    <section className="mb-8">
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-muted"><span>Construction job costs · cost-overrun early warning</span><SyntheticTag /></div>
      {triage
        ? <h1 className="wider max-w-5xl text-balance text-[32px] font-semibold leading-[1.05] tracking-tight text-fg sm:text-5xl">{triage.length} active {triage.length === 1 ? "job is" : "jobs are"} running over budget</h1>
        : <Skeleton className="h-12 w-full max-w-2xl" />}
      <p className="mt-3 max-w-2xl text-[17px] leading-7 text-muted">{triage ? <><span className="font-semibold text-ember">{currency(overBy)}</span> over estimate so far across in-progress work. Ranked by how far each job is over.</> : "Checking in-progress work orders…"}</p>
    </section>

    <Panel title="Needs attention" aside={active !== null ? `${triage?.length ?? "…"} of ${active} in-progress jobs flagged` : undefined} bodyClass="p-0" className="mb-6 border-violet/30 shadow-[0_0_0_1px_rgba(168,152,255,0.10),0_24px_60px_-30px_rgba(168,152,255,0.45)]">
      <div className="hidden grid-cols-[1.3fr_1.6fr_90px_120px_28px] gap-6 border-b border-line px-5 py-2.5 text-xs text-faint md:grid">
        <span>Work order</span><span>Spend against estimate</span><span className="text-right">Over by</span><span>Overrun risk</span><span />
      </div>
      <ul className="divide-y divide-line">
        {!triage && Array.from({ length: 5 }).map((_, i) => <li key={i} className="px-5 py-4"><Skeleton className="h-10 w-full" /></li>)}
        {triage?.length === 0 && <li className="px-5 py-10 text-center text-muted">No in-progress work orders are over budget right now.</li>}
        {triage?.map((item, i) => {
          const risk = risks[item.work_order_id];
          return <li key={item.work_order_id}>
            <Link href={`/work-orders/${item.work_order_id}`} className="group grid gap-3 px-5 py-4 transition-colors hover:bg-raised/60 md:grid-cols-[1.3fr_1.6fr_90px_120px_28px] md:items-center md:gap-6">
              <div className="min-w-0">
                <div className="flex items-center gap-2"><span className="font-semibold text-fg">{item.work_order_id}</span>{(item.priority === "urgent" || item.priority === "high") && <Pill value={item.priority} />}{i === 0 && <span className="text-xs text-violet">Start here</span>}</div>
                <p className="mt-0.5 truncate text-sm text-muted">{humanize(item.work_type)} · {item.job_site_name ?? `${lower(item.asset_type)} scope`} · {item.crew_name}</p>
              </div>
              <div>
                <VarianceBar estimate={Number(item.estimated_cost)} actual={Number(item.actual_cost)} scale={scale} />
                <p className="mt-1.5 text-xs text-faint">{currency(item.actual_cost)} spent of {currency(item.estimated_cost)} estimate</p>
              </div>
              <div className="flex items-center justify-between md:block md:text-right"><span className="text-xs text-faint md:hidden">Over by</span><span className="wide text-lg font-semibold text-ember">{signedPct(item.cost_variance_pct, 0)}</span></div>
              <div className="flex items-center justify-between md:block"><span className="text-xs text-faint md:hidden">Overrun risk</span><RiskMeter probability={risk?.cost_overrun_probability} band={risk?.risk_band} /></div>
              <Icon name="arrow" className="hidden h-5 w-5 text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-violet md:block" />
            </Link>
          </li>;
        })}
      </ul>
    </Panel>

    <section aria-label="Portfolio at a glance" className="mb-6 grid grid-cols-2 overflow-hidden rounded-2xl border border-line bg-panel sm:grid-cols-3 lg:grid-cols-5">
      {[
        ["Work orders tracked", summary?.total_work_orders.toLocaleString(), "Across all job sites"],
        ["In progress", active?.toLocaleString(), "Being worked now"],
        ["Jobs flagged for overrun", summary?.significant_overrun_count.toLocaleString(), summary ? `${pct(summary.significant_overrun_pct)} of all jobs, all time` : undefined],
        ["Average cost variance", summary ? signedPct(summary.average_cost_variance_pct) : undefined, "Negative means under estimate"],
        ["Model ranking quality", "0.748", "ROC-AUC on completed jobs"],
      ].map(([label, value, note]) => <div key={label} className="border-b border-r border-line p-4 sm:p-5">
        <p className="text-xs text-muted">{label}</p>
        {value ? <p className="wide mt-1.5 text-2xl font-semibold tracking-tight text-fg">{value}</p> : <Skeleton className="mt-2 h-7 w-20" />}
        <p className="mt-1 text-xs text-faint">{note ?? "\u00a0"}</p>
      </div>)}
    </section>

    <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
      <Panel title="Where overruns happen" aside="Share of jobs flagged, by work type">
        {byType ? <BarList rows={byType} /> : <div className="space-y-4">{workTypes.map(t => <Skeleton key={t} className="h-8 w-full" />)}</div>}
        <p className="mt-4 text-xs leading-5 text-faint">A job is flagged when final cost lands well above its estimate. Counts come straight from the work-order table.</p>
      </Panel>
      <Panel title="How a flagged job gets handled">
        <ol className="space-y-4">
          {[
            ["Detect", "The risk model scores every open job from its cost, crew, equipment and material history.", "text-cyan"],
            ["Explain", "The work-order page shows the cost curve, when the model raised the flag, and the facts behind it.", "text-cyan"],
            ["Propose", "A project manager proposes one of four actions, like escalating to the superintendent.", "text-violet"],
            ["Approve", "A second person approves or rejects it. Every step lands in an audit trail, and execution is simulated.", "text-mint"],
          ].map(([step, text, tone], i) => <li key={step} className="grid grid-cols-[28px_1fr] gap-3">
            <span className={`wide grid h-7 w-7 place-items-center rounded-full border border-line text-sm font-semibold ${tone}`}>{i + 1}</span>
            <div><p className="font-semibold text-fg">{step}</p><p className="mt-0.5 text-sm leading-6 text-muted">{text}</p></div>
          </li>)}
        </ol>
        <div className="mt-5 flex flex-wrap gap-2">{triage?.[0] && <ButtonLink href={`/work-orders/${triage[0].work_order_id}`}>Open {triage[0].work_order_id}</ButtonLink>}<ButtonLink href="/approvals" variant="ghost">View approvals</ButtonLink></div>
      </Panel>
    </div>
  </Page>;
}
