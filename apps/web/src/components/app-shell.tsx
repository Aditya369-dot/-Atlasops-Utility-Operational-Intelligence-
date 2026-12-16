"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { getReadiness } from "@/lib/api";
import type { ReadinessResponse } from "@/lib/types";
import { colors } from "@/lib/tokens";

const nav = [
  ["Overview", "/", "pulse"],
  ["Projects", "/projects", "sheet"],
  ["Work orders", "/work-orders", "list"],
  ["Approvals", "/approvals", "check"],
  ["Analytics", "/analytics", "chart"],
  ["AI investigation", "/investigations", "spark"],
  ["AI quality", "/evals", "shield"],
  ["Business brain", "/brain", "brain"],
] as const;

export function Icon({ name, className = "h-4 w-4" }: { name: string; className?: string }) {
  const paths: Record<string, ReactNode> = {
    pulse: <path d="M3 12h4l2.5-6 4 12 2.5-6H21" />,
    list: <><path d="M9 6h12M9 12h12M9 18h12" /><circle cx="4.5" cy="6" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="18" r="1" /></>,
    check: <><path d="m8 12 3 3 5-6" /><rect x="3" y="3" width="18" height="18" rx="5" /></>,
    chart: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>,
    spark: <><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" /></>,
    shield: <><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" /><path d="m9 12 2 2 4-4" /></>,
    status: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    arrow: <path d="M5 12h14m-5-5 5 5-5 5" />,
    back: <path d="M19 12H5m5 5-5-5 5-5" />,
    lock: <><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    x: <path d="M6 6l12 12M18 6 6 18" />,
    brain: <><circle cx="6" cy="7" r="2" /><circle cx="18" cy="6" r="2" /><circle cx="12" cy="13" r="2.5" /><circle cx="6" cy="19" r="2" /><circle cx="18" cy="18" r="2" /><path d="m7.6 8.3 2.6 2.9M16.4 7.4l-2.6 3.6M7.7 17.8l2.6-2.9M16.4 16.8l-2.4-2.2" /></>,
    plus: <path d="M12 5v14M5 12h14" />,
    sheet: <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M4 9h16M4 15h16M10 3v18" /></>,
    doc: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></>,
    reset: <><path d="M4 12a8 8 0 1 0 2.4-5.7" /><path d="M4 4v4h4" /></>,
  };
  return <svg viewBox="0 0 24 24" aria-hidden className={`${className} fill-none stroke-current stroke-[1.8] [stroke-linecap:round] [stroke-linejoin:round]`}>{paths[name]}</svg>;
}

function Logo() {
  return <Link href="/" className="flex items-center gap-2.5" aria-label="AtlasOps overview">
    <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden>
      <rect width="32" height="32" rx="9" fill={colors.raised} />
      <path d="M8 23 16 8l8 15" fill="none" stroke={colors.violet} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M11.5 18h9" stroke={colors.cyan} strokeWidth="2.4" strokeLinecap="round" />
    </svg>
    <span className="wide text-[17px] font-semibold tracking-tight text-fg">AtlasOps</span>
  </Link>;
}

function SystemStatus({ ready }: { ready: ReadinessResponse | null }) {
  const rows: [string, boolean | null, string][] = ready
    ? [["Database", ready.database === "ok", ready.database === "ok" ? "Live" : "Down"], ["Risk model", ready.ml === "ok", ready.ml === "ok" ? "Live" : "Down"], ["AI assistant", ready.ai_configured, ready.ai_configured ? "On" : "Off in demo"]]
    : [["Database", null, "…"], ["Risk model", null, "…"], ["AI assistant", null, "…"]];
  return <Link href="/settings" className="block rounded-xl border border-line bg-panel/70 p-3 text-xs hover:border-violet/50">
    <p className="mb-2 font-semibold text-fg">System status</p>
    <ul className="space-y-1.5">{rows.map(([name, ok, text]) => <li key={name} className="flex items-center justify-between text-muted"><span className="flex items-center gap-2"><span className={`h-1.5 w-1.5 rounded-full ${ok === null ? "bg-faint" : ok ? "bg-mint" : "bg-amber"}`} />{name}</span><span className={ok ? "text-fg/80" : ""}>{text}</span></li>)}</ul>
  </Link>;
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [ready, setReady] = useState<ReadinessResponse | null>(null);
  useEffect(() => { getReadiness().then(setReady).catch(() => undefined); }, []);
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));
  return <div className="min-h-screen lg:grid lg:grid-cols-[236px_minmax(0,1fr)]">
    <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-violet focus:px-3 focus:py-2 focus:text-ink">Skip to content</a>
    <aside className="sticky top-0 z-30 border-b border-line bg-ink/90 backdrop-blur lg:flex lg:h-screen lg:flex-col lg:border-b-0 lg:border-r">
      <div className="flex items-center justify-between px-4 py-3 lg:px-5 lg:py-6">
        <Logo />
        <SyntheticTag className="lg:hidden" />
      </div>
      <nav aria-label="Primary" className="scrollbar-none flex gap-1 overflow-x-auto px-3 pb-2 lg:flex-1 lg:flex-col lg:px-3 lg:pb-0">
        {nav.map(([label, href, icon]) => {
          const active = isActive(href);
          return <Link key={href} href={href} aria-current={active ? "page" : undefined} className={`relative flex min-h-10 shrink-0 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors ${active ? "bg-raised text-fg" : "text-muted hover:bg-panel hover:text-fg"}`}>
            {active && <span className="absolute left-0 top-2 hidden h-6 w-[3px] rounded-r bg-violet lg:block" />}
            <Icon name={icon} className={`h-4 w-4 ${active ? "text-violet" : ""}`} />{label}
          </Link>;
        })}
      </nav>
      <div className="hidden space-y-3 p-4 lg:block">
        <SystemStatus ready={ready} />
        <p className="px-1 text-[11px] leading-4 text-faint">All job sites, work orders, crews and costs here are synthetic. No customer or employer data.</p>
      </div>
    </aside>
    <div id="main" className="min-w-0">
      {children}
      <footer className="mx-auto max-w-[1240px] px-4 pb-8 pt-4 text-xs text-faint sm:px-6 lg:px-8">AtlasOps demo · synthetic construction job data · actions are simulated and never write to an outside system.</footer>
    </div>
  </div>;
}

/** "Synthetic data" label. The mobile header always shows one, so page-level copies hide below lg by default. */
export function SyntheticTag({ className = "hidden lg:inline-block" }: { className?: string }) {
  return <span className={className}><span className="inline-flex items-center gap-1.5 rounded-full border border-cyan/30 bg-cyan/10 px-2.5 py-1 text-[11px] font-medium text-cyan"><span className="h-1.5 w-1.5 rounded-full bg-cyan" />Synthetic data</span></span>;
}

export function Page({ children }: { children: ReactNode }) {
  return <main className="mx-auto max-w-[1240px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>;
}

export function PageHeader({ title, description, children, kicker }: { title: ReactNode; description?: ReactNode; children?: ReactNode; kicker?: ReactNode }) {
  return <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
    <div className="max-w-3xl">
      {kicker && <div className="mb-2 text-sm text-muted">{kicker}</div>}
      <h1 className="wide text-2xl font-semibold tracking-tight text-fg sm:text-[28px]">{title}</h1>
      {description && <p className="mt-2 text-[15px] leading-6 text-muted">{description}</p>}
    </div>
    {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
  </header>;
}

export function Panel({ title, aside, children, className = "", bodyClass = "p-5" }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return <section className={`rounded-2xl border border-line bg-panel ${className}`}>
    {title && <div className="flex items-center justify-between gap-3 border-b border-line/70 px-5 py-3.5"><h2 className="text-[15px] font-semibold text-fg">{title}</h2>{aside && <div className="text-xs text-muted">{aside}</div>}</div>}
    <div className={bodyClass}>{children}</div>
  </section>;
}

const pillTone: Record<string, string> = {
  high: "border-ember/40 bg-ember/10 text-ember", urgent: "border-ember/40 bg-ember/10 text-ember", rejected: "border-ember/40 bg-ember/10 text-ember", failed: "border-ember/40 bg-ember/10 text-ember",
  medium: "border-amber/40 bg-amber/10 text-amber", pending: "border-amber/40 bg-amber/10 text-amber",
  low: "border-mint/40 bg-mint/10 text-mint", approved: "border-mint/40 bg-mint/10 text-mint", succeeded: "border-mint/40 bg-mint/10 text-mint", ok: "border-mint/40 bg-mint/10 text-mint", available: "border-mint/40 bg-mint/10 text-mint",
  in_progress: "border-violet/40 bg-violet/10 text-violet", scheduled: "border-cyan/30 bg-cyan/10 text-cyan",
};
export function Pill({ value, children }: { value: string; children?: ReactNode }) {
  const tone = pillTone[value.toLowerCase()] ?? "border-line bg-raised text-muted";
  const text = value.replaceAll("_", " ");
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${tone}`}>{children ?? text.charAt(0).toUpperCase() + text.slice(1)}</span>;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`skeleton ${className}`} />;
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return <p role="alert" className="mb-4 rounded-xl border border-ember/30 bg-ember/10 px-4 py-3 text-sm text-fg">{children}</p>;
}

export function ButtonLink({ href, children, variant = "primary" }: { href: string; children: ReactNode; variant?: "primary" | "ghost" }) {
  return <Link href={href} className={variant === "primary" ? "inline-flex min-h-10 items-center gap-2 rounded-lg bg-violet px-4 text-sm font-semibold text-ink hover:bg-violet-hover" : "inline-flex min-h-10 items-center gap-2 rounded-lg border border-line px-4 text-sm font-medium text-fg hover:border-violet/60"}>{children}</Link>;
}
