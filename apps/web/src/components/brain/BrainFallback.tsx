"use client";

import { useEffect, useRef } from "react";
import { clusters } from "@/lib/brain/graph-data";
import { SPHERE_RADIUS, type Vec3 } from "@/lib/brain/brain";
import { easeOutCubic, placeLabels, sceneConfig } from "./drag";
import type { SceneProps } from "./BrainScene";
import { edgeKey } from "./edge-key";
import { colors } from "@/lib/tokens";

/** Canvas 2D renderer for browsers without WebGL. It projects the same 3D layout with a perspective camera. */
export default function BrainFallback(props: SceneProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef(props);
  useEffect(() => { live.current = props; });
  const hits = useRef<{ id: string; x: number; y: number; r: number }[]>([]);

  useEffect(() => {
    const canvas = ref.current; if (!canvas) return;
    const ctx = canvas.getContext("2d")!; let raf = 0; let last = performance.now();
    const draw = (now: number) => {
      const p = live.current; const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const dpr = Math.min(2, window.devicePixelRatio || 1); const w = canvas.clientWidth, h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
      const d = p.drag.current; d.advance(dt, p.reducedMotion, sceneConfig.idleSpeed * (p.selectedId ? 0.2 : 1));
      const cy = Math.cos(d.yaw), sy = Math.sin(d.yaw), cp = Math.cos(d.pitch), sp = Math.sin(d.pitch);
      const focal = (Math.min(w, h) / 2) / Math.tan((sceneConfig.fov * Math.PI) / 360) * 0.95;
      const proj = new Map<string, [number, number, number, number]>();
      for (const n of p.nodes) {
        let v = p.positions.get(n.id); if (!v) continue;
        const born = p.spawn.get(n.id);
        if (born !== undefined && !p.reducedMotion) { const t = Math.min(1, (now - born) / sceneConfig.flyInMs); if (t < 1) { const k = easeOutCubic(t); v = [v[0] * (3.4 - 2.4 * k), v[1] * (3.4 - 2.4 * k), v[2] * (3.4 - 2.4 * k)] as Vec3; } }
        const x1 = v[0] * cy + v[2] * sy, z1 = -v[0] * sy + v[2] * cy;
        const y2 = v[1] * cp - z1 * sp, z2 = v[1] * sp + z1 * cp;
        const zc = sceneConfig.distance - z2; const s = focal / zc;
        proj.set(n.id, [w / 2 + x1 * s, h / 2 - y2 * s, s, Math.max(0, Math.min(1, (z2 + SPHERE_RADIUS) / (2 * SPHERE_RADIUS)))]);
      }
      const focus = p.highlight.size > 0;
      for (const e of p.edges) {
        const a = proj.get(e.source), b = proj.get(e.target); if (!a || !b) continue;
        const hot = p.pathEdges.has(edgeKey(e.source, e.target)) || (p.selectedId !== null && (e.source === p.selectedId || e.target === p.selectedId));
        ctx.strokeStyle = hot ? "rgba(91,214,234,0.95)" : focus ? "rgba(106,100,160,0.35)" : "rgba(106,100,160,0.55)"; ctx.lineWidth = hot ? 1.8 : 1.15;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }
      const order = [...p.nodes].sort((a, b) => (proj.get(a.id)?.[3] ?? 0) - (proj.get(b.id)?.[3] ?? 0));
      hits.current = [];
      const labelItems: { id: string; x: number; y: number; w: number; priority: number; depth: number }[] = [];
      for (const n of order) {
        const q = proj.get(n.id); if (!q) continue;
        const key = n.id === p.selectedId || p.highlight.has(n.id);
        let alpha = 0.28 + 0.72 * q[3]; if (focus && !key) alpha *= 0.28; if (key) alpha = 1;
        const r = (0.07 + (n.weight ?? 1) * 0.03) * q[2] * 0.6 * (n.id === p.selectedId ? 1.45 : 1);
        const glow = ctx.createRadialGradient(q[0], q[1], 0, q[0], q[1], r * 3); glow.addColorStop(0, clusters[n.cluster].color); glow.addColorStop(1, "rgba(0,0,0,0)"); ctx.globalAlpha = alpha * 0.4; ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(q[0], q[1], r * 3, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = alpha; ctx.fillStyle = n.added ? "#ffffff" : clusters[n.cluster].color; ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1; hits.current.push({ id: n.id, x: q[0], y: q[1], r: Math.max(10, r * 1.6) });
        labelItems.push({ id: n.id, x: q[0], y: q[1], w: n.label.length * 6.6 + 18, priority: n.id === p.selectedId ? 5 : n.added || (key && p.pathEdges.size) ? 3 : key ? 2.5 : (n.weight ?? 1) >= 3 ? 2 : (n.weight ?? 1) - 1, depth: -q[3] });
      }
      const show = placeLabels(labelItems, p.compact ? 6 : 15);
      ctx.font = "500 12px system-ui, sans-serif"; ctx.textAlign = "center";
      for (const l of labelItems) if (show.has(l.id)) { const n = p.nodes.find(x => x.id === l.id)!; ctx.fillStyle = "rgba(15,13,30,0.78)"; const tw = ctx.measureText(n.label).width + 12; ctx.fillRect(l.x - tw / 2, l.y - 30, tw, 18); ctx.fillStyle = colors.fg; ctx.fillText(n.label, l.x, l.y - 17); }
      if (p.running) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [props.running]);

  const pick = (x: number, y: number) => { let best: string | null = null; let bd = Infinity; for (const h of hits.current) { const dd = Math.hypot(h.x - x, h.y - y); if (dd < h.r && dd < bd) { bd = dd; best = h.id; } } return best; };
  return <canvas ref={ref} className="h-full w-full" onClick={e => { if (props.drag.current.didDrag) return; const r = e.currentTarget.getBoundingClientRect(); props.onSelect(pick(e.clientX - r.left, e.clientY - r.top)); }} />;
}
