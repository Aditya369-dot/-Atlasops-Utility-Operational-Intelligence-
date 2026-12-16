"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { AIInvestigation } from "@/components/ai-investigation";
import { Icon, Page, PageHeader, Panel, Pill, Skeleton } from "@/components/app-shell";
import { RiskMeter } from "@/components/charts";
import { getWorkOrderInvestigation, getWorkOrderRisk } from "@/lib/api";
import type { WorkOrderInvestigationResponse, WorkOrderRiskResponse } from "@/lib/types";
import { currency, humanize, lower, normalizeWorkOrderId, signedPct } from "@/lib/format";

export default function InvestigationsPage() {
  const [input, setInput] = useState("1776");
  const [id, setId] = useState<string | null>(null);
  const [detail, setDetail] = useState<WorkOrderInvestigationResponse | null>(null);
  const [risk, setRisk] = useState<WorkOrderRiskResponse | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const load = async (e?: FormEvent) => {
    e?.preventDefault();
    const wo = normalizeWorkOrderId(input);
    if (!wo) { setState("error"); return; }
    setState("loading"); setDetail(null); setRisk(null); setId(wo);
    try { const [d, r] = await Promise.all([getWorkOrderInvestigation(wo), getWorkOrderRisk(wo)]); setDetail(d); setRisk(r); setState("idle"); } catch { setState("error"); }
  };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- load the suggested job once on arrival
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <Page>
    <PageHeader title="AI investigation" description="Ask why a job is over budget and get a short answer where every claim cites the record or a site document." />
    <div className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <Panel title="Pick a work order">
        <form onSubmit={load} className="flex gap-2">
          <label htmlFor="wo" className="sr-only">Work order number</label>
          <input id="wo" value={input} onChange={e => setInput(e.target.value)} placeholder="e.g. 1776 or WO-001776" className="min-h-10 w-full rounded-lg border border-line bg-ink px-3 text-sm text-fg placeholder:text-faint focus:border-violet focus:outline-none" />
          <button className="min-h-10 shrink-0 rounded-lg bg-violet px-4 text-sm font-semibold text-ink hover:bg-violet-hover">Load</button>
        </form>
        {state === "error" && <p role="alert" className="mt-3 text-sm text-ember">{id ? `${id} didn't load. Check the number and try again.` : "Enter a work-order number like 1776."}</p>}
        {state === "loading" && <Skeleton className="mt-4 h-32 w-full" />}
        {detail && <div className="mt-5 space-y-4">
          <div className="flex items-center justify-between gap-2"><Link href={`/work-orders/${detail.work_order.work_order_id}`} className="wide text-xl font-semibold text-fg hover:text-violet">{detail.work_order.work_order_id}</Link><Pill value={detail.work_order.status} /></div>
          <p className="text-sm text-muted">{humanize(detail.work_order.work_type)} · {lower(detail.asset.asset_type)} scope · {detail.location.job_site_name ?? `Job site ${detail.location.location_id}`} ({humanize(detail.location.region)})</p>
          <dl className="grid grid-cols-3 gap-3 border-t border-line/70 pt-4 text-sm">
            <div><dt className="text-xs text-faint">Spent</dt><dd className="font-semibold text-fg">{currency(detail.cost.actual_cost)}</dd></div>
            <div><dt className="text-xs text-faint">Over by</dt><dd className={`font-semibold ${Number(detail.cost.cost_variance_pct) > 0 ? "text-ember" : "text-mint"}`}>{signedPct(detail.cost.cost_variance_pct)}</dd></div>
            <div><dt className="text-xs text-faint">Overrun risk</dt><dd>{risk ? <RiskMeter probability={risk.cost_overrun_probability} band={risk.risk_band} /> : "…"}</dd></div>
          </dl>
          <Link href={`/work-orders/${detail.work_order.work_order_id}`} className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-violet hover:underline">Open full work order<Icon name="arrow" /></Link>
        </div>}
        {!detail && state === "idle" && <p className="mt-4 text-sm text-muted">Load a job to see its numbers next to the AI answer. Try 1776, a structural-steel change order running well over budget.</p>}
      </Panel>
      <Panel title="AI answer">{id && detail ? <AIInvestigation workOrderId={id} /> : <AIInvestigationIdle />}</Panel>
    </div>
  </Page>;
}

function AIInvestigationIdle() { return <AIInvestigation workOrderId="" />; }
