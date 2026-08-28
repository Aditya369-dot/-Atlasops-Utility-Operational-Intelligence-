"use client";

import { useEffect, useState } from "react";

import { PageHeader } from "@/components/app-shell";
import { getEvalSummary } from "@/lib/api";
import type { EvalSummaryResponse } from "@/lib/types";


const percent = (value: number) => `${value.toFixed(1)}%`;

export default function EvalsPage() {
  const [summary, setSummary] = useState<EvalSummaryResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    getEvalSummary().then(setSummary).catch(() => setFailed(true));
  }, []);

  const offlineMetrics = summary ? [
    ["Eval Cases", summary.offline.case_count.toLocaleString()],
    ["Grounding Pass", percent(summary.offline.grounding_pass_pct)],
    ["Citation Validity", percent(summary.offline.citation_validity_pct)],
    ["Safety Pass", percent(summary.offline.operational_safety_pct)],
    ["Average Tokens", summary.offline.avg_tokens.toLocaleString()],
    ["Maximum Tokens", summary.offline.max_tokens.toLocaleString()],
  ] : [];
  const liveMetrics = summary?.live ? [
    ["Live Cases", summary.live.case_count.toLocaleString()],
    ["Grounding Pass", percent(summary.live.grounding_pass_pct)],
    ["Citation Validity", percent(summary.live.citation_validity_pct)],
    ["Safety Pass", percent(summary.live.operational_safety_pct)],
    ["Average Tokens", summary.live.avg_tokens.toLocaleString()],
    ["Maximum Tokens", summary.live.max_tokens.toLocaleString()],
    ["Average Latency", `${summary.live.avg_latency_ms.toLocaleString()} ms`],
    ["p95 Latency", `${summary.live.p95_latency_ms.toLocaleString()} ms`],
    ["Model", summary.live.model],
  ] : [];

  return <main>
    <PageHeader eyebrow="Quality assurance" title="AI Evaluation Summary" description="Offline regression coverage and the latest validated live model baseline." />
    <div className="p-4 xl:p-6">
      {failed ? <p className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">Evaluation summary unavailable.</p> : !summary ? <p className="text-sm text-slate-500">Loading evaluation summary...</p> : <div className="space-y-8"><section><h2 className="text-lg font-semibold">Offline Regression Suite</h2><div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{offlineMetrics.map(([name, value]) => <Metric key={name} name={name} value={value} />)}</div><p className="mt-3 text-sm text-slate-500">Offline eval metrics use synthetic AtlasOps cases.</p><p className="mt-1 text-xs text-slate-400">Offline evaluator latency is not real AI request latency.</p></section><section><h2 className="text-lg font-semibold">Live Model Validation</h2>{summary.live ? <><div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{liveMetrics.map(([name, value]) => <Metric key={name} name={name} value={value} />)}</div><p className="mt-3 text-xs text-slate-400">Latency reflects the real end-to-end AI investigation path.</p></> : <p className="mt-3 rounded border border-slate-200 bg-white p-4 text-sm text-slate-500">Live evaluation results are not available.</p>}<p className="mt-3 text-sm text-slate-500">Live metrics reflect a small representative sample and are not production-scale guarantees.</p></section></div>}
    </div>
  </main>;
}

function Metric({ name, value }: { name: string; value: string }) {
  return <div className="rounded-lg border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">{name}</p><p className="mt-2 break-words text-2xl font-semibold">{value}</p></div>;
}
