"use client";

import { useEffect, useState } from "react";
import { Card, PageHeader, StatusBadge } from "@/components/app-shell";
import { getReadiness } from "@/lib/api";
import type { ReadinessResponse } from "@/lib/types";

export default function SettingsPage(){const [ready,setReady]=useState<ReadinessResponse|null>(null);useEffect(()=>{getReadiness().then(setReady)},[]);return <main><PageHeader eyebrow="Configuration" title="System Readiness" description="Safe capability status; credentials and infrastructure details are never displayed."/><div className="max-w-3xl p-4 xl:p-6"><Card title="Runtime capabilities">{ready?<div className="grid gap-3 sm:grid-cols-2">{[["Core app",ready.core_app],["Database",ready.database],["ML model",ready.ml],["RAG",ready.rag],["AI",ready.ai_configured?"configured":"unavailable"]].map(([a,b])=><div key={a} className="flex items-center justify-between rounded-md bg-slate-50 p-3 text-sm"><span>{a}</span><StatusBadge value={b}/></div>)}</div>:<p className="text-sm text-slate-500">Readiness unavailable.</p>}<p className="mt-4 text-xs text-slate-400">Runtime configuration is managed through environment variables documented in README.md.</p></Card></div></main>}
