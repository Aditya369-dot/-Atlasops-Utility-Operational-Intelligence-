"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon, Panel, Pill } from "@/components/app-shell";
import { getActionProposals, getWorkOrderInvestigation, getWorkOrderRisk } from "@/lib/api";
import { bandColor, currency, humanize, normalizeWorkOrderId, signedPct } from "@/lib/format";
import { actionTypes, fnById, functions, layers, linkTypes, objectById, objectTypes, touched, type ActionType, type Fn, type LinkType, type ObjectType, type Selection } from "@/lib/brain/ontology";
import type { ActionProposal, WorkOrderInvestigationResponse, WorkOrderRiskResponse } from "@/lib/types";
import { colors } from "@/lib/tokens";

// ---------- diagram geometry ----------
type Pt = [number, number];
const widePos: Record<string, Pt> = { subcontractor: [95, 40], document: [480, 40], risk: [865, 40], crew: [95, 150], execution: [865, 150], asset: [95, 290], work_order: [480, 290], action: [865, 290], location: [95, 470], project: [330, 470], change_order: [680, 470], material: [380, 620], cost_record: [620, 620] };
const narrowPos: Record<string, Pt> = { document: [180, 40], crew: [68, 135], risk: [292, 135], work_order: [180, 255], asset: [68, 385], action: [292, 385], location: [68, 515], execution: [292, 515], material: [96, 640], cost_record: [264, 640], project: [68, 770], change_order: [292, 770], subcontractor: [180, 890] };

const labelAt: Record<string, number> = { l_doc_asset: 0.3, l_sop_action: 0.32, l_wo_mat: 0.75, l_wo_cost: 0.75, l_doc_wo: 0.45, l_wo_project: 0.5, l_co_wo: 0.5, l_wo_sub: 0.7, l_co_project: 0.5 };

function useNarrow() {
  const [narrowView, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setNarrow(mq.matches);
    sync(); mq.addEventListener("change", sync); return () => mq.removeEventListener("change", sync);
  }, []);
  return narrowView;
}

function clip(a: Pt, b: Pt, hw: number, hh: number): Pt {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
  return [a[0] + dx * t, a[1] + dy * t];
}

function Diagram({ sel, onSelect, narrow }: { sel: Selection; onSelect: (s: Selection) => void; narrow: boolean }) {
  const pos = narrow ? narrowPos : widePos;
  const w = narrow ? 132 : 164, h = narrow ? 40 : 44;
  const { nodes: hotNodes, links: hotLinks } = touched(sel);
  const focus = sel !== null;
  const vb = narrow ? "0 0 360 930" : "0 0 960 660";
  return <svg viewBox={vb} className="h-auto w-full" role="group" aria-label="Ontology diagram: object types and the links between them">
    <defs>
      {([colors.line, colors.cyan] as const).map((c, i) => <marker key={c} id={`arrow-${i}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill={c} /></marker>)}
    </defs>
    {linkTypes.filter(l => !l.diagramHidden).map(l => {
      const a = pos[l.from], b = pos[l.to]; const p1 = clip(a, b, w / 2 + 3, h / 2 + 3), p2 = clip(b, a, w / 2 + 6, h / 2 + 6);
      const hot = hotLinks.has(l.id); const dim = focus && !hot;
      const t = labelAt[l.id] ?? 0.5; const mid: Pt = [p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t];
      const showLabel = !narrow || hot; const text = l.name;
      return <g key={l.id} opacity={dim ? 0.18 : 1}>
        <line x1={p1[0]} y1={p1[1]} x2={p2[0]} y2={p2[1]} stroke={hot ? colors.cyan : colors.line} strokeWidth={hot ? 2 : 1.4} strokeDasharray={l.kind === "soft" ? "5 5" : undefined} markerEnd={`url(#arrow-${hot ? 1 : 0})`} />
        <line x1={p1[0]} y1={p1[1]} x2={p2[0]} y2={p2[1]} stroke="transparent" strokeWidth={16} className="cursor-pointer" onClick={() => onSelect({ kind: "link", id: l.id })}><title>{`${objectById.get(l.from)?.name} ${l.name} ${objectById.get(l.to)?.name}`}</title></line>
        {showLabel && <g className="cursor-pointer" onClick={() => onSelect({ kind: "link", id: l.id })}>
          <rect x={mid[0] - (text.length * (narrow ? 3.2 : 3.6) + 8)} y={mid[1] - 11} width={text.length * (narrow ? 6.4 : 7.2) + 16} height={22} rx={11} fill={colors.ink} stroke={hot ? colors.cyan : colors.line} />
          <text x={mid[0]} y={mid[1] + 4.5} textAnchor="middle" fontSize={narrow ? 10.5 : 13.5} fill={hot ? colors.fg : colors.muted}>{text}</text>
          <text x={mid[0]} y={mid[1] + 25} textAnchor="middle" fontSize={narrow ? 9.5 : 12} fill={hot ? colors.cyan : colors.faint}>{l.cardinality}</text>
        </g>}
      </g>;
    })}
    {objectTypes.map(o => {
      const [x, y] = pos[o.id]; const color = layers[o.layer].color;
      const active = sel?.kind === "object" && sel.id === o.id; const hot = hotNodes.has(o.id); const dim = focus && !hot;
      return <g key={o.id} transform={`translate(${x - w / 2} ${y - h / 2})`} opacity={dim ? 0.3 : 1} tabIndex={0} role="button" aria-label={`${o.name}, object type`} aria-pressed={active} className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-white"
        onClick={() => onSelect({ kind: "object", id: o.id })} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect({ kind: "object", id: o.id }); } }}>
        <rect width={w} height={h} rx={12} fill={active ? colors.raised : colors.panel} stroke={color} strokeWidth={active ? 2.5 : hot && focus ? 2 : 1.3} style={{ filter: hot && focus ? `drop-shadow(0 0 10px ${color}88)` : undefined }} />
        <circle cx={narrow ? 12 : 14} cy={h / 2} r={narrow ? 4 : 5} fill={color} />
        <text x={narrow ? 22 : 28} y={h / 2 + 4.5} fontSize={narrow ? 12 : 16} fontWeight={600} fill={colors.fg}>{o.name}</text>
      </g>;
    })}
  </svg>;
}

// ---------- phone layout: a stacked list instead of the diagram ----------
// On phones the diagram's lines crowd and cross the boxes, so each object is a card that lists its own links.
const order = ["work_order", "project", "change_order", "subcontractor", "crew", "asset", "location", "material", "cost_record", "risk", "document", "action", "execution"];
function StackedOntology({ sel, onSelect }: { sel: Selection; onSelect: (s: Selection) => void }) {
  const { nodes: hotNodes, links: hotLinks } = touched(sel);
  const focus = sel !== null;
  const objects = [...objectTypes].sort((a, b) => {
    const ia = order.indexOf(a.id), ib = order.indexOf(b.id);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  return <div role="group" aria-label="Ontology list: each object type with its links" className="space-y-2 p-1">
    {objects.map(o => {
      const color = layers[o.layer].color;
      const links = linkTypes.filter(l => l.from === o.id || l.to === o.id);
      const active = sel?.kind === "object" && sel.id === o.id;
      const dim = focus && !hotNodes.has(o.id);
      return <div key={o.id} className={`rounded-xl border bg-panel/80 p-2 transition-opacity ${active ? "border-violet" : "border-line"} ${dim ? "opacity-45" : ""}`}>
        <button type="button" onClick={() => onSelect({ kind: "object", id: o.id })} aria-pressed={active} className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2 text-left text-[15px] font-semibold text-fg">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />{o.name}
        </button>
        {links.length > 0 && <ul className="mt-1 space-y-1">{links.map(l => {
          const outgoing = l.from === o.id; const other = objectById.get(outgoing ? l.to : l.from);
          const hot = hotLinks.has(l.id); const ldim = focus && !hot;
          return <li key={l.id}><button type="button" onClick={() => onSelect({ kind: "link", id: l.id })} aria-pressed={sel?.kind === "link" && sel.id === l.id} className={`flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] ${hot ? "bg-raised text-fg" : "text-muted"} ${ldim ? "opacity-60" : ""}`}>
            <span className={`shrink-0 ${l.kind === "soft" ? "border-b border-dashed border-faint" : ""} text-cyan`}>→</span>
            <span className="min-w-0 flex-1">{linkSentence(l)}{l.kind === "soft" ? <span className="text-faint"> (meaning-based)</span> : null}</span>
            <span className="shrink-0 text-xs text-faint">{l.cardinality}</span>
          </button></li>;
        })}</ul>}
      </div>;
    })}
    <p className="px-2 pt-1 text-xs leading-5 text-faint">Each card lists the links that touch that object. Tap an object or a link for details.</p>
  </div>;
}

// ---------- small building blocks ----------
function Sec({ title, children }: { title: string; children: ReactNode }) { return <div className="mt-5"><h3 className="mb-2 text-xs font-medium text-muted">{title}</h3>{children}</div>; }
const chip = "rounded-md border border-line bg-ink/60 px-2 py-0.5 font-mono text-[11px] text-fg/90";
const cardinalityWords: Record<string, string> = { "1 : N": "One to many", "N : 1": "Many to one", "N : N": "Many to many", "1 : 1": "One to one" };
const linkSentence = (l: LinkType) => `${objectById.get(l.from)?.name} ${l.name} ${objectById.get(l.to)?.name}`;

function ObjectButton({ id, onSelect }: { id: string; onSelect: (s: Selection) => void }) {
  const o = objectById.get(id); if (!o) return null;
  return <button type="button" onClick={() => onSelect({ kind: "object", id })} className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-line bg-raised/60 px-2.5 text-sm text-fg hover:border-violet/60"><span className="h-2 w-2 rounded-full" style={{ background: layers[o.layer].color }} />{o.name}</button>;
}

function ObjectDetail({ o, onSelect }: { o: ObjectType; onSelect: (s: Selection) => void }) {
  const links = linkTypes.filter(l => l.from === o.id || l.to === o.id);
  const acts = actionTypes.filter(a => a.edits.some(e => e.object === o.id));
  const fns = functions.filter(f => f.on === o.id);
  return <>
    <p className="flex items-center gap-2 text-xs text-muted"><span className="h-2 w-2 rounded-full" style={{ background: layers[o.layer].color }} />Object type · {layers[o.layer].label}</p>
    <h2 className="wide mt-1 text-xl font-semibold text-fg">{o.name}</h2>
    <p className="mt-2 text-sm leading-6 text-muted">{o.description}</p>
    <dl className="mt-4 grid grid-cols-2 gap-3 text-sm"><div><dt className="text-xs text-muted">Primary key</dt><dd className="mt-0.5 font-mono text-[13px] text-fg">{o.primaryKey}</dd></div><div><dt className="text-xs text-muted">Title property</dt><dd className="mt-0.5 font-mono text-[13px] text-fg">{o.title}</dd></div></dl>
    {o.rows !== undefined && <p className="mt-4 text-sm"><span className="wide text-xl font-semibold tabular-nums text-fg">{o.rows.toLocaleString()}</span> <span className="text-xs text-muted">objects · {o.rowsNote}</span></p>}
    {o.rows === undefined && o.rowsNote && <p className="mt-4 text-xs text-muted">{o.rowsNote}</p>}

    <Sec title="Where it comes from: tables to object">
      <ol className="space-y-1.5">{o.backing.map((s, i) => <li key={s.stage} className="grid grid-cols-[84px_1fr] items-start gap-2"><span className="pt-0.5 text-xs text-faint">{i + 1}. {s.stage}</span><span className="flex flex-wrap gap-1.5">{s.items.map(x => <span key={x} className={chip}>{x}</span>)}</span></li>)}
        <li className="grid grid-cols-[84px_1fr] items-start gap-2"><span className="pt-0.5 text-xs text-faint">{o.backing.length + 1}. Object</span><span className="inline-flex items-center gap-1.5 rounded-md border border-violet/40 bg-violet/10 px-2 py-0.5 text-[13px] font-medium text-violet">{o.name}</span></li>
      </ol>
    </Sec>

    <Sec title={`Properties (${o.props.length})`}>
      <ul className="divide-y divide-line/60 rounded-xl border border-line">{o.props.map(p => <li key={p.name} className="px-3 py-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="font-mono text-[12px] text-fg">{p.name}</span><span className="text-[11px] text-muted">{p.type}</span>
          {p.role && <span className="rounded-full border border-cyan/30 bg-cyan/10 px-1.5 text-[10px] text-cyan">{p.role}</span>}
          {p.derived && <button type="button" onClick={() => onSelect({ kind: "function", id: p.derived! })} className="rounded-full border border-amber/40 bg-amber/10 px-1.5 text-[10px] text-amber hover:bg-amber/20">computed</button>}</div>
        {p.note && <p className="mt-0.5 text-xs text-muted">{p.note}</p>}
      </li>)}</ul>
    </Sec>

    <Sec title={`Link types (${links.length})`}><ul className="space-y-1">{links.map(l => <li key={l.id}><button type="button" onClick={() => onSelect({ kind: "link", id: l.id })} className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-raised/70"><span className="text-sm text-fg">{linkSentence(l)}</span><span className="shrink-0 text-xs text-muted">{l.cardinality}</span></button></li>)}</ul></Sec>
    {acts.length > 0 && <Sec title="Action types that change it"><ul className="space-y-1">{acts.map(a => <li key={a.id}><button type="button" onClick={() => onSelect({ kind: "action", id: a.id })} className="w-full rounded-lg px-2 py-1.5 text-left text-sm text-fg hover:bg-raised/70">{a.name}<span className="block text-xs text-muted">{a.edits.find(e => e.object === o.id)?.change}</span></button></li>)}</ul></Sec>}
    {fns.length > 0 && <Sec title="Functions on it"><ul className="space-y-1">{fns.map(f => <li key={f.id}><button type="button" onClick={() => onSelect({ kind: "function", id: f.id })} className="w-full rounded-lg px-2 py-1.5 text-left hover:bg-raised/70"><span className="font-mono text-[12px] text-fg">{f.name}</span><span className="block text-xs text-muted">{f.formula}</span></button></li>)}</ul></Sec>}
    <Sec title="Used by"><ul className="flex flex-wrap gap-1.5">{o.usedBy.map(u => <li key={u} className="rounded-full border border-violet/30 bg-violet/10 px-2.5 py-0.5 text-xs text-violet">{u}</li>)}</ul></Sec>
    <p className="mt-5 text-xs text-faint">Source: <span className="font-mono text-muted">{o.source}</span></p>
  </>;
}

function LinkDetail({ l, onSelect }: { l: LinkType; onSelect: (s: Selection) => void }) {
  return <>
    <p className="text-xs text-muted">Link type · {l.kind === "soft" ? "semantic, not a stored key" : l.kind}</p>
    <h2 className="wide mt-1 text-xl font-semibold text-fg">{linkSentence(l)}</h2>
    <div className="mt-3 flex flex-wrap items-center gap-2"><ObjectButton id={l.from} onSelect={onSelect} /><span className="text-xs text-cyan" aria-hidden>{l.name} →</span><ObjectButton id={l.to} onSelect={onSelect} /></div>
    <p className="mt-3 text-sm text-fg"><span className="font-semibold">{cardinalityWords[l.cardinality]}</span> <span className="text-muted">({l.cardinality}). Read in the arrow&apos;s direction.</span></p>
    <Sec title="Backed by"><p className={`${l.kind === "soft" ? "text-sm leading-6 text-muted" : chip + " inline-block break-all"}`}>{l.backing}</p></Sec>
    {l.linkProps && <Sec title="Properties on the link itself"><ul className="flex flex-wrap gap-1.5">{l.linkProps.map(p => <li key={p} className={chip}>{p}</li>)}</ul></Sec>}
    {l.note && <p className="mt-4 rounded-xl border-l-2 border-cyan bg-cyan/5 px-4 py-3 text-sm leading-6 text-fg/90">{l.note}</p>}
  </>;
}

function ActionDetail({ a, onSelect }: { a: ActionType; onSelect: (s: Selection) => void }) {
  return <>
    <p className="text-xs text-muted">Action type · writeback</p>
    <h2 className="wide mt-1 text-xl font-semibold text-fg">{a.name}</h2>
    <p className="mt-2 text-sm leading-6 text-muted">{a.summary}</p>
    <p className="mt-3 break-all font-mono text-[12px] text-cyan">{a.endpoint}</p>
    <Sec title="Parameters"><ul className="divide-y divide-line/60 rounded-xl border border-line">{a.params.map(p => <li key={p.name} className="px-3 py-2"><div className="flex flex-wrap items-center gap-2"><span className="font-mono text-[12px] text-fg">{p.name}</span><span className="text-[11px] text-muted">{p.type}</span><span className={`rounded-full border px-1.5 text-[10px] ${p.required ? "border-ember/40 bg-ember/10 text-ember" : "border-line text-faint"}`}>{p.required ? "required" : "optional"}</span></div>{p.rule && <p className="mt-0.5 text-xs text-muted">{p.rule}</p>}</li>)}</ul></Sec>
    <Sec title="Submission criteria"><ul className="space-y-2">{a.criteria.map(c => <li key={c} className="flex gap-2 text-sm leading-6 text-fg/90"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber" />{c}</li>)}</ul></Sec>
    <Sec title="What it changes"><ul className="space-y-1.5">{a.edits.map(e => <li key={e.object} className="flex flex-wrap items-center gap-2 text-sm text-fg/90"><ObjectButton id={e.object} onSelect={onSelect} />{e.change}</li>)}</ul></Sec>
    <Sec title="Audit"><ul className="space-y-1.5">{a.audit.map(x => <li key={x} className="flex gap-2 text-sm text-muted"><Icon name="lock" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan" />{x}</li>)}</ul></Sec>
    <p className="mt-5 text-xs text-faint">In the app: {a.ui}</p>
  </>;
}

function FnDetail({ f, onSelect }: { f: Fn; onSelect: (s: Selection) => void }) {
  return <>
    <p className="text-xs text-muted">Function · derived property</p>
    <h2 className="wide mt-1 break-words text-xl font-semibold text-fg">{f.name}</h2>
    <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted">On <ObjectButton id={f.on} onSelect={onSelect} /> returns <span className="text-fg">{f.returns}</span></div>
    <div className="mt-4 rounded-xl border-l-2 border-amber bg-amber/5 px-4 py-3"><p className="text-xs font-medium text-amber">Definition</p><p className="mt-1 text-sm leading-6 text-fg">{f.formula}</p></div>
    {f.note && <p className="mt-3 text-sm leading-6 text-muted">{f.note}</p>}
    <Sec title="Computed in"><p className={`${chip} inline-block break-all`}>{f.where}</p></Sec>
  </>;
}

function Intro({ onSelect }: { onSelect: (s: Selection) => void }) {
  return <>
    <h2 className="wide text-lg font-semibold text-fg">How to read this</h2>
    <ul className="mt-3 space-y-3">{(Object.keys(layers) as (keyof typeof layers)[]).map(k => <li key={k} className="flex gap-3"><span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: layers[k].color, boxShadow: `0 0 10px ${layers[k].color}` }} /><div><p className="text-sm font-medium text-fg">{layers[k].label} <span className="text-faint">· {objectTypes.filter(o => o.layer === k).length}</span></p><p className="text-[13px] leading-5 text-muted">{layers[k].blurb}</p></div></li>)}</ul>
    <p className="mt-4 text-sm leading-6 text-muted">Boxes are <span className="text-fg">object types</span>. Arrows are <span className="text-fg">link types</span>, read in the arrow&apos;s direction. Dashed means a meaning-based link with no stored key. Click either one, or pick an action or function from the lists below.</p>
    <p className="mt-4 text-sm font-medium text-fg">Good places to start</p>
    <div className="mt-2 flex flex-wrap gap-2">{([["object", "work_order", "Work Order"], ["link", "l_wo_mat", "Consumes (many to many)"], ["action", "a_approve", "Approve"], ["function", "fn_overrun", "Overrun flag"]] as const).map(([kind, id, label]) => <button key={id} type="button" onClick={() => onSelect({ kind, id })} className="min-h-9 rounded-lg border border-line bg-raised/60 px-3 text-xs font-medium text-fg hover:border-violet/60">{label}</button>)}</div>
  </>;
}

function Detail({ sel, onSelect }: { sel: Selection; onSelect: (s: Selection) => void }) {
  if (!sel) return <Intro onSelect={onSelect} />;
  if (sel.kind === "object") return <ObjectDetail o={objectById.get(sel.id)!} onSelect={onSelect} />;
  if (sel.kind === "link") return <LinkDetail l={linkTypes.find(l => l.id === sel.id)!} onSelect={onSelect} />;
  if (sel.kind === "action") return <ActionDetail a={actionTypes.find(a => a.id === sel.id)!} onSelect={onSelect} />;
  return <FnDetail f={fnById.get(sel.id)!} onSelect={onSelect} />;
}

// ---------- catalog ----------
type Tab = "object" | "link" | "action" | "function";
function Catalog({ sel, onPick }: { sel: Selection; onPick: (s: Selection) => void }) {
  const [tab, setTab] = useState<Tab>("object");
  const tabs: [Tab, string, number][] = [["object", "Object types", objectTypes.length], ["link", "Link types", linkTypes.length], ["action", "Action types", actionTypes.length], ["function", "Functions", functions.length]];
  const row = (kind: Tab, id: string, title: ReactNode, sub: ReactNode, right?: ReactNode) => {
    const active = sel?.kind === kind && sel.id === id;
    return <li key={id}><button type="button" onClick={() => onPick({ kind, id })} aria-pressed={active} className={`flex w-full items-start justify-between gap-4 rounded-xl border px-4 py-3 text-left transition-colors ${active ? "border-violet/70 bg-raised" : "border-line bg-ink/40 hover:border-violet/40"}`}><span className="min-w-0"><span className="block text-sm font-medium text-fg">{title}</span><span className="mt-0.5 block text-[13px] leading-5 text-muted">{sub}</span></span>{right && <span className="shrink-0 pt-0.5 text-xs text-muted">{right}</span>}</button></li>;
  };
  return <Panel className="mt-6" title="The four building blocks" aside="Click any row to see it in the diagram">
    <div role="tablist" aria-label="Ontology building blocks" className="scrollbar-none -mx-1 mb-4 flex gap-1 overflow-x-auto px-1">{tabs.map(([k, label, n]) => <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-10 shrink-0 rounded-lg px-3.5 text-sm font-medium ${tab === k ? "bg-violet text-ink" : "text-muted hover:bg-raised hover:text-fg"}`}>{label} <span className={tab === k ? "text-ink/80" : "text-faint"}>{n}</span></button>)}</div>
    <ul className="grid gap-2 lg:grid-cols-2">
      {tab === "object" && objectTypes.map(o => row("object", o.id, <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: layers[o.layer].color }} />{o.name}</span>, <>from {o.backing.find(b => b.stage === "Raw" || b.stage === "Documents")?.items.join(", ")} · {o.props.length} properties</>, o.rows !== undefined ? o.rows.toLocaleString() : undefined))}
      {tab === "link" && linkTypes.map(l => row("link", l.id, linkSentence(l), l.kind === "soft" ? "Semantic link, no stored key" : l.backing, l.cardinality))}
      {tab === "action" && actionTypes.map(a => row("action", a.id, a.name, a.summary, `${a.params.length} params`))}
      {tab === "function" && functions.map(f => row("function", f.id, <span className="font-mono text-[13px]">{f.name}</span>, f.formula, objectById.get(f.on)?.name))}
    </ul>
  </Panel>;
}

// ---------- live example ----------
type Live = { inv: WorkOrderInvestigationResponse; risk: WorkOrderRiskResponse | null; actions: ActionProposal[] };

function LinkedCard({ link, object, children, onSelect, fade }: { link: string; object: string; children: ReactNode; onSelect: (s: Selection) => void; fade?: boolean }) {
  const o = objectById.get(object)!;
  return <button type="button" onClick={() => onSelect({ kind: "object", id: object })} className={`rounded-xl border border-line bg-ink/50 p-4 text-left transition-colors hover:border-violet/50 ${fade ? "opacity-80" : ""}`}>
    <p className="flex items-center gap-2 text-xs text-cyan"><span className="h-px w-4 bg-cyan/60" />{link}</p>
    <p className="mt-2 flex items-center gap-2 text-[15px] font-semibold text-fg"><span className="h-2 w-2 rounded-full" style={{ background: layers[o.layer].color }} />{o.name}</p>
    <div className="mt-2 space-y-1 text-sm text-muted">{children}</div>
  </button>;
}
const kv = (k: string, v: ReactNode) => <p key={k} className="flex justify-between gap-3"><span>{k}</span><span className="text-right font-medium text-fg">{v}</span></p>;

function Instance({ onSelect }: { onSelect: (s: Selection) => void }) {
  const [id, setId] = useState("WO-001776"); const [draft, setDraft] = useState("WO-001776");
  const [live, setLive] = useState<Live | null>(null); const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  useEffect(() => {
    let off = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset before refetching for a new id
    setState("loading");
    Promise.all([getWorkOrderInvestigation(id), getWorkOrderRisk(id).catch(() => null), getActionProposals(id).catch(() => [] as ActionProposal[])])
      .then(([inv, risk, actions]) => { if (!off) { setLive({ inv, risk, actions }); setState("ready"); } })
      .catch(() => { if (!off) { setLive(null); setState(/^WO-\d{6}$/.test(id) ? "error" : "missing"); } });
    return () => { off = true; };
  }, [id]);
  const submit = (raw: string) => { const n = normalizeWorkOrderId(raw); if (n) { setId(n); setDraft(n); } else setState("missing"); };
  const d = live?.inv;
  const est = d ? Number(d.cost.estimated_cost) : 0, act = d ? Number(d.cost.actual_cost) : 0;
  return <Panel className="mt-6" title="The ontology on a real object" aside={<span className="text-cyan">Live from the API · synthetic data</span>}>
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <p className="max-w-2xl text-sm leading-6 text-muted">One <span className="text-fg">Work Order</span> object, with the objects it links to. Everything below is read from the running API, not typed in. Click a card to see its object type.</p>
      <form className="flex gap-2" onSubmit={e => { e.preventDefault(); submit(draft); }}>
        <label htmlFor="inst-id" className="sr-only">Work order id</label>
        <input id="inst-id" value={draft} onChange={e => setDraft(e.target.value)} className="min-h-10 w-36 rounded-lg border border-line bg-ink px-3 font-mono text-sm text-fg focus:border-violet" />
        <button className="min-h-10 rounded-lg border border-line px-3 text-sm font-medium text-fg hover:border-violet/60">Load</button>
      </form>
    </div>
    <div className="mt-2 flex flex-wrap gap-2">{["WO-001776", "WO-003904", "WO-000727"].map(x => <button key={x} type="button" onClick={() => submit(x)} className={`min-h-8 rounded-full border px-3 font-mono text-xs ${id === x ? "border-violet text-fg" : "border-line text-muted hover:text-fg"}`}>{x}</button>)}</div>

    {state === "loading" && <div className="mt-5 grid gap-3 md:grid-cols-3" aria-busy><div className="skeleton h-40 md:col-span-3" /><div className="skeleton h-28" /><div className="skeleton h-28" /><div className="skeleton h-28" /></div>}
    {state === "missing" && <p className="mt-5 text-sm text-muted">No work order with that id. Try a number like 1776.</p>}
    {state === "error" && <p role="alert" className="mt-5 rounded-xl border border-amber/30 bg-amber/10 px-4 py-3 text-sm text-fg">Couldn&apos;t reach the AtlasOps API just now, so there&apos;s no live object to show. The ontology above doesn&apos;t depend on it.</p>}

    {state === "ready" && live && d && <div className="mt-5">
      <div className="rounded-2xl border border-violet/40 bg-raised/50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs text-muted">Object · Work Order · primary key</p><p className="wide mt-1 text-2xl font-semibold text-fg">{d.work_order.work_order_id}</p></div><div className="flex gap-2"><Pill value={d.work_order.priority} /><Pill value={d.work_order.status} /></div></div>
        <p className="mt-3 text-sm leading-6 text-muted">{d.work_order.description}</p>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="space-y-1 text-sm">{kv("work_type", humanize(d.work_order.work_type))}{kv("estimated_cost", currency(est))}{kv("actual_cost", currency(act))}{kv("estimated_hours · actual_hours", `${Number(d.labor.estimated_hours).toFixed(1)} · ${Number(d.labor.actual_hours).toFixed(1)}`)}</div>
          <div className="rounded-xl border-l-2 border-amber bg-amber/5 px-4 py-3 text-sm">
            <p className="text-xs font-medium text-amber">Computed properties, worked out for this object</p>
            <p className="mt-1.5 leading-6 text-fg/90">cost_variance_pct = ({currency(act)} − {currency(est)}) ÷ {currency(est)} = <span className="font-semibold">{signedPct(d.cost.cost_variance_pct)}</span></p>
            <p className="leading-6 text-fg/90">significant_cost_overrun: {currency(act)} {act > est * 1.25 ? ">" : "≤"} {currency(est * 1.25)} (estimate × 1.25) → <span className={`font-semibold ${d.cost.significant_cost_overrun ? "text-ember" : "text-mint"}`}>{String(d.cost.significant_cost_overrun)}</span></p>
            <p className="leading-6 text-fg/90">material_shortage_flag → <span className="font-semibold">{String(d.materials.material_shortage_flag)}</span></p>
          </div>
        </div>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <LinkedCard link="is assigned to (Crew → this)" object="crew" onSelect={onSelect}>{kv("crew_name", d.labor.crew_name ?? "Not assigned")}{kv("experience_level", d.labor.experience_level ? humanize(d.labor.experience_level) : "n/a")}</LinkedCard>
        <LinkedCard link="is performed on" object="asset" onSelect={onSelect}>{kv("asset_id", d.asset.asset_id)}{kv("scope (asset_type)", humanize(d.asset.asset_type))}{kv("equipment condition", d.asset.condition)}{kv("schedule criticality", d.asset.criticality)}{kv("breakdowns · site incidents", `${d.asset.failure_count} · ${d.asset.incident_count}`)}</LinkedCard>
        <LinkedCard link="is located at" object="location" onSelect={onSelect}>{kv("job site", d.location.job_site_name ?? d.location.location_id)}{kv("location_id", d.location.location_id)}{kv("region", humanize(d.location.region))}</LinkedCard>
        {d.project && <LinkedCard link="belongs to" object="project" onSelect={onSelect}>{kv("project_id", d.project.project_id)}{kv("project_name", d.project.project_name)}</LinkedCard>}
        <LinkedCard link="changes (Change Order → this)" object="change_order" onSelect={onSelect}>{d.change_orders && d.change_orders.change_order_count > 0 ? <>{kv("change orders", d.change_orders.change_order_count)}{kv("approved", currency(d.change_orders.approved_change_order_amount))}{kv("pending", currency(d.change_orders.pending_change_order_amount))}{kv("revised budget", currency(d.change_orders.revised_budget))}</> : <p>No change orders on this work order.</p>}</LinkedCard>
        {d.subcontractor && <LinkedCard link="is subcontracted to" object="subcontractor" onSelect={onSelect}>{kv("subcontractor", d.subcontractor.subcontractor_name.replace(" (synthetic)", ""))}{kv("trade", d.subcontractor.trade)}{kv("contract_type", humanize(d.subcontractor.contract_type))}</LinkedCard>}
        <LinkedCard link="consumes" object="material" onSelect={onSelect}>{kv("material lines", d.materials.material_line_count)}{kv("short lines", d.materials.shortage_line_count)}<p className="text-xs text-faint">The API gives counts, not the lines.</p></LinkedCard>
        <LinkedCard link="incurs" object="cost_record" onSelect={onSelect}>{kv("labor", currency(d.cost.labor_cost))}{kv("material", currency(d.cost.material_cost))}{kv("subcontractor · equipment · other", currency(Number(d.cost.contractor_cost) + Number(d.cost.equipment_cost) + Number(d.cost.other_cost)))}{kv("all records", currency(d.cost.cost_record_total))}</LinkedCard>
        <LinkedCard link="has (latest)" object="risk" onSelect={onSelect}>
          {live.risk ? <>{kv("predicted_overrun_probability", `${(live.risk.cost_overrun_probability * 100).toFixed(1)}%`)}{kv("predicted_risk_band", <span style={{ color: bandColor[live.risk.risk_band] }}>{live.risk.risk_band}</span>)}{kv("model", `${live.risk.model.model_type} ${live.risk.model.model_version}`)}</> : <p>No risk score available.</p>}
        </LinkedCard>
        <LinkedCard link="targets (Action Proposal → this)" object="action" onSelect={onSelect}>{live.actions.length ? live.actions.slice(0, 3).map(a => <p key={a.action_id} className="flex items-center justify-between gap-2"><span className="truncate">{a.title}</span><Pill value={a.status} /></p>) : <p>None yet. They appear here once someone proposes one on this work order.</p>}</LinkedCard>
        <LinkedCard link="is about (Document → this)" object="document" onSelect={onSelect} fade><p>Appear as cited sources when the AI investigation runs. It&apos;s off in this demo.</p></LinkedCard>
      </div>
    </div>}
  </Panel>;
}

// ---------- the view ----------
export function OntologyView() {
  const [sel, setSel] = useState<Selection>(null);
  const narrow = useNarrow();
  const panelRef = useRef<HTMLElement>(null);
  const pick = (s: Selection) => {
    setSel(s);
    if (typeof window !== "undefined" && window.innerWidth < 1024) panelRef.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const counts = useMemo(() => [[objectTypes.length, "object types"], [linkTypes.length, "link types"], [actionTypes.length, "action types"], [functions.length, "functions"]] as const, []);
  return <>
    <p className="mb-4 max-w-3xl text-[15px] leading-6 text-fg/90"><span className="font-semibold text-fg">Ontology</span> = the business&apos;s nouns, how they relate, and what people are allowed to do with them, mapped onto the data so people and AI work in business terms instead of table names.</p>
    <ul className="mb-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">{counts.map(([n, l]) => <li key={l}><span className="wide mr-1.5 text-lg font-semibold tabular-nums text-fg">{n}</span>{l}</li>)}</ul>
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="overflow-hidden rounded-2xl border border-line bg-[radial-gradient(ellipse_at_40%_40%,#2f2a52_0%,#0f0d1e_72%)] p-2 sm:p-4">
        {narrow ? <StackedOntology sel={sel} onSelect={pick} /> : <Diagram sel={sel} onSelect={pick} narrow={false} />}
        <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 px-2 pb-1 text-xs text-muted">{(Object.keys(layers) as (keyof typeof layers)[]).map(k => <li key={k} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: layers[k].color }} />{layers[k].label}</li>)}<li className="flex items-center gap-1.5"><span className="inline-block w-4 border-t border-dashed border-faint" />Semantic link</li><li className="w-full md:hidden">Tap a box or a line for details.</li></ul>
      </div>
      <aside ref={panelRef} aria-label="Ontology details" className="max-h-none overflow-y-auto rounded-2xl border border-line bg-panel p-5 lg:max-h-[780px] lg:border-white/10 lg:bg-panel/70 lg:backdrop-blur-xl">
        <div key={sel ? `${sel.kind}-${sel.id}` : "intro"}>
          {sel && <button type="button" onClick={() => setSel(null)} className="mb-3 inline-flex min-h-8 items-center gap-1.5 text-xs text-muted hover:text-fg"><Icon name="back" className="h-3.5 w-3.5" />Back to overview</button>}
          <Detail sel={sel} onSelect={pick} />
        </div>
      </aside>
    </div>
    <Catalog sel={sel} onPick={pick} />
    <Instance onSelect={pick} />
    <p className="mt-6 max-w-3xl text-xs leading-5 text-faint">This is an ontology map of AtlasOps, written down from its schema, dbt models and API rules. AtlasOps doesn&apos;t run a separate ontology engine: the database and the FastAPI service enforce these relationships and actions. All data is synthetic. Counts are from the seed dataset.</p>
  </>;
}
