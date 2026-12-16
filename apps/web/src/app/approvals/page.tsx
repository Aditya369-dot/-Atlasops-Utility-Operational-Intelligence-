"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { ActionCard } from "@/components/actions";
import { Icon, Page, PageHeader, Skeleton } from "@/components/app-shell";
import { getActionProposals, getWorkOrders } from "@/lib/api";
import type { ActionProposal } from "@/lib/types";
import { normalizeWorkOrderId } from "@/lib/format";
import { recentWorkOrders } from "@/lib/recent";

type Tab = "pending" | "approved" | "rejected" | "executed";
const tabs: [Tab, string][] = [["pending", "Waiting"], ["approved", "Approved"], ["rejected", "Rejected"], ["executed", "Executed"]];
const inTab = (a: ActionProposal, t: Tab) => (t === "executed" ? !!a.execution : !a.execution && a.status === t);

export default function ApprovalsPage() {
  const [actions, setActions] = useState<ActionProposal[] | null>(null);
  const [scanned, setScanned] = useState<string[]>([]);
  const [tab, setTab] = useState<Tab>("pending");
  const [lookup, setLookup] = useState("");
  const [lookupNote, setLookupNote] = useState<string | null>(null);
  const [topRisk, setTopRisk] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      let ids = recentWorkOrders();
      try {
        const active = await getWorkOrders({ page: 1, pageSize: 20, status: "in_progress", sortBy: "cost_variance_pct", sortOrder: "desc" });
        setTopRisk(active.items[0]?.work_order_id ?? null);
        ids = [...new Set([...ids, ...active.items.map(i => i.work_order_id)])];
      } catch { /* fall back to recently viewed only */ }
      setScanned(ids);
      const lists = await Promise.all(ids.map(id => getActionProposals(id).catch(() => [] as ActionProposal[])));
      setActions(lists.flat().sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at)));
    })();
  }, []);

  const onLookup = async (e: FormEvent) => {
    e.preventDefault();
    const id = normalizeWorkOrderId(lookup);
    if (!id) { setLookupNote("Enter a work-order number like 1776 or WO-001776."); return; }
    try {
      const found = await getActionProposals(id);
      setActions(cur => { const known = new Set((cur ?? []).map(a => a.action_id)); return [...found.filter(a => !known.has(a.action_id)), ...(cur ?? [])]; });
      setScanned(s => [...new Set([id, ...s])]);
      setLookupNote(found.length ? `Added ${found.length} action${found.length > 1 ? "s" : ""} from ${id}.` : `${id} has no actions yet.`);
    } catch { setLookupNote(`Couldn't load actions for ${id}. Try again.`); }
  };

  const shown = actions?.filter(a => inTab(a, tab)) ?? [];
  return <Page>
    <PageHeader title="Approvals" description="Every proposed action waits here for a second person. Approving records who decided and why. Execution is simulated and never reaches an outside system." />

    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div role="tablist" aria-label="Action status" className="scrollbar-none flex gap-1 overflow-x-auto rounded-xl border border-line bg-panel p-1">
        {tabs.map(([key, label]) => { const count = actions?.filter(a => inTab(a, key)).length; return <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={`min-h-10 shrink-0 rounded-lg px-4 text-sm font-medium ${tab === key ? "bg-raised text-fg" : "text-muted hover:text-fg"}`}>{label}{count !== undefined && <span className={`ml-2 rounded-full px-1.5 text-xs ${tab === key ? "bg-violet/20 text-violet" : "text-faint"}`}>{count}</span>}</button>; })}
      </div>
      <form onSubmit={onLookup} className="flex items-center gap-2 rounded-lg border border-line bg-panel px-3 focus-within:border-violet sm:w-72">
        <Icon name="search" className="h-4 w-4 text-faint" />
        <label htmlFor="lookup" className="sr-only">Add actions from a work order</label>
        <input id="lookup" value={lookup} onChange={e => { setLookup(e.target.value); setLookupNote(null); }} placeholder="Add a work order, e.g. 2649" className="min-h-10 w-full bg-transparent text-sm text-fg placeholder:text-faint focus:outline-none" />
      </form>
    </div>
    {lookupNote && <p className="-mt-2 mb-4 text-sm text-muted">{lookupNote}</p>}

    {actions === null ? <div className="grid gap-4 md:grid-cols-2">{[0, 1].map(i => <Skeleton key={i} className="h-48 w-full" />)}</div>
      : shown.length === 0 ? <div className="rounded-2xl border border-dashed border-line bg-panel/50 px-6 py-14 text-center">
        <p className="wide text-xl font-semibold text-fg">{tab === "pending" ? "Nothing is waiting for approval" : `No ${tabs.find(t => t[0] === tab)![1].toLowerCase()} actions yet`}</p>
        <p className="mx-auto mt-2 max-w-md text-muted">Actions start on a work order. Open a job that&apos;s over budget, propose an action, and it lands here for review.</p>
        {topRisk && <Link href={`/work-orders/${topRisk}`} className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-lg bg-violet px-4 text-sm font-semibold text-ink hover:bg-violet-hover">Open {topRisk}, the most over-budget active job</Link>}
      </div>
      : <div className="grid items-start gap-4 md:grid-cols-2">{shown.map(a => <ActionCard key={a.action_id} action={a} showWorkOrder onChange={next => setActions(cur => cur?.map(x => x.action_id === next.action_id ? next : x) ?? null)} />)}</div>}

    <p className="mt-6 text-xs text-faint">Checked {scanned.length || "…"} work orders: the 20 active jobs furthest over budget plus any you opened recently in this browser.</p>
  </Page>;
}
