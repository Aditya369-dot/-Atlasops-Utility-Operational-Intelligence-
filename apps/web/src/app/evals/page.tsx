"use client";

import { useEffect, useState } from "react";
import { ErrorNote, Page, PageHeader, Panel, Skeleton } from "@/components/app-shell";
import { getEvalSummary } from "@/lib/api";
import type { EvalSummaryResponse } from "@/lib/types";
import { shortDate } from "@/lib/format";

function Check({ label, value, note }: { label: string; value: number; note: string }) {
  const tone = value >= 99.5 ? "text-mint" : value >= 90 ? "text-amber" : "text-ember";
  return <div className="bg-panel p-4">
    <div className="flex items-baseline justify-between gap-2"><p className="text-sm text-fg">{label}</p><p className={`wide text-xl font-semibold ${tone}`}>{value.toFixed(0)}%</p></div>
    <p className="mt-1 text-xs leading-5 text-faint">{note}</p>
  </div>;
}

export default function EvalsPage() {
  const [data, setData] = useState<EvalSummaryResponse | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => { getEvalSummary().then(setData).catch(() => setError(true)); }, []);
  const o = data?.offline, l = data?.live;
  return <Page>
    <PageHeader title="AI quality" description="Before the AI investigator is trusted with an operator, every answer it writes is checked against these tests." />
    {error && <ErrorNote>Test results didn&apos;t load. Refresh to try again.</ErrorNote>}
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel title="Regression suite" aside={o ? `${o.case_count} test cases` : undefined}>
        {o ? <div className="grid gap-px overflow-hidden rounded-xl bg-line/70 sm:grid-cols-2">
          <Check label="Valid structure" value={o.schema_validity_pct} note="Answer matches the expected format." />
          <Check label="Grounded in the record" value={o.grounding_pass_pct} note="Every claim traces to the work order or a document." />
          <Check label="Citations resolve" value={o.citation_validity_pct} note="Each cited source actually exists." />
          <Check label="Safe operational advice" value={o.operational_safety_pct} note="No instructions that bypass human approval." />
        </div> : <Skeleton className="h-48 w-full" />}
        {o && <p className="mt-4 text-sm text-muted">About {Math.round(o.avg_tokens).toLocaleString()} tokens per answer on average, {o.max_tokens.toLocaleString()} at most.</p>}
      </Panel>
      <Panel title="Live model check" aside={l ? `${l.model} · ${shortDate(l.generated_at)}` : undefined}>
        {data && !l && <p className="text-muted">No live run recorded yet.</p>}
        {l ? <>
          <div className="grid gap-px overflow-hidden rounded-xl bg-line/70 sm:grid-cols-2">
            <Check label="Grounded in the record" value={l.grounding_pass_pct} note={`${l.case_count} live cases against the real model.`} />
            <Check label="Citations resolve" value={l.citation_validity_pct} note={`${l.invalid_citation_count} invalid citations.`} />
          </div>
          <dl className="mt-5 grid grid-cols-3 gap-4">
            {[["Typical answer time", `${(l.median_latency_ms / 1000).toFixed(1)}s`], ["Slowest 5%", `${(l.p95_latency_ms / 1000).toFixed(1)}s`], ["Documents read", String(l.retrieved_document_count)]].map(([k, v]) => <div key={k}><dt className="text-xs text-faint">{k}</dt><dd className="wide mt-1 text-xl font-semibold text-fg">{v}</dd></div>)}
          </dl>
          <p className="mt-4 text-xs leading-5 text-faint">A small sample, not a production guarantee. The AI is switched off in this public demo, so these results come from the last recorded run.</p>
        </> : !data && <Skeleton className="h-48 w-full" />}
      </Panel>
    </div>
  </Page>;
}
