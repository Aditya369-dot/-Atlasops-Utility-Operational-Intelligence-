"use client";

import { useEffect, useRef, useState } from "react";
import type { WorkOrderTrackingPoint } from "@/lib/types";
import { bandColor, bandLabel, currencyShort, shortDate, type Band } from "@/lib/format";
import { colors } from "@/lib/tokens";

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

export function bandFor(probability: number): Band { return probability < 0.35 ? "low" : probability < 0.65 ? "medium" : "high"; }

/** Compact horizontal risk meter for lists. */
export function RiskMeter({ probability, band }: { probability?: number; band?: Band }) {
  if (probability === undefined) return <div className="flex items-center gap-2"><div className="skeleton h-1.5 w-16" /><span className="w-9 text-xs text-faint">…</span></div>;
  const b = band ?? bandFor(probability);
  return <div className="flex items-center gap-2" title={`${bandLabel[b]}: ${(probability * 100).toFixed(0)}% chance of a significant overrun`}>
    <div className="relative h-1.5 w-16 overflow-hidden rounded-full bg-raised"><div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${probability * 100}%`, background: bandColor[b] }} /></div>
    <span className="w-9 text-right text-sm font-semibold" style={{ color: bandColor[b] }}>{(probability * 100).toFixed(0)}%</span>
  </div>;
}

/** Semicircle gauge for the model's overrun probability. */
export function RiskGauge({ probability, band, size = 220 }: { probability: number; band: Band; size?: number }) {
  const r = 84, cx = 100, cy = 100, len = Math.PI * r;
  const color = bandColor[band];
  const tick = (p: number) => { const a = Math.PI * (1 - p); return [cx + Math.cos(a) * (r + 12), cy - Math.sin(a) * (r + 12)]; };
  return <svg viewBox="0 0 200 118" width={size} className="max-w-full" role="img" aria-label={`${(probability * 100).toFixed(0)}% chance of significant cost overrun, ${bandLabel[band]}`}>
    <defs><filter id="glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter></defs>
    <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`} fill="none" stroke={colors.line} strokeWidth="12" strokeLinecap="round" />
    {[0.35, 0.65].map(p => { const [x, y] = tick(p); return <circle key={p} cx={x} cy={y} r="1.6" fill={colors.faint} />; })}
    <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`} fill="none" stroke={color} strokeWidth="12" strokeLinecap="round" strokeDasharray={`${len * probability} ${len}`} filter="url(#glow)" />
    <text x={cx} y={cy - 18} textAnchor="middle" className="wider" fontSize="40" fontWeight="650" fill={colors.fg}>{(probability * 100).toFixed(0)}<tspan fontSize="20" fill={colors.muted}>%</tspan></text>
    <text x={cx} y={cy + 4} textAnchor="middle" fontSize="12" fill={color} fontWeight="600">{bandLabel[band]}</text>
  </svg>;
}

/** Estimate vs actual bar; the overrun portion is drawn in ember. */
export function VarianceBar({ estimate, actual, scale }: { estimate: number; actual: number; scale?: number }) {
  const max = scale ?? Math.max(estimate, actual) * 1.05;
  const e = (estimate / max) * 100, a = (actual / max) * 100;
  return <div className="relative h-2.5 w-full rounded-full bg-raised" aria-hidden>
    <div className="absolute inset-y-0 left-0 rounded-full bg-violet/70" style={{ width: `${Math.min(a, e)}%` }} />
    {a > e && <div className="absolute inset-y-0 rounded-r-full bg-ember" style={{ left: `${e}%`, width: `${a - e}%` }} />}
    <div className="absolute -inset-y-1 w-0.5 rounded bg-fg" style={{ left: `calc(${e}% - 1px)` }} title="Estimate" />
  </div>;
}

export type EarlyWarning = { flaggedAt?: WorkOrderTrackingPoint; crossedAt?: WorkOrderTrackingPoint; leadDays?: number; flaggedPctComplete?: number };
export function earlyWarning(points: WorkOrderTrackingPoint[]): EarlyWarning {
  const flaggedAt = points.find(p => p.predicted_risk_band === "high");
  const crossedAt = points.find(p => Number(p.actual_cost_to_date) > Number(p.estimated_cost));
  const leadDays = flaggedAt && crossedAt ? Math.round((+new Date(crossedAt.snapshot_date) - +new Date(flaggedAt.snapshot_date)) / 86400000) : undefined;
  return { flaggedAt, crossedAt, leadDays, flaggedPctComplete: flaggedAt ? Number(flaggedAt.percent_complete) : undefined };
}

function niceStep(raw: number) {
  const pow = 10 ** Math.floor(Math.log10(raw));
  const n = raw / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * pow;
}

/** Cost-to-date vs estimate across snapshots, with the model's risk band as a strip underneath. */
export function TrajectoryChart({ points }: { points: WorkOrderTrackingPoint[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const height = 280, pad = { l: 52, r: 16, t: 28, b: 54 };
  if (points.length === 0) return <div ref={ref} className="grid h-[280px] place-items-center rounded-xl border border-dashed border-line text-sm text-muted">No snapshots recorded for this work order.</div>;
  const estimate = Number(points[0].estimated_cost);
  const times = points.map(p => +new Date(p.snapshot_date));
  const t0 = times[0], t1 = times.at(-1)! === t0 ? t0 + 1 : times.at(-1)!;
  const rawMax = Math.max(estimate, ...points.map(p => Math.max(Number(p.actual_cost_to_date), Number(p.committed_cost_to_date)))) * 1.08;
  const step = niceStep(rawMax / 4);
  const yMax = Math.ceil(rawMax / step) * step;
  const W = Math.max(width, 300), iw = W - pad.l - pad.r, ih = height - pad.t - pad.b;
  const x = (t: number) => pad.l + ((t - t0) / (t1 - t0)) * iw;
  const y = (v: number) => pad.t + ih - (v / yMax) * ih;
  const line = (key: "actual_cost_to_date" | "committed_cost_to_date") => points.map((p, i) => `${i ? "L" : "M"}${x(times[i]).toFixed(1)},${y(Number(p[key])).toFixed(1)}`).join(" ");
  const area = `${line("actual_cost_to_date")} L${x(times.at(-1)!)},${y(0)} L${x(t0)},${y(0)} Z`;
  const { flaggedAt, crossedAt } = earlyWarning(points);
  const ticks = Array.from({ length: Math.round(yMax / step) + 1 }, (_, i) => i * step);
  const stripY = height - pad.b + 14;
  return <div ref={ref} className="w-full">
    {width > 0 && <svg width={W} height={height} role="img" aria-label="Cost to date compared with the estimate, with model risk over time">
      <defs>
        <linearGradient id="actualFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor={colors.violet} stopOpacity=".28" /><stop offset="100%" stopColor={colors.violet} stopOpacity="0" /></linearGradient>
        <clipPath id="overEstimate"><rect x={pad.l} y={0} width={iw} height={y(estimate)} /></clipPath>
      </defs>
      {ticks.map(t => <g key={t}><line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke={colors.line} strokeDasharray={t === 0 ? undefined : "2 4"} /><text x={pad.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill={colors.faint}>{currencyShort(t)}</text></g>)}
      <path d={area} fill="url(#actualFill)" />
      <path d={area} fill={colors.ember} fillOpacity=".22" clipPath="url(#overEstimate)" />
      <line x1={pad.l} x2={W - pad.r} y1={y(estimate)} y2={y(estimate)} stroke={colors.fg} strokeOpacity=".9" strokeDasharray="5 4" />
      <text x={pad.l + 6} y={y(estimate) + 15} fontSize="11" fill={colors.fg} fillOpacity=".8">Estimate {currencyShort(estimate)}</text>
      <path d={line("committed_cost_to_date")} fill="none" stroke={colors.cyan} strokeWidth="2" strokeDasharray="4 4" />
      <path d={line("actual_cost_to_date")} pathLength={1} className="draw-in" fill="none" stroke={colors.violet} strokeWidth="2.6" strokeLinejoin="round" />
      {points.map((p, i) => <circle key={p.snapshot_date} cx={x(times[i])} cy={y(Number(p.actual_cost_to_date))} r="3" fill={colors.ink} stroke={colors.violet} strokeWidth="1.6" />)}
      {flaggedAt && (() => { const fx = x(+new Date(flaggedAt.snapshot_date)); return <g><line x1={fx} x2={fx} y1={pad.t - 6} y2={stripY + 8} stroke={colors.cyan} strokeWidth="1.5" /><circle cx={fx} cy={pad.t - 6} r="4" fill={colors.cyan} /><text x={fx + (fx > W * 0.7 ? -8 : 8)} y={pad.t - 2} textAnchor={fx > W * 0.7 ? "end" : "start"} fontSize="11.5" fontWeight="600" fill={colors.cyan}>Model flags high risk · {Number(flaggedAt.percent_complete).toFixed(0)}% complete</text></g>; })()}
      {crossedAt && (() => { const cxp = x(+new Date(crossedAt.snapshot_date)), cyp = y(Number(crossedAt.actual_cost_to_date)); return <g><circle cx={cxp} cy={cyp} r="6.5" fill={colors.ember} fillOpacity=".25" /><circle cx={cxp} cy={cyp} r="3.8" fill={colors.ember} /><text x={cxp - 10} y={cyp - 12} textAnchor="end" fontSize="11.5" fontWeight="600" fill={colors.ember}>Spend passes estimate</text></g>; })()}
      {points.map((p, i) => { const next = i < points.length - 1 ? x(times[i + 1]) : x(times[i]) + 6; const sx = i === 0 ? pad.l : (x(times[i - 1]) + x(times[i])) / 2; const ex = i === points.length - 1 ? W - pad.r : (x(times[i]) + next) / 2; return <rect key={`s${p.snapshot_date}`} x={sx} y={stripY} width={Math.max(1, ex - sx - 1)} height={6} rx={2} fill={bandColor[p.predicted_risk_band]} fillOpacity=".85"><title>{`${shortDate(p.snapshot_date)}: ${(p.predicted_overrun_probability * 100).toFixed(0)}% (${p.predicted_risk_band})`}</title></rect>; })}
      <text x={pad.l} y={stripY + 24} fontSize="11" fill={colors.faint}>{shortDate(points[0].snapshot_date)}</text>
      <text x={W - pad.r} y={stripY + 24} textAnchor="end" fontSize="11" fill={colors.faint}>{shortDate(points.at(-1)!.snapshot_date)}</text>
      <text x={pad.l - 8} y={stripY + 6} textAnchor="end" fontSize="10.5" fill={colors.faint}>Risk</text>
    </svg>}
  </div>;
}

/** Simple horizontal bar list. */
export function BarList({ rows, format = (v: number) => `${(v * 100).toFixed(0)}%`, max }: { rows: { label: string; value: number; note?: string }[]; format?: (v: number) => string; max?: number }) {
  const top = max ?? Math.max(...rows.map(r => r.value), 0.0001);
  const highest = Math.max(...rows.map(r => r.value));
  return <ul className="space-y-3">{rows.map(r => <li key={r.label}>
    <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm"><span className="text-fg">{r.label}</span><span className="text-muted">{r.note && <span className="mr-2 text-xs text-faint">{r.note}</span>}<span className={`font-semibold ${r.value === highest ? "text-ember" : "text-fg"}`}>{format(r.value)}</span></span></div>
    <div className="h-2 rounded-full bg-raised"><div className={`h-full rounded-full ${r.value === highest ? "bg-ember" : "bg-violet/70"}`} style={{ width: `${(r.value / top) * 100}%` }} /></div>
  </li>)}</ul>;
}

/** Single stacked bar for cost composition. */
export function StackedBar({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return <div>
    <div className="flex h-3 w-full overflow-hidden rounded-full bg-raised">{parts.filter(p => p.value > 0).map(p => <div key={p.label} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} title={`${p.label}: ${currencyShort(p.value)}`} />)}</div>
    <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">{parts.map(p => <li key={p.label} className="flex items-center justify-between gap-2"><span className="flex items-center gap-2 text-muted"><span className="h-2 w-2 rounded-sm" style={{ background: p.color }} />{p.label}</span><span className="text-fg">{currencyShort(p.value)}</span></li>)}</ul>
  </div>;
}
