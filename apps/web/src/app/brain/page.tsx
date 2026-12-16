"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon, Page, PageHeader, Panel, SyntheticTag } from "@/components/app-shell";
import { BrainGraph } from "@/components/brain/BrainGraph";
import { OntologyView } from "@/components/brain/OntologyView";
import { edgeKey } from "@/components/brain/edge-key";
import { getWorkOrderSummary } from "@/lib/api";
import { ask, baseEdges, baseNodes, clearAdded, layout, loadAdded, matchColumns, matchText, neighbors, saveAdded, SPHERE_RADIUS, type Added, type Answer, type Suggestion, type Vec3 } from "@/lib/brain/brain";
import { clusters, type BrainEdge, type BrainNode, type Cluster } from "@/lib/brain/graph-data";
import { parseWorkbook, readFileText, samplePath, type ParsedSheet } from "@/lib/brain/importers";

const repo = "https://github.com/Aditya369-dot/-Atlasops-Utility-Operational-Intelligence-/blob/main/";
const examples = ["What counts as an overrun?", "Where does the risk score come from?", "Who approves a supervisor review?", "What is a material shortage?"];
const SAMPLE_BOOK = "crew_timesheets.xlsx";
const SAMPLE_SOP = "sop-material-shortage-escalation.md";
const baseBoost = new Map(baseNodes.map(n => [n.id, n]));

function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; }
const clusterHome: Record<Cluster, Vec3> = { data: [-0.75, 0.35, 0.55], rules: [0.85, 0.55, 0.15], ai: [0.35, -0.65, 0.6], refs: [-0.2, -0.35, -0.95] };

/** Base nodes keep fixed spots; visitor nodes sit just outside the sphere next to what they link to. */
function placeAll(nodes: BrainNode[], edges: BrainEdge[]) {
  const pos = layout(nodes.filter(n => !n.added));
  for (const n of nodes.filter(x => x.added)) {
    const linked = edges.filter(e => e.source === n.id || e.target === n.id).map(e => pos.get(e.source === n.id ? e.target : e.source)).filter(Boolean) as Vec3[];
    const c = linked.length ? linked.reduce<Vec3>((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [0, 0, 0]) : clusterHome[n.cluster];
    const j = (k: string) => (hash(n.id + k) - 0.5) * 0.9;
    const v: Vec3 = [c[0] + j("x"), c[1] + j("y"), c[2] + j("z")]; const l = Math.hypot(...v) || 1; const r = SPHERE_RADIUS * (1.08 + hash(n.id) * 0.12);
    pos.set(n.id, [(v[0] / l) * r, (v[1] / l) * r, (v[2] / l) * r]);
  }
  return pos;
}

function DataModelView() {
  const [added, setAdded] = useState<Added>({ nodes: [], edges: [] });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [spawn, setSpawn] = useState(new Map<string, number>());
  const [dialog, setDialog] = useState<null | "reference" | "workbook">(null);
  const [liveTotal, setLiveTotal] = useState<number | null>(null);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage must be read after hydration
    setAdded(loadAdded());
    getWorkOrderSummary().then(s => setLiveTotal(s.total_work_orders)).catch(() => undefined);
  }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 4200); return () => clearTimeout(t); }, [toast]);

  const nodes = useMemo(() => [...baseNodes, ...added.nodes], [added]);
  const edges = useMemo(() => [...baseEdges, ...added.edges], [added]);
  const positions = useMemo(() => placeAll(nodes, edges), [nodes, edges]);
  const adj = useMemo(() => neighbors(edges), [edges]);
  const byId = useMemo(() => new Map(nodes.map(n => [n.id, n])), [nodes]);
  const selected = selectedId ? byId.get(selectedId) ?? null : null;

  const { highlight, pathEdges } = useMemo(() => {
    const h = new Set<string>(); const p = new Set<string>();
    if (answer) { answer.path.forEach(id => h.add(id)); answer.path.slice(1).forEach((id, i) => p.add(edgeKey(answer.path[i], id))); }
    else if (selectedId) { h.add(selectedId); adj.get(selectedId)?.forEach(id => h.add(id)); }
    return { highlight: h, pathEdges: p };
  }, [answer, selectedId, adj]);

  const select = (id: string | null) => { setSelectedId(id); if (!id || (answer && !answer.path.includes(id))) setAnswer(null); };

  function commit(newNodes: BrainNode[], newEdges: BrainEdge[], message: string) {
    const next = { nodes: [...added.nodes, ...newNodes], edges: [...added.edges, ...newEdges] };
    const ok = saveAdded(next);
    setAdded(next);
    const now = performance.now(); const s = new Map(spawn); newNodes.forEach((n, i) => s.set(n.id, now + i * 180)); setSpawn(s);
    setAnswer(null); setSelectedId(newNodes[0]?.id ?? null);
    setToast(ok ? message : `${message} Your browser blocked saving, so it will disappear on reload.`);
  }

  function addReference(input: { title: string; text: string; url: string; fileName?: string; links: Suggestion[]; sample?: boolean }) {
    const id = `ref-${Date.now().toString(36)}`;
    const body = input.text.trim();
    const label = (input.title.trim() || input.fileName || body.split("\n").find(l => l.trim())?.replace(/^#+\s*/, "") || input.url || "Note").slice(0, 48);
    const node: BrainNode = { id, label, cluster: "refs", kind: `Your reference · ${input.fileName ? "file" : input.url && !body ? "link" : "note"}`, weight: 2, added: "reference", addedAt: new Date().toISOString(), sample: input.sample,
      description: body ? body.replace(/\s+/g, " ").slice(0, 240) + (body.length > 240 ? "…" : "") : "A link you saved. The demo stores the address only; it doesn't fetch the page.",
      text: body.slice(0, 6000), url: input.url.trim() || undefined, source: input.fileName, keywords: [] };
    commit([node], input.links.map(l => ({ source: id, target: l.target, label: l.reason })), `Added “${label}” with ${input.links.length} link${input.links.length === 1 ? "" : "s"}.`);
  }

  function addSheets(fileName: string, sheets: ParsedSheet[], links: Map<string, Suggestion[]>, sample = false) {
    const stamp = Date.now().toString(36);
    const newNodes: BrainNode[] = sheets.map((s, i) => ({ id: `sheet-${stamp}-${i}`, label: s.name, cluster: "data", kind: `Your workbook · ${fileName}`, weight: 2, added: "sheet", addedAt: new Date().toISOString(), sample,
      rows: s.rows, rowsNote: "Counted in your browser", columns: s.columns, source: fileName, preview: s.sample,
      description: `Sheet “${s.name}” from ${fileName}: ${s.rows.toLocaleString()} rows, ${s.columns.length} columns.` }));
    const newEdges: BrainEdge[] = [];
    newNodes.forEach((n, i) => (links.get(sheets[i].name) ?? []).forEach(l => newEdges.push({ source: n.id, target: l.target, label: l.reason })));
    // Sheets in the same workbook that share an id column are joined too.
    for (let a = 0; a < sheets.length; a++) for (let b = a + 1; b < sheets.length; b++) {
      const shared = sheets[a].columns.find(c => /_?id$/i.test(c) && sheets[b].columns.includes(c));
      if (shared) newEdges.push({ source: newNodes[a].id, target: newNodes[b].id, label: `joins on ${shared}` });
    }
    commit(newNodes, newEdges, `Added ${sheets.length} table${sheets.length === 1 ? "" : "s"} from ${fileName} with ${newEdges.length} links.`);
  }

  async function trySampleWorkbook() {
    const existing = added.nodes.find(n => n.sample && n.source === SAMPLE_BOOK);
    if (existing) { select(existing.id); setToast("The sample workbook is already in your brain."); return; }
    setBusy("book");
    try {
      const sheets = await parseWorkbook(await (await fetch(samplePath(SAMPLE_BOOK))).arrayBuffer());
      addSheets(SAMPLE_BOOK, sheets, new Map(sheets.map(s => [s.name, matchColumns(s.columns)])), true);
    } catch { setToast("Couldn't load the sample workbook. Try again in a moment."); }
    setBusy(null);
  }
  async function trySampleSop() {
    const existing = added.nodes.find(n => n.sample && n.source === SAMPLE_SOP);
    if (existing) { select(existing.id); setToast("The sample SOP is already in your brain."); return; }
    setBusy("sop");
    try {
      const text = await (await fetch(samplePath(SAMPLE_SOP))).text();
      addReference({ title: "SOP: material shortage escalation", text, url: "", fileName: SAMPLE_SOP, links: matchText(text), sample: true });
    } catch { setToast("Couldn't load the sample SOP. Try again in a moment."); }
    setBusy(null);
  }
  function reset() {
    clearAdded(); setAdded({ nodes: [], edges: [] }); setAnswer(null); setSpawn(new Map());
    if (selectedId && !baseBoost.has(selectedId)) setSelectedId(null);
    setToast("Removed everything you added. The brain is back to the AtlasOps defaults.");
  }
  function remove(id: string) {
    const next = { nodes: added.nodes.filter(n => n.id !== id), edges: added.edges.filter(e => e.source !== id && e.target !== id) };
    saveAdded(next); setAdded(next); setSelectedId(null);
  }

  return <>

    <div className="mb-3 flex flex-wrap items-center gap-2">
      <ToolButton onClick={() => setDialog("workbook")} icon="sheet" primary>Add Excel workbook</ToolButton>
      <ToolButton onClick={() => setDialog("reference")} icon="doc">Add reference</ToolButton>
      <span className="mx-1 hidden h-6 w-px bg-line sm:block" aria-hidden />
      <span className="text-sm text-muted">Try a sample:</span>
      <ToolButton onClick={trySampleWorkbook} icon="sheet" small busy={busy === "book"}>{SAMPLE_BOOK}</ToolButton>
      <ToolButton onClick={trySampleSop} icon="doc" small busy={busy === "sop"}>Shortage SOP</ToolButton>
      <div className="flex w-full items-center gap-2 text-xs text-muted sm:ml-auto sm:w-auto">
        <Icon name="lock" className="h-3.5 w-3.5 text-cyan" />Saved in your browser only · demo
        <button type="button" onClick={reset} disabled={!added.nodes.length} className="ml-1 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line px-2.5 text-xs font-medium text-fg hover:border-ember/50 hover:text-ember disabled:cursor-not-allowed disabled:opacity-40"><Icon name="reset" className="h-3.5 w-3.5" />Reset</button>
      </div>
    </div>

    <div className="relative">
      <div className="relative h-[440px] overflow-hidden rounded-2xl border border-line bg-[radial-gradient(ellipse_at_40%_45%,#2f2a52_0%,#0f0d1e_70%)] sm:h-[560px] lg:h-[660px]">
        <div className="absolute inset-0 lg:right-[392px]">
          <BrainGraph nodes={nodes} edges={edges} positions={positions} selectedId={selectedId} hoveredId={hoveredId} highlight={highlight} pathEdges={pathEdges} spawn={spawn} onSelect={select} onHover={setHoveredId} />
        </div>
        <p className="pointer-events-none absolute left-4 top-3 text-xs text-faint">Drag to spin · tap a dot for details</p>
        <ul className="pointer-events-none absolute bottom-3 left-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted lg:max-w-[52%]">
          {(Object.keys(clusters) as Cluster[]).map(c => <li key={c} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: clusters[c].color, boxShadow: `0 0 8px ${clusters[c].color}` }} />{clusters[c].label}</li>)}
          <li className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-white shadow-[0_0_8px_white]" />Added by you</li>
        </ul>
      </div>
      <aside aria-label="Details" className="mt-3 max-h-none overflow-y-auto rounded-2xl border border-line bg-panel lg:absolute lg:bottom-4 lg:right-4 lg:top-4 lg:mt-0 lg:w-[372px] lg:border-white/10 lg:bg-panel/65 lg:shadow-2xl lg:shadow-black/40 lg:backdrop-blur-xl">
        {selected
          ? <NodeDetails node={selected} edges={edges} byId={byId} liveTotal={liveTotal} onSelect={select} onClose={() => select(null)} onRemove={remove} />
          : <Intro nodes={nodes} edges={edges} onSelect={select} />}
      </aside>
    </div>

    <AskBox nodes={nodes} edges={edges} byId={byId} answer={answer} onAnswer={a => { setAnswer(a); setSelectedId(a?.node.id ?? null); }} onSelect={select} />

    <p role="status" aria-live="polite" className={`fixed bottom-5 left-1/2 z-50 max-w-[92vw] -translate-x-1/2 rounded-xl border border-cyan/30 bg-raised/95 px-4 py-2.5 text-sm text-fg shadow-xl backdrop-blur transition-opacity ${toast ? "opacity-100" : "pointer-events-none opacity-0"}`}>{toast}</p>

    {dialog === "reference" && <ReferenceDialog onClose={() => setDialog(null)} onAdd={r => { addReference(r); setDialog(null); }} />}
    {dialog === "workbook" && <WorkbookDialog onClose={() => setDialog(null)} onAdd={(f, s, l) => { addSheets(f, s, l); setDialog(null); }} />}
  </>;
}

type View = "model" | "ontology";
const views: [View, string, string][] = [["model", "Data model", "Tables, rules, model and documents as a 3D map"], ["ontology", "Ontology", "Objects, links, actions and functions"]];

export default function BrainPage() {
  const [view, setView] = useState<View>("model");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the hash is only known in the browser
    if (window.location.hash === "#ontology") setView("ontology");
  }, []);
  const choose = (v: View) => { setView(v); history.replaceState(null, "", v === "ontology" ? "#ontology" : window.location.pathname + window.location.search); };
  return <Page>
    <PageHeader title="Business brain" description={view === "model"
      ? "Everything AtlasOps knows, in one map: the tables, the rules that define a bad job, the risk model and the notes behind them. Drag it, click anything, or add your own spreadsheet and see where it plugs in."
      : "The same system seen as a business would describe it: job sites, work orders, crews and scope packages, how they relate, and the actions people are allowed to take."}>
      <SyntheticTag />
    </PageHeader>
    <div role="tablist" aria-label="Business brain views" className="mb-4 inline-flex rounded-xl border border-line bg-panel p-1">
      {views.map(([v, label]) => <button key={v} role="tab" type="button" id={`tab-${v}`} aria-selected={view === v} aria-controls="brain-view" onClick={() => choose(v)} className={`min-h-10 rounded-lg px-4 text-sm font-medium transition-colors ${view === v ? "bg-violet text-ink" : "text-muted hover:text-fg"}`}>{label}</button>)}
    </div>
    <div id="brain-view" role="tabpanel" aria-labelledby={`tab-${view}`}>
      {view === "model" ? <DataModelView /> : <OntologyView />}
    </div>
  </Page>;
}

function ToolButton({ children, icon, onClick, primary, small, busy }: { children: ReactNode; icon: string; onClick: () => void; primary?: boolean; small?: boolean; busy?: boolean }) {
  return <button type="button" onClick={onClick} disabled={busy} className={`inline-flex items-center gap-2 rounded-lg border font-medium transition-colors disabled:opacity-60 ${small ? "min-h-9 px-3 text-xs" : "min-h-10 px-3.5 text-sm"} ${primary ? "border-violet bg-violet text-ink hover:bg-violet/90" : "border-line bg-panel text-fg hover:border-violet/60"}`}>
    {busy ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <Icon name={icon} className="h-4 w-4" />}{children}
  </button>;
}

function Intro({ nodes, edges, onSelect }: { nodes: BrainNode[]; edges: BrainEdge[]; onSelect: (id: string) => void }) {
  const count = (c: Cluster) => nodes.filter(n => n.cluster === c).length;
  return <div className="p-5">
    <h2 className="wide text-lg font-semibold text-fg">What you&apos;re looking at</h2>
    <p className="mt-1.5 text-sm leading-6 text-muted">{nodes.length} pieces of AtlasOps and the {edges.length} links between them, all taken from the project&apos;s own code and docs. Lines are real joins, formulas and data flows.</p>
    <ul className="mt-4 space-y-3">
      {(Object.keys(clusters) as Cluster[]).map(c => <li key={c} className="flex gap-3">
        <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: clusters[c].color, boxShadow: `0 0 10px ${clusters[c].color}` }} />
        <div><p className="text-sm font-medium text-fg">{clusters[c].label} <span className="text-faint">· {count(c)}</span></p><p className="text-[13px] leading-5 text-muted">{clusters[c].blurb}</p></div>
      </li>)}
    </ul>
    <p className="mt-5 text-sm font-medium text-fg">Good places to start</p>
    <div className="mt-2 flex flex-wrap gap-2">{[["rule_overrun", "Significant overrun"], ["ml_model", "Risk model"], ["mart_investigation", "Investigation mart"], ["rule_approval", "Approval policy"]].map(([id, label]) => <button key={id} type="button" onClick={() => onSelect(id)} className="min-h-9 rounded-lg border border-line bg-raised/60 px-3 text-xs font-medium text-fg hover:border-violet/60">{label}</button>)}</div>
    <label className="mt-5 block text-sm font-medium text-fg" htmlFor="jump">Find anything</label>
    <select id="jump" className="mt-2 min-h-10 w-full rounded-lg border border-line bg-ink px-3 text-sm text-fg" value="" onChange={e => e.target.value && onSelect(e.target.value)}>
      <option value="">Choose a table, rule or document…</option>
      {(Object.keys(clusters) as Cluster[]).map(c => <optgroup key={c} label={clusters[c].label}>{nodes.filter(n => n.cluster === c).map(n => <option key={n.id} value={n.id}>{n.label}</option>)}</optgroup>)}
    </select>
  </div>;
}

function NodeDetails({ node, edges, byId, liveTotal, onSelect, onClose, onRemove }: { node: BrainNode; edges: BrainEdge[]; byId: Map<string, BrainNode>; liveTotal: number | null; onSelect: (id: string) => void; onClose: () => void; onRemove: (id: string) => void }) {
  const links = edges.filter(e => e.source === node.id || e.target === node.id).map(e => ({ other: byId.get(e.source === node.id ? e.target : e.source), label: e.label, out: e.source === node.id })).filter(l => l.other) as { other: BrainNode; label: string; out: boolean }[];
  const live = (node.id === "work_orders" || node.id === "mart_investigation") && liveTotal !== null;
  const color = clusters[node.cluster].color;
  const sourcePath = node.source && !node.added ? node.source.split(" ")[0] : null;
  return <div className="p-5" key={node.id}>
    <div className="flex items-start justify-between gap-3">
      <p className="flex items-center gap-2 text-xs text-muted"><span className="h-2 w-2 rounded-full" style={{ background: node.added ? "#fff" : color }} />{node.kind}</p>
      <button type="button" onClick={onClose} aria-label="Close details" className="-m-2 grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-raised hover:text-fg"><Icon name="x" /></button>
    </div>
    <h2 className="wide mt-1 break-words text-xl font-semibold text-fg">{node.label}</h2>
    <p className="mt-2 text-sm leading-6 text-muted">{node.description}</p>

    {node.definition && <div className="mt-4 rounded-xl border-l-2 border-amber bg-amber/5 px-4 py-3"><p className="text-xs font-medium text-amber">Definition</p><p className="mt-1 text-sm leading-6 text-fg">{node.definition}</p></div>}

    {node.rows !== undefined && <div className="mt-4 flex items-baseline gap-2"><span className="wide text-2xl font-semibold tabular-nums text-fg">{(live ? liveTotal! : node.rows).toLocaleString()}</span><span className="text-xs text-muted">rows · {live ? <span className="text-mint">live from the API</span> : node.rowsNote}</span></div>}

    {node.columns && <Section title={`Columns (${node.columns.length})`}><ul className="flex flex-wrap gap-1.5">{node.columns.map(c => <li key={c} className="rounded-md border border-line bg-ink/60 px-2 py-0.5 font-mono text-[11px] text-fg/90">{c}</li>)}</ul></Section>}

    {node.preview && node.preview.length > 0 && <Section title="First rows"><div className="overflow-x-auto rounded-lg border border-line"><table className="w-full text-left text-[11px]"><thead className="bg-raised/70 text-muted"><tr>{Object.keys(node.preview[0]).slice(0, 4).map(k => <th key={k} className="px-2 py-1.5 font-medium">{k}</th>)}</tr></thead><tbody>{node.preview.map((r, i) => <tr key={i} className="border-t border-line/60">{Object.keys(node.preview![0]).slice(0, 4).map(k => <td key={k} className="whitespace-nowrap px-2 py-1.5 text-fg/90">{String(r[k] ?? "")}</td>)}</tr>)}</tbody></table></div></Section>}

    {node.added === "reference" && node.text && <Section title="Text"><p className="max-h-40 overflow-y-auto whitespace-pre-line rounded-lg border border-line bg-ink/50 p-3 text-[13px] leading-5 text-fg/90">{node.text.slice(0, 1500)}{node.text.length > 1500 ? "…" : ""}</p></Section>}
    {node.url && <Section title="Link"><a href={node.url} target="_blank" rel="noopener noreferrer" className="break-all text-sm text-cyan underline-offset-2 hover:underline">{node.url}</a><p className="mt-1 text-xs text-faint">The demo saves the address only; it doesn&apos;t read the page.</p></Section>}

    <Section title={`Connects to (${links.length})`}>
      {links.length ? <ul className="space-y-1">{links.map((l, i) => <li key={i}><button type="button" onClick={() => onSelect(l.other.id)} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-raised/70">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: l.other.added ? "#fff" : clusters[l.other.cluster].color }} />
        <span className="min-w-0 flex-1"><span className="block truncate text-sm text-fg">{l.other.label}</span><span className="block truncate text-xs text-muted">{l.label}</span></span>
      </button></li>)}</ul> : <p className="text-sm text-muted">Nothing linked yet.</p>}
    </Section>

    {node.usedBy && node.usedBy.length > 0 && <Section title="Used by"><ul className="flex flex-wrap gap-1.5">{node.usedBy.map(u => <li key={u} className="rounded-full border border-violet/30 bg-violet/10 px-2.5 py-0.5 text-xs text-violet">{u}</li>)}</ul></Section>}

    {sourcePath && <p className="mt-5 text-xs text-faint">Source: <a href={repo + sourcePath} target="_blank" rel="noopener noreferrer" className="font-mono text-muted underline-offset-2 hover:text-fg hover:underline">{node.source}</a></p>}
    {node.added && <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-cyan/20 bg-cyan/5 px-3 py-2.5">
      <p className="flex items-center gap-2 text-xs text-cyan"><Icon name="lock" className="h-3.5 w-3.5" />Saved in your browser only · demo</p>
      <button type="button" onClick={() => onRemove(node.id)} className="min-h-8 rounded-md px-2 text-xs font-medium text-muted hover:text-ember">Remove</button>
    </div>}
  </div>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <div className="mt-5"><h3 className="mb-2 text-xs font-medium text-muted">{title}</h3>{children}</div>;
}

function AskBox({ nodes, edges, byId, answer, onAnswer, onSelect }: { nodes: BrainNode[]; edges: BrainEdge[]; byId: Map<string, BrainNode>; answer: Answer | null; onAnswer: (a: Answer | null) => void; onSelect: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [miss, setMiss] = useState(false);
  const run = (text: string) => { setQ(text); const a = ask(text, nodes, edges); setMiss(!a); onAnswer(a); };
  return <Panel className="mt-6" title="Ask the brain" aside="AI is off in this demo">
    <form onSubmit={e => { e.preventDefault(); run(q); }} className="flex flex-col gap-2 sm:flex-row">
      <label htmlFor="ask" className="sr-only">Question</label>
      <input id="ask" value={q} onChange={e => setQ(e.target.value)} placeholder="e.g. What counts as an overrun?" className="min-h-11 flex-1 rounded-lg border border-line bg-ink px-3.5 text-[15px] text-fg placeholder:text-faint focus:border-violet" />
      <button type="submit" className="min-h-11 rounded-lg bg-violet px-5 text-sm font-semibold text-ink hover:bg-violet/90">Look it up</button>
    </form>
    <div className="mt-3 flex flex-wrap gap-2">{examples.map(x => <button key={x} type="button" onClick={() => run(x)} className="min-h-9 rounded-full border border-line px-3 text-xs text-muted hover:border-violet/60 hover:text-fg">{x}</button>)}</div>

    {miss && <p className="mt-4 text-sm text-muted">Nothing in the map matches that yet. Try a table name, a rule like “overrun”, or add a reference that covers it.</p>}
    {answer && <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div>
        <p className="flex items-center gap-2 text-xs text-muted"><span className="h-2 w-2 rounded-full" style={{ background: clusters[answer.node.cluster].color }} />Best match · {answer.node.kind}</p>
        <button type="button" onClick={() => onSelect(answer.node.id)} className="wide mt-1 text-left text-lg font-semibold text-fg hover:text-violet">{answer.node.label}</button>
        <p className="mt-2 text-sm leading-6 text-fg/90">{answer.node.definition ?? answer.node.description}</p>
        {answer.others.length > 0 && <p className="mt-3 text-xs text-muted">Also related: {answer.others.map((o, i) => <span key={o.id}>{i > 0 && ", "}<button type="button" onClick={() => onSelect(o.id)} className="text-fg underline-offset-2 hover:underline">{o.label}</button></span>)}</p>}
      </div>
      <div>
        <p className="text-xs text-muted">How this reaches the AI investigation (lit up in the map)</p>
        <ol className="mt-2 flex flex-wrap items-center gap-1.5">{answer.path.map((id, i) => { const n = byId.get(id); return n && <li key={id} className="flex items-center gap-1.5">{i > 0 && <span className="text-cyan" aria-hidden>—</span>}<button type="button" onClick={() => onSelect(id)} className="rounded-md border border-cyan/30 bg-cyan/10 px-2 py-1 text-xs text-fg hover:border-cyan">{n.label}</button></li>; })}</ol>
        <p className="mt-3 text-xs leading-5 text-muted">This answer is a direct lookup in the map, no AI involved. In the full version, the matched definitions and this path are sent as context to the AI investigation, so its explanation of a job uses your rules and documents.</p>
      </div>
    </div>}
  </Panel>;
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    (ref.current?.querySelector<HTMLElement>("[data-body] input, [data-body] textarea") ?? ref.current?.querySelector<HTMLElement>("button"))?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("keydown", key); prev?.focus(); };
  }, [onClose]);
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/70 p-0 backdrop-blur-sm sm:items-center sm:p-6" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-white/10 bg-panel/95 shadow-2xl sm:rounded-2xl">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-panel/95 px-5 py-4 backdrop-blur"><h2 className="wide text-lg font-semibold text-fg">{title}</h2><button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-raised hover:text-fg"><Icon name="x" /></button></div>
      <div className="p-5" data-body>{children}</div>
    </div>
  </div>;
}

function LinkPicker({ suggestions, off, toggle }: { suggestions: Suggestion[]; off: Set<string>; toggle: (id: string) => void }) {
  if (!suggestions.length) return <p className="text-sm text-muted">No obvious links found. It will still be added, just unconnected.</p>;
  return <ul className="space-y-1.5">{suggestions.map(s => { const n = baseBoost.get(s.target); return n && <li key={s.target}><label className="flex cursor-pointer items-center gap-3 rounded-lg border border-line bg-ink/40 px-3 py-2 hover:border-violet/50">
    <input type="checkbox" checked={!off.has(s.target)} onChange={() => toggle(s.target)} className="h-4 w-4 accent-violet" />
    <span className="h-2 w-2 rounded-full" style={{ background: clusters[n.cluster].color }} />
    <span className="min-w-0 flex-1"><span className="block text-sm text-fg">{n.label}</span><span className="block truncate text-xs text-muted">{s.reason}</span></span>
  </label></li>; })}</ul>;
}

const inputCls = "w-full rounded-lg border border-line bg-ink px-3 py-2.5 text-sm text-fg placeholder:text-faint focus:border-violet";

function ReferenceDialog({ onClose, onAdd }: { onClose: () => void; onAdd: (r: { title: string; text: string; url: string; fileName?: string; links: Suggestion[] }) => void }) {
  const [title, setTitle] = useState(""); const [text, setText] = useState(""); const [url, setUrl] = useState(""); const [fileName, setFileName] = useState<string>();
  const [off, setOff] = useState(new Set<string>()); const [error, setError] = useState(""); const [reading, setReading] = useState(false);
  const suggestions = useMemo(() => matchText(`${title} ${text} ${url}`), [title, text, url]);
  const validUrl = !url || /^https?:\/\/\S+\.\S+/.test(url.trim());
  async function onFile(f: File | undefined) {
    if (!f) return; setError("");
    if (!/\.(md|txt|pdf)$/i.test(f.name)) { setError("Use a .md, .txt or .pdf file."); return; }
    if (f.size > 10 * 1024 * 1024) { setError("That file is over 10 MB. Try a smaller one."); return; }
    setReading(true);
    try { const t = await readFileText(f); if (!t.trim()) setError("Couldn't find any text in that file. Scanned PDFs have none to read."); setText(t); setFileName(f.name); if (!title) setTitle(f.name.replace(/\.[^.]+$/, "")); }
    catch { setError("Couldn't read that file. Try pasting the text instead."); }
    setReading(false);
  }
  return <Modal title="Add a reference" onClose={onClose}>
    <p className="text-sm leading-6 text-muted">A note, SOP or link that explains how work really happens. We look for tables, rules and terms it mentions and link it to them.</p>
    <div className="mt-4 space-y-3">
      <div><label htmlFor="ref-title" className="mb-1 block text-sm font-medium text-fg">Name <span className="font-normal text-faint">(optional)</span></label><input id="ref-title" className={inputCls} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Overtime approval SOP" /></div>
      <div><label htmlFor="ref-text" className="mb-1 block text-sm font-medium text-fg">Paste text</label><textarea id="ref-text" rows={6} className={inputCls} value={text} onChange={e => { setText(e.target.value); setFileName(undefined); }} placeholder="Paste a note or procedure…" /></div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="flex-1"><label htmlFor="ref-url" className="mb-1 block text-sm font-medium text-fg">Or a link</label><input id="ref-url" type="url" inputMode="url" className={inputCls} value={url} onChange={e => setUrl(e.target.value)} placeholder="https://…" />{!validUrl && <p className="mt-1 text-xs text-ember">Start the link with http:// or https://</p>}</div>
        <div className="sm:w-48"><span className="mb-1 block text-sm font-medium text-fg">Or a file</span><label className="flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-line px-3 text-sm text-muted hover:border-violet/60 hover:text-fg focus-within:border-violet"><Icon name="doc" />{reading ? "Reading…" : fileName ? "Replace file" : ".md, .txt or .pdf"}<input type="file" accept=".md,.txt,.pdf,text/plain,text/markdown,application/pdf" className="sr-only" onChange={e => onFile(e.target.files?.[0])} /></label></div>
      </div>
      {fileName && <p className="text-xs text-muted">Read from <span className="text-fg">{fileName}</span> · {text.length.toLocaleString()} characters</p>}
      {error && <p role="alert" className="text-sm text-ember">{error}</p>}
    </div>
    <h3 className="mb-2 mt-5 text-sm font-medium text-fg">Suggested links</h3>
    <LinkPicker suggestions={suggestions} off={off} toggle={id => setOff(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; })} />
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
      <p className="flex items-center gap-1.5 text-xs text-muted"><Icon name="lock" className="h-3.5 w-3.5 text-cyan" />Saved in your browser only · demo</p>
      <button type="button" disabled={(!text.trim() && !url.trim()) || !validUrl || reading} onClick={() => onAdd({ title, text, url, fileName, links: suggestions.filter(s => !off.has(s.target)) })} className="min-h-10 rounded-lg bg-violet px-5 text-sm font-semibold text-ink hover:bg-violet/90 disabled:cursor-not-allowed disabled:opacity-40">Add to brain</button>
    </div>
  </Modal>;
}

function WorkbookDialog({ onClose, onAdd }: { onClose: () => void; onAdd: (fileName: string, sheets: ParsedSheet[], links: Map<string, Suggestion[]>) => void }) {
  const [fileName, setFileName] = useState(""); const [sheets, setSheets] = useState<ParsedSheet[]>([]);
  const [off, setOff] = useState(new Set<string>()); const [error, setError] = useState(""); const [reading, setReading] = useState(false);
  const suggestions = useMemo(() => new Map(sheets.map(s => [s.name, matchColumns(s.columns)])), [sheets]);
  async function onFile(f: File | undefined) {
    if (!f) return; setError(""); setSheets([]);
    if (!/\.(xlsx|xls|csv)$/i.test(f.name)) { setError("Use an .xlsx, .xls or .csv file."); return; }
    if (f.size > 15 * 1024 * 1024) { setError("That workbook is over 15 MB. Try a smaller one."); return; }
    setReading(true);
    try { const s = await parseWorkbook(await f.arrayBuffer()); if (!s.length) setError("No sheets with a header row found."); setSheets(s); setFileName(f.name); }
    catch { setError("Couldn't read that workbook. Is it password-protected?"); }
    setReading(false);
  }
  const toggle = (k: string) => setOff(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  return <Modal title="Add an Excel workbook" onClose={onClose}>
    <p className="text-sm leading-6 text-muted">Each sheet becomes a table in the brain. We read the column names and suggest joins, so <span className="font-mono text-fg/90">work_order_id</span> links to Work orders. The file is read in your browser and never uploaded.</p>
    <label className="mt-4 flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line px-4 text-center text-sm text-muted hover:border-violet/60 hover:text-fg focus-within:border-violet">
      <Icon name="sheet" className="h-6 w-6 text-violet" />{reading ? "Reading workbook…" : fileName ? `${fileName} · choose another` : "Choose an .xlsx, .xls or .csv file"}
      <input type="file" accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" className="sr-only" onChange={e => onFile(e.target.files?.[0])} />
    </label>
    {error && <p role="alert" className="mt-3 text-sm text-ember">{error}</p>}
    {sheets.map(s => <div key={s.name} className="mt-5 rounded-xl border border-line p-4">
      <p className="flex items-baseline justify-between gap-2"><span className="font-semibold text-fg">{s.name}</span><span className="text-xs text-muted">{s.rows.toLocaleString()} rows · {s.columns.length} columns</span></p>
      <ul className="mt-2 flex flex-wrap gap-1.5">{s.columns.slice(0, 14).map(c => <li key={c} className="rounded-md border border-line bg-ink/60 px-2 py-0.5 font-mono text-[11px] text-fg/90">{c}</li>)}{s.columns.length > 14 && <li className="text-xs text-muted">+{s.columns.length - 14} more</li>}</ul>
      <h3 className="mb-2 mt-3 text-xs font-medium text-muted">Suggested links</h3>
      <LinkPicker suggestions={suggestions.get(s.name) ?? []} off={new Set([...off].filter(k => k.startsWith(`${s.name}|`)).map(k => k.split("|")[1]))} toggle={id => toggle(`${s.name}|${id}`)} />
    </div>)}
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
      <p className="flex items-center gap-1.5 text-xs text-muted"><Icon name="lock" className="h-3.5 w-3.5 text-cyan" />Saved in your browser only · demo</p>
      <button type="button" disabled={!sheets.length} onClick={() => onAdd(fileName, sheets, new Map(sheets.map(s => [s.name, (suggestions.get(s.name) ?? []).filter(x => !off.has(`${s.name}|${x.target}`))])))} className="min-h-10 rounded-lg bg-violet px-5 text-sm font-semibold text-ink hover:bg-violet/90 disabled:cursor-not-allowed disabled:opacity-40">{sheets.length ? `Add ${sheets.length} table${sheets.length === 1 ? "" : "s"}` : "Add tables"}</button>
    </div>
  </Modal>;
}
