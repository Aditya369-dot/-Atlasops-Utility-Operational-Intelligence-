"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const primary = [
  ["Overview", "/", "grid"],
  ["Work Orders", "/work-orders", "list"],
  ["Investigations", "/investigations", "search"],
  ["Approvals", "/approvals", "check"],
  ["Analytics", "/analytics", "chart"],
  ["Evals", "/evals", "shield"],
] as const;

function Icon({ name }: { name: string }) {
  const paths: Record<string, ReactNode> = {
    grid: <><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /></>,
    list: <><path d="M8 6h13M8 12h13M8 18h13" /><path d="M3 6h.01M3 12h.01M3 18h.01" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    check: <><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></>,
    chart: <><path d="M3 3v18h18" /><path d="m7 16 4-5 4 3 5-8" /></>,
    shield: <><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" /><path d="m9 12 2 2 4-4" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3V2.8h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z" /></>,
  };
  return <svg viewBox="0 0 24 24" aria-hidden className="h-4 w-4 fill-none stroke-current stroke-2">{paths[name]}</svg>;
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return <div className="min-h-screen bg-[#f4f6f8] text-slate-900 lg:grid lg:grid-cols-[230px_minmax(0,1fr)]">
    <aside className="bg-[#0b1d33] text-slate-200 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
      <div className="border-b border-white/10 px-5 py-5"><p className="text-lg font-semibold tracking-tight text-white">AtlasOps</p><p className="mt-0.5 text-[11px] uppercase tracking-[0.16em] text-slate-400">Industrial Operations</p></div>
      <nav aria-label="Primary" className="flex gap-1 overflow-x-auto px-3 py-3 lg:flex-1 lg:flex-col">
        {primary.map(([label, href, icon]) => { const active = href === "/" ? pathname === "/" : pathname === href.split("#")[0]; return <Link key={label} href={href} className={`flex shrink-0 items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium ${active ? "bg-blue-600 text-white" : "text-slate-300 hover:bg-white/10 hover:text-white"}`}><Icon name={icon} />{label}</Link>; })}
      </nav>
      <div className="border-t border-white/10 p-3"><Link href="/settings" className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium ${pathname === "/settings" ? "bg-blue-600 text-white" : "text-slate-300 hover:bg-white/10 hover:text-white"}`}><Icon name="settings" />Settings</Link><div className="mt-3 rounded-lg border border-white/10 bg-white/5 p-3"><p className="flex items-center gap-2 text-xs font-semibold text-emerald-300"><span className="h-2 w-2 rounded-full bg-emerald-400"/>Operational</p><p className="mt-1 text-[10px] text-slate-400">Synthetic Data Demo</p></div></div>
    </aside>
    <div className="min-w-0">{children}<footer className="px-5 py-5 text-center text-xs text-slate-500">AtlasOps uses entirely synthetic operational data and does not contain employer or customer data.</footer></div>
  </div>;
}

export function PageHeader({ eyebrow, title, description, children }: { eyebrow?: string; title: string; description: string; children?: ReactNode }) {
  return <header className="border-b border-slate-200 bg-white px-5 py-4 xl:px-7"><div className="flex flex-wrap items-center justify-between gap-4"><div>{eyebrow && <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-blue-700">{eyebrow}</p>}<h1 className="text-xl font-semibold tracking-tight text-slate-950">{title}</h1><p className="mt-1 text-sm text-slate-500">{description}</p></div>{children}</div></header>;
}

export function Card({ title, eyebrow, children, className = "" }: { title: string; eyebrow?: string; children: ReactNode; className?: string }) {
  return <section className={`rounded-lg border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${className}`}><div className="border-b border-slate-100 px-4 py-3">{eyebrow && <p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-400">{eyebrow}</p>}<h2 className="text-sm font-semibold text-slate-900">{title}</h2></div><div className="p-4">{children}</div></section>;
}

export function StatusBadge({ value }: { value: string }) {
  const normalized = value.toLowerCase();
  const style = normalized === "high" || normalized === "urgent" || normalized === "rejected" ? "bg-red-100 text-red-700" : normalized === "medium" || normalized === "pending" ? "bg-amber-100 text-amber-700" : normalized === "approved" || normalized === "succeeded" || normalized === "low" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600";
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${style}`}>{value.replaceAll("_", " ")}</span>;
}
