import { baseEdges, baseNodes, type BrainEdge, type BrainNode, type Cluster } from "./graph-data";

export type Vec3 = [number, number, number];
export const SPHERE_RADIUS = 2.85;

const clusterDirections: Record<Cluster, Vec3> = {
  data: norm([-0.75, 0.35, 0.55]),
  rules: norm([0.85, 0.55, 0.15]),
  ai: norm([0.35, -0.65, 0.6]),
  refs: norm([-0.2, -0.35, -0.95]),
};

function norm(v: Vec3): Vec3 { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; }

/** Deterministic layout: each cluster occupies a cap of the sphere; nodes spread on a golden spiral inside it. */
export function layout(nodes: BrainNode[]): Map<string, Vec3> {
  const out = new Map<string, Vec3>();
  const byCluster = new Map<Cluster, BrainNode[]>();
  nodes.forEach(n => byCluster.set(n.cluster, [...(byCluster.get(n.cluster) ?? []), n]));
  byCluster.forEach((list, cluster) => {
    const [cx, cy, cz] = clusterDirections[cluster];
    // orthonormal basis around the cluster direction
    const up: Vec3 = Math.abs(cy) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = norm([up[1] * cz - up[2] * cy, up[2] * cx - up[0] * cz, up[0] * cy - up[1] * cx]);
    const v: Vec3 = [cy * u[2] - cz * u[1], cz * u[0] - cx * u[2], cx * u[1] - cy * u[0]];
    const sorted = [...list].sort((a, b) => (b.weight ?? 1) - (a.weight ?? 1));
    const spread = Math.min(1.05, 0.42 + sorted.length * 0.035);
    sorted.forEach((n, i) => {
      const t = sorted.length === 1 ? 0 : Math.sqrt((i + 0.5) / sorted.length);
      const angle = i * 2.39996 + hash(n.id) * 0.6;
      const a = t * spread;
      const dir = norm([cx + (u[0] * Math.cos(angle) + v[0] * Math.sin(angle)) * a, cy + (u[1] * Math.cos(angle) + v[1] * Math.sin(angle)) * a, cz + (u[2] * Math.cos(angle) + v[2] * Math.sin(angle)) * a]);
      const r = SPHERE_RADIUS * (0.72 + 0.28 * (1 - t) * 0.6 + hash(n.id + "r") * 0.22);
      out.set(n.id, [dir[0] * r, dir[1] * r, dir[2] * r]);
    });
  });
  return out;
}

// ---------- visitor additions (browser only) ----------
const KEY = "atlasops.brain.v1";
export type Added = { nodes: BrainNode[]; edges: BrainEdge[] };
export function loadAdded(): Added {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (v && Array.isArray(v.nodes) && Array.isArray(v.edges)) return v; } catch { /* ignore */ }
  return { nodes: [], edges: [] };
}
export function saveAdded(a: Added) {
  try { localStorage.setItem(KEY, JSON.stringify(a)); return true; } catch { return false; }
}
export function clearAdded() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }

// ---------- matching ----------
export type Suggestion = { target: string; reason: string };

/** Keyword/entity matching of free text against the base graph. */
export function matchText(text: string, nodes: BrainNode[] = baseNodes, limit = 6): Suggestion[] {
  const hay = ` ${text.toLowerCase().replace(/[^a-z0-9_\-. ]+/g, " ")} `;
  const scored = nodes.filter(n => !n.added).map(n => {
    let score = 0; let hit = "";
    for (const k of [n.label.toLowerCase(), ...(n.keywords ?? [])]) {
      const count = hay.split(k.toLowerCase()).length - 1;
      if (count > 0) { score += count * (k.length > 6 ? 2 : 1); if (!hit) hit = k; }
    }
    return { n, score, hit };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score || (b.n.weight ?? 1) - (a.n.weight ?? 1));
  return scored.slice(0, limit).map(x => ({ target: x.n.id, reason: `mentions “${x.hit}”` }));
}

const keyColumns: [RegExp, string, string][] = [
  [/^work_?order(_?id)?$|^wo(_?id)?$/, "work_orders", "work_order_id"],
  [/^crew(_?id)?$/, "crews", "crew_id"],
  [/^asset(_?id)?$/, "assets", "asset_id"],
  [/^location(_?id)?$/, "locations", "location_id"],
  [/^material(_?id)?$/, "materials", "material_id"],
  [/^snapshot(_?id)?$/, "work_order_snapshots", "snapshot_id"],
  [/^action(_?id)?$/, "action_proposals", "action_id"],
  [/^cost_?record(_?id)?$/, "cost_records", "cost_record_id"],
  [/^incident(_?id)?$/, "incidents", "incident_id"],
  [/^maintenance_?event(_?id)?$/, "maintenance_events", "maintenance_event_id"],
  [/^project(_?id)?$|^job(_?id)?$/, "projects", "project_id"],
  [/^change_?order(_?id)?$|^co(_?id)?$/, "change_orders", "change_order_id"],
  [/^sub(contractor)?(_?id)?$/, "subcontractors", "subcontractor_id"],
];
const softColumns: [RegExp, string, string][] = [
  [/hours|overtime/, "rule_labor", "looks like hours worked"],
  [/cost|amount|spend|price/, "rule_cost_variance", "looks like a cost"],
  [/shortage|stock|on_?hand/, "rule_shortage", "looks like stock levels"],
  [/approv|reviewer|sign_?off/, "rule_approval", "looks like an approval"],
  [/risk|probabilit|score/, "rule_risk_bands", "looks like a risk score"],
];

/** Suggest links for a sheet by column name: id columns become joins, others hint at rules. */
export function matchColumns(columns: string[]): Suggestion[] {
  const out = new Map<string, Suggestion>();
  for (const raw of columns) {
    const c = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
    const key = keyColumns.find(([re]) => re.test(c));
    if (key && !out.has(key[1])) { out.set(key[1], { target: key[1], reason: `joins on ${raw} = ${key[2]}` }); continue; }
    const soft = softColumns.find(([re]) => re.test(c));
    if (soft && !out.has(soft[1])) out.set(soft[1], { target: soft[1], reason: `${raw} ${soft[2]}` });
  }
  return [...out.values()];
}

// ---------- ask the brain (deterministic) ----------
export type Answer = { node: BrainNode; path: string[]; others: BrainNode[] };

export function neighbors(edges: BrainEdge[]) {
  const m = new Map<string, Set<string>>();
  edges.forEach(e => { if (!m.has(e.source)) m.set(e.source, new Set()); if (!m.has(e.target)) m.set(e.target, new Set()); m.get(e.source)!.add(e.target); m.get(e.target)!.add(e.source); });
  return m;
}

export function shortestPath(from: string, to: string, edges: BrainEdge[]): string[] {
  if (from === to) return [from];
  const adj = neighbors(edges); const prev = new Map<string, string>([[from, ""]]); const queue = [from];
  while (queue.length) { const cur = queue.shift()!; for (const n of adj.get(cur) ?? []) { if (prev.has(n)) continue; prev.set(n, cur); if (n === to) { const path = [to]; let p = cur; while (p) { path.unshift(p); p = prev.get(p)!; } return path; } queue.push(n); } }
  return [from];
}

export function ask(question: string, nodes: BrainNode[], edges: BrainEdge[]): Answer | null {
  const q = question.toLowerCase();
  if (q.trim().length < 2) return null;
  const words = q.replace(/[^a-z0-9_. ]+/g, " ").split(/\s+/).filter(w => w.length > 2 && !STOP.has(w));
  const scored = nodes.map(n => {
    let s = 0;
    for (const k of [n.label.toLowerCase(), ...(n.keywords ?? [])]) if (q.includes(k.toLowerCase())) s += 3 + k.length / 6;
    const text = `${n.label} ${n.description} ${n.definition ?? ""} ${(n.columns ?? []).join(" ")}`.toLowerCase();
    for (const w of words) if (text.includes(w)) s += 0.6;
    if (n.definition) s *= 1.15;
    return { n, s };
  }).filter(x => x.s > 1).sort((a, b) => b.s - a.s || (b.n.weight ?? 1) - (a.n.weight ?? 1));
  if (!scored.length) return null;
  const best = scored[0].n;
  // Show the route this context takes to the AI investigation; that's what the full version sends.
  const path = shortestPath(best.id, best.id === "ai_investigation" ? "mart_investigation" : "ai_investigation", edges);
  return { node: best, path, others: scored.slice(1, 4).map(x => x.n) };
}
const STOP = new Set(["what", "which", "where", "when", "does", "the", "and", "for", "how", "why", "this", "that", "from", "with", "into", "come", "comes", "are", "is", "count", "counts", "job", "use", "used"]);

export { baseEdges, baseNodes };
