"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { clusters } from "@/lib/brain/graph-data";
import type { SceneProps } from "./BrainScene";
import { DragController, sceneConfig } from "./drag";

const BrainScene = dynamic(() => import("./BrainScene"), { ssr: false, loading: () => <Loading /> });
const BrainFallback = dynamic(() => import("./BrainFallback"), { ssr: false, loading: () => <Loading /> });

function Loading() {
  return <div className="grid h-full place-items-center"><div className="flex flex-col items-center gap-3 text-sm text-muted"><span className="h-10 w-10 animate-spin rounded-full border-2 border-line border-t-violet motion-reduce:animate-none" />Loading the 3D brain…</div></div>;
}

type Props = Omit<SceneProps, "drag" | "labels" | "reducedMotion" | "compact" | "running">;

export function BrainGraph(props: Props) {
  const [mode, setMode] = useState<"checking" | "webgl" | "fallback">("checking");
  const [reducedMotion, setReducedMotion] = useState(false);
  const [compact, setCompact] = useState(false);
  const [running, setRunning] = useState(true);
  const wrap = useRef<HTMLDivElement>(null);
  const drag = useRef(new DragController(sceneConfig.restingPitch));
  const labels = useRef(new Map<string, HTMLDivElement>());

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", sync);
    const id = requestAnimationFrame(() => {
      sync();
      setCompact(window.matchMedia("(max-width: 639px)").matches);
      let webgl = false;
      try { const c = document.createElement("canvas"); webgl = !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl"))); } catch { webgl = false; }
      const forced = new URLSearchParams(window.location.search).get("renderer");
      setMode(forced === "2d" ? "fallback" : webgl ? "webgl" : "fallback");
    });
    return () => { cancelAnimationFrame(id); mq.removeEventListener("change", sync); document.body.style.cursor = "auto"; };
  }, []);

  // Stop rendering while offscreen or in a hidden tab.
  useEffect(() => {
    const el = wrap.current; let inView = true; let visible = true;
    const update = () => setRunning(inView && visible);
    const onVis = () => { visible = document.visibilityState === "visible"; update(); };
    document.addEventListener("visibilitychange", onVis);
    const io = el && typeof IntersectionObserver !== "undefined" ? new IntersectionObserver(([e]) => { inView = e.isIntersecting; update(); }, { threshold: 0.01 }) : null;
    if (el && io) io.observe(el);
    return () => { document.removeEventListener("visibilitychange", onVis); io?.disconnect(); };
  }, []);

  const sceneProps: SceneProps = { ...props, drag, labels, reducedMotion, compact, running };
  return <div ref={wrap} className="relative h-full w-full touch-pan-y select-none overflow-hidden"
    role="group" aria-label="Interactive 3D map of AtlasOps data, rules, model and references. Drag to rotate, select a node for details."
    onPointerDownCapture={e => { drag.current.start(e.pointerId, e.clientX, e.clientY, e.timeStamp); }}
    onPointerMove={e => { drag.current.move(e.pointerId, e.clientX, e.clientY, e.timeStamp); if (drag.current.didDrag && !e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId); }}
    onPointerUp={e => { if (drag.current.end(e.pointerId) && e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId); }}
    onPointerCancel={() => drag.current.cancel()}
    style={{ cursor: "grab" }}
  >
    {mode === "webgl" && <BrainScene {...sceneProps} />}
    {mode === "fallback" && <BrainFallback {...sceneProps} />}
    {mode === "checking" && <Loading />}
    {mode === "webgl" && <div aria-hidden className="pointer-events-none absolute inset-0">
      {props.nodes.map(n => <div key={n.id} ref={el => { if (el) labels.current.set(n.id, el); else labels.current.delete(n.id); }} className="absolute left-0 top-0 whitespace-nowrap rounded-md border border-white/10 bg-ink/70 px-2 py-0.5 text-[12px] font-medium text-fg opacity-0 backdrop-blur-sm" style={{ borderColor: n.id === props.selectedId ? clusters[n.cluster].color : undefined }}>{n.added && <span className="mr-1 text-[10px] text-cyan">new</span>}{n.label}</div>)}
    </div>}
    <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_40%,rgba(15,13,30,0.6)_100%)]" aria-hidden />
    <ul className="sr-only">{props.nodes.map(n => <li key={n.id}><button type="button" onClick={() => props.onSelect(n.id)}>{n.label}, {clusters[n.cluster].label}</button></li>)}</ul>
  </div>;
}
