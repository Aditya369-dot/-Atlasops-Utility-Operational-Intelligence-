"use client";

import { useEffect, useState } from "react";
import { Page, PageHeader, Panel, Pill, Skeleton } from "@/components/app-shell";
import { getReadiness } from "@/lib/api";
import type { ReadinessResponse } from "@/lib/types";

export default function SettingsPage() {
  const [ready, setReady] = useState<ReadinessResponse | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => { getReadiness().then(setReady).catch(() => setError(true)); }, []);
  const rows: [string, string, boolean, string][] = ready ? [
    ["Application", "Serves the API and this interface.", ready.core_app === "available", ready.core_app === "available" ? "Running" : "Unavailable"],
    ["Database", "Postgres with 5,000 synthetic work orders and their snapshots.", ready.database === "ok", ready.database === "ok" ? "Connected" : "Unavailable"],
    ["Risk model", "Scores each job's chance of a significant overrun.", ready.ml === "ok", ready.ml === "ok" ? "Loaded" : "Unavailable"],
    ["Document search", "Finds site notes and procedures for the AI investigator.", ready.rag === "ok", ready.rag === "ok" ? "Ready" : "Off in demo"],
    ["AI investigator", "Writes cited explanations on request.", ready.ai_configured, ready.ai_configured ? "Configured" : "Off in demo"],
  ] : [];
  return <Page>
    <PageHeader title="System status" description="What's running behind this demo. Credentials and infrastructure details are never shown here." />
    <Panel title="Components" aside={ready ? (ready.status === "ready" ? "Everything is running" : "Running with AI switched off") : undefined} className="max-w-3xl" bodyClass="p-0">
      {error && <p className="p-5 text-ember">Status didn&apos;t load. The API may be waking up; refresh in a few seconds.</p>}
      {!ready && !error && <div className="space-y-3 p-5">{[0, 1, 2, 3, 4].map(i => <Skeleton key={i} className="h-10 w-full" />)}</div>}
      <ul className="divide-y divide-line/70">{rows.map(([name, note, ok, text]) => <li key={name} className="flex items-center justify-between gap-4 px-5 py-4"><div><p className="font-medium text-fg">{name}</p><p className="text-sm text-muted">{note}</p></div><Pill value={ok ? "ok" : "pending"}>{text}</Pill></li>)}</ul>
    </Panel>
  </Page>;
}
