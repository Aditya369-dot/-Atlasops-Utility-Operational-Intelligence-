"use client";

import Link from "next/link";
import { useState } from "react";
import { createActionProposal, decideActionProposal, executeActionProposal } from "@/lib/api";
import type { ActionProposal, ActionType } from "@/lib/types";
import { dateTime } from "@/lib/format";
import { Pill } from "./app-shell";

export const actionPresets: Record<ActionType, { title: string; description: string; executable: boolean }> = {
  supervisor_review: { title: "Escalate to superintendent", description: "Ask the site superintendent to review scope and spend before more cost is committed.", executable: true },
  review_material_shortage: { title: "Resolve material shortage", description: "Confirm the short material lines and source them before the crew is held up again.", executable: false },
  review_labor_booking: { title: "Check labor bookings", description: "Compare booked crew hours against the plan and correct any mis-booked time.", executable: false },
  validate_estimate: { title: "Re-validate the estimate", description: "Re-check the original estimate against actual scope and update the forecast.", executable: false },
};

type Step = { label: string; at?: string | null; who?: string | null; note?: string | null; tone: "violet" | "mint" | "ember" | "cyan" | "faint" };
function steps(a: ActionProposal): Step[] {
  const s: Step[] = [{ label: "Proposed", at: a.created_at, who: a.created_by, note: a.description, tone: "violet" }];
  if (a.status === "pending") s.push({ label: "Waiting for approval", tone: "faint" });
  if (a.status === "approved") s.push({ label: "Approved", at: a.reviewed_at, who: a.reviewed_by, note: a.review_comment, tone: "mint" });
  if (a.status === "rejected") s.push({ label: "Rejected", at: a.reviewed_at, who: a.reviewed_by, note: a.review_comment, tone: "ember" });
  if (a.execution) s.push({ label: a.execution.status === "succeeded" ? "Executed (simulated)" : `Execution ${a.execution.status}`, at: a.execution.completed_at ?? a.execution.started_at, who: a.execution.executed_by, note: a.execution.result_summary ?? a.execution.error_message, tone: a.execution.status === "failed" ? "ember" : "cyan" });
  return s;
}
const dot: Record<Step["tone"], string> = { violet: "bg-violet", mint: "bg-mint", ember: "bg-ember", cyan: "bg-cyan", faint: "border border-faint bg-transparent" };

export function ActionCard({ action, onChange, showWorkOrder = false }: { action: ActionProposal; onChange: (a: ActionProposal) => void; showWorkOrder?: boolean }) {
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (kind: "approve" | "reject" | "execute") => {
    setBusy(kind); setError(null);
    try {
      if (kind === "execute") { const execution = await executeActionProposal(action.action_id); onChange({ ...action, execution }); }
      else onChange(await decideActionProposal(action.action_id, kind, comment.trim() || undefined));
    } catch { setError(kind === "execute" ? "Execution didn't go through. Refresh and try again." : "The decision didn't save. Refresh to see the latest state, then try again."); }
    finally { setBusy(null); }
  };
  const executable = action.action_type === "supervisor_review";
  return <article className="rounded-xl border border-line bg-ink/40 p-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 className="font-semibold text-fg">{action.title}</h3>
        {showWorkOrder && <Link href={`/work-orders/${action.work_order_id}`} className="text-sm text-violet hover:underline">{action.work_order_id}</Link>}
      </div>
      <Pill value={action.execution ? action.execution.status : action.status}>{action.execution ? "Executed" : undefined}</Pill>
    </div>
    <ol className="mt-4 space-y-0">{steps(action).map((s, i, all) => <li key={s.label} className="relative grid grid-cols-[16px_1fr] gap-3 pb-4 last:pb-0">
      {i < all.length - 1 && <span className="absolute left-[7px] top-4 h-[calc(100%-8px)] w-px bg-line" />}
      <span className={`mt-1.5 h-[9px] w-[9px] justify-self-center rounded-full ${dot[s.tone]}`} />
      <div className="min-w-0 text-sm">
        <p className={s.tone === "faint" ? "text-muted" : "font-medium text-fg"}>{s.label}{s.at && <span className="ml-2 font-normal text-faint">{dateTime(s.at)}</span>}{s.who && <span className="font-normal text-faint"> by {s.who.replaceAll("_", " ")}</span>}</p>
        {s.note && <p className="mt-0.5 leading-5 text-muted">{s.note}</p>}
      </div>
    </li>)}</ol>
    {action.status === "pending" && <div className="mt-4 border-t border-line/70 pt-4">
      <label className="mb-1.5 block text-xs text-muted" htmlFor={`c-${action.action_id}`}>Review note (optional, saved to the audit trail)</label>
      <input id={`c-${action.action_id}`} value={comment} onChange={e => setComment(e.target.value)} placeholder="e.g. Approved, keep spend under $75k" className="mb-3 min-h-10 w-full rounded-lg border border-line bg-ink px-3 text-sm text-fg placeholder:text-faint focus:border-violet focus:outline-none" />
      <div className="flex gap-2">
        <button disabled={!!busy} onClick={() => run("approve")} className="min-h-10 flex-1 rounded-lg bg-mint px-4 text-sm font-semibold text-ink hover:brightness-110 disabled:opacity-60 sm:flex-none">{busy === "approve" ? "Approving…" : "Approve"}</button>
        <button disabled={!!busy} onClick={() => run("reject")} className="min-h-10 flex-1 rounded-lg border border-ember/50 px-4 text-sm font-semibold text-ember hover:bg-ember/10 disabled:opacity-60 sm:flex-none">{busy === "reject" ? "Rejecting…" : "Reject"}</button>
      </div>
    </div>}
    {action.status === "approved" && !action.execution && (executable
      ? <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line/70 pt-4"><button disabled={!!busy} onClick={() => run("execute")} className="min-h-10 rounded-lg bg-cyan px-4 text-sm font-semibold text-ink hover:brightness-110 disabled:opacity-60">{busy === "execute" ? "Running…" : "Run simulated execution"}</button><span className="text-xs text-faint">Simulated. Nothing is sent to SAP or any outside system.</span></div>
      : <p className="mt-4 border-t border-line/70 pt-4 text-xs text-faint">Approved for manual follow-up. Only supervisor escalations have a simulated execution step.</p>)}
    {error && <p role="alert" className="mt-3 text-sm text-ember">{error}</p>}
  </article>;
}

export function ProposeAction({ workOrderId, suggested, onCreated }: { workOrderId: string; suggested: ActionType; onCreated: (a: ActionProposal) => void }) {
  const [type, setType] = useState<ActionType>(suggested);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const preset = actionPresets[type];
  const submit = async () => {
    setBusy(true); setError(false);
    try { onCreated(await createActionProposal(workOrderId, { action_type: type, title: preset.title, description: preset.description, source: "analyst" })); }
    catch { setError(true); } finally { setBusy(false); }
  };
  return <div className="rounded-xl border border-dashed border-violet/40 bg-violet/[0.04] p-4">
    <p className="text-sm font-semibold text-fg">Propose an action</p>
    <p className="mt-1 text-sm text-muted">A proposal needs a second person to approve it before anything happens.</p>
    <div className="mt-3 grid gap-2 sm:grid-cols-2">{(Object.keys(actionPresets) as ActionType[]).map(key => <button key={key} type="button" onClick={() => setType(key)} aria-pressed={type === key} className={`min-h-11 rounded-lg border px-3 py-2 text-left text-sm transition-colors ${type === key ? "border-violet bg-violet/10 text-fg" : "border-line text-muted hover:border-violet/50 hover:text-fg"}`}>{actionPresets[key].title}{key === suggested && <span className="ml-2 text-xs text-cyan">Suggested</span>}</button>)}</div>
    <p className="mt-3 text-sm leading-5 text-muted">{preset.description}</p>
    <button onClick={submit} disabled={busy} className="mt-3 min-h-10 w-full rounded-lg bg-violet px-4 text-sm font-semibold text-ink hover:bg-violet-hover disabled:opacity-60 sm:w-auto">{busy ? "Submitting…" : "Submit for approval"}</button>
    {error && <p role="alert" className="mt-2 text-sm text-ember">The proposal didn&apos;t save. Check your connection and submit again.</p>}
  </div>;
}
