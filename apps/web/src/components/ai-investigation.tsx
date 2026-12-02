"use client";

import { useEffect, useState } from "react";
import { getReadiness, runAIInvestigation } from "@/lib/api";
import type { AIInvestigationResponse } from "@/lib/types";
import { AIDisabled } from "./ai-disabled";
import { Pill, Skeleton } from "./app-shell";

export function AIInvestigation({ workOrderId, compact = false }: { workOrderId: string; compact?: boolean }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [result, setResult] = useState<AIInvestigationResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => { getReadiness().then(r => setEnabled(r.ai_configured && r.rag === "ok")).catch(() => setEnabled(false)); }, []);
  if (enabled === null) return <Skeleton className="h-32 w-full" />;
  if (!enabled) return <AIDisabled compact={compact} />;
  if (!workOrderId) return <p className="text-sm text-muted">Load a work order to run an investigation.</p>;
  const run = async () => { setBusy(true); setError(false); try { setResult(await runAIInvestigation(workOrderId)); } catch { setError(true); } finally { setBusy(false); } };
  if (!result) return <div className="rounded-xl border border-line p-5">
    <p className="font-semibold text-fg">Ask the AI why this job is over budget</p>
    <p className="mt-1 text-sm text-muted">It reads this work order and related documents and cites every claim. It runs only when you press the button.</p>
    <button onClick={run} disabled={busy} className="mt-3 min-h-10 rounded-lg bg-cyan px-4 text-sm font-semibold text-ink disabled:opacity-60">{busy ? "Investigating…" : "Run AI investigation"}</button>
    {error && <p role="alert" className="mt-2 text-sm text-ember">The investigation didn&apos;t finish. Try again in a minute.</p>}
  </div>;
  return <div className="space-y-3 text-sm">
    <p className="leading-6 text-fg">{result.summary}</p>
    {result.likely_drivers.map(d => <div key={d.name} className="rounded-lg border border-line p-3"><div className="flex justify-between gap-2"><p className="font-medium text-fg">{d.name}</p><Pill value={d.confidence}>{`${d.confidence} confidence`}</Pill></div><p className="mt-1 text-muted">{d.evidence}</p><p className="mt-2 text-xs text-cyan">{d.source_ids.join(", ")}</p></div>)}
    <p className="text-muted"><span className="font-medium text-fg">Uncertainty:</span> {result.uncertainty}</p>
  </div>;
}
