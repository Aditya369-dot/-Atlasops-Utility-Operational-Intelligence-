"use client";

import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useMemo, useRef, type RefObject } from "react";
import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, Group, MathUtils, Mesh, MeshBasicMaterial, PerspectiveCamera, Sprite, SpriteMaterial, Vector3 } from "three";
import { clusters, type BrainEdge, type BrainNode } from "@/lib/brain/graph-data";
import { SPHERE_RADIUS, type Vec3 } from "@/lib/brain/brain";
import { DragController, easeOutCubic, placeLabels, sceneConfig } from "./drag";
import { edgeKey } from "./edge-key";
import { colors } from "@/lib/tokens";

export type SceneProps = {
  nodes: BrainNode[];
  edges: BrainEdge[];
  positions: Map<string, Vec3>;
  selectedId: string | null;
  hoveredId: string | null;
  highlight: Set<string>;
  pathEdges: Set<string>;
  spawn: Map<string, number>;
  reducedMotion: boolean;
  compact: boolean;
  running: boolean;
  drag: RefObject<DragController>;
  labels: RefObject<Map<string, HTMLDivElement>>;
  onSelect: (id: string | null) => void;
  onHover: (id: string | null) => void;
};


function glowTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d")!; const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,0.9)"); grad.addColorStop(0.25, "rgba(255,255,255,0.35)"); grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

function Graph(props: SceneProps) {
  const { nodes, edges, positions, selectedId, hoveredId, highlight, pathEdges, spawn, reducedMotion, compact, drag, labels, onSelect, onHover } = props;
  const group = useRef<Group>(null);
  const meshes = useRef(new Map<string, Mesh>());
  const halos = useRef(new Map<string, Sprite>());
  const { size } = useThree();
  const texture = useMemo(() => glowTexture(), []);
  const lineGeo = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(edges.length * 6), 3));
    g.setAttribute("color", new BufferAttribute(new Float32Array(edges.length * 6), 3));
    return g;
  }, [edges]);
  const tmp = useMemo(() => ({ v: new Vector3(), c: new Color(), base: new Color(colors.line), hot: new Color(colors.cyan), dim: new Color(colors.raised) }), []);
  const current = useRef(new Map<string, Vec3>());

  useFrame(({ camera, clock }, delta) => {
    const g = group.current; if (!g || !(camera instanceof PerspectiveCamera)) return;
    const d = drag.current;
    d.advance(Math.min(delta, 0.05), reducedMotion, sceneConfig.idleSpeed * (selectedId || hoveredId ? 0.2 : 1));
    g.rotation.x = MathUtils.damp(g.rotation.x, d.pitch, reducedMotion ? 20 : 11, delta);
    g.rotation.y = MathUtils.damp(g.rotation.y, d.yaw, reducedMotion ? 20 : 11, delta);
    if (!reducedMotion && !d.active) g.position.y = Math.sin(clock.elapsedTime * 0.55) * 0.04;
    const halfFov = Math.tan(MathUtils.degToRad(camera.fov) / 2);
    const fit = (SPHERE_RADIUS + (compact ? 0.15 : 0.5)) / (halfFov * Math.min(1, camera.aspect));
    camera.position.z = MathUtils.damp(camera.position.z, Math.max(sceneConfig.distance, fit), 4, delta);
    camera.updateMatrixWorld(); g.updateMatrixWorld();

    const now = performance.now();
    const focus = highlight.size > 0;
    const labelItems: { id: string; x: number; y: number; w: number; priority: number; depth: number }[] = [];
    const screen = new Map<string, [number, number, number]>();
    for (const n of nodes) {
      const target = positions.get(n.id); if (!target) continue;
      const born = spawn.get(n.id);
      let p: Vec3 = target;
      if (born !== undefined && !reducedMotion) {
        const t = Math.min(1, (now - born) / sceneConfig.flyInMs);
        if (t < 1) { const k = easeOutCubic(t); p = [target[0] * (3.4 - 2.4 * k), target[1] * (3.4 - 2.4 * k) + (1 - k) * 2, target[2] * (3.4 - 2.4 * k)]; }
      }
      current.current.set(n.id, p);
      const mesh = meshes.current.get(n.id); const halo = halos.current.get(n.id);
      if (mesh) mesh.position.set(p[0], p[1], p[2]);
      if (halo) halo.position.set(p[0], p[1], p[2]);
      tmp.v.set(p[0], p[1], p[2]).applyMatrix4(g.matrixWorld);
      const depth = MathUtils.clamp((tmp.v.z + SPHERE_RADIUS) / (2 * SPHERE_RADIUS), 0, 1); // 1 = nearest
      const isKey = n.id === selectedId || n.id === hoveredId || highlight.has(n.id);
      let alpha = 0.28 + 0.72 * depth;
      if (focus && !isKey) alpha *= 0.28;
      if (mesh) { const m = mesh.material as MeshBasicMaterial; m.opacity = isKey ? 1 : alpha; const s = n.id === selectedId ? 1.45 : n.id === hoveredId ? 1.25 : 1; mesh.scale.setScalar(MathUtils.damp(mesh.scale.x, s, 10, delta)); }
      if (halo) { (halo.material as SpriteMaterial).opacity = (isKey ? 0.95 : 0.45) * alpha + (n.added ? 0.25 : 0); }
      tmp.v.project(camera);
      const x = (tmp.v.x * 0.5 + 0.5) * size.width, y = (-tmp.v.y * 0.5 + 0.5) * size.height;
      screen.set(n.id, [x, y, alpha]);
      const priority = n.id === selectedId ? 5 : n.id === hoveredId ? 4 : highlight.has(n.id) ? (pathEdges.size ? 3 : 2.5) : n.added ? 3 : (n.weight ?? 1) >= 3 ? 2 : (n.weight ?? 1) >= 2 ? 1 : 0;
      labelItems.push({ id: n.id, x, y, w: n.label.length * 6.6 + 18, priority, depth: -depth });
    }
    // edges
    const pos = lineGeo.getAttribute("position") as BufferAttribute; const col = lineGeo.getAttribute("color") as BufferAttribute;
    edges.forEach((e, i) => {
      const a = current.current.get(e.source), b = current.current.get(e.target); if (!a || !b) return;
      pos.setXYZ(i * 2, a[0], a[1], a[2]); pos.setXYZ(i * 2 + 1, b[0], b[1], b[2]);
      const hot = pathEdges.has(edgeKey(e.source, e.target)) || (selectedId !== null && (e.source === selectedId || e.target === selectedId));
      tmp.c.copy(hot ? tmp.hot : focus ? tmp.dim : tmp.base);
      col.setXYZ(i * 2, tmp.c.r, tmp.c.g, tmp.c.b); col.setXYZ(i * 2 + 1, tmp.c.r, tmp.c.g, tmp.c.b);
    });
    pos.needsUpdate = true; col.needsUpdate = true;
    // labels (DOM overlay)
    const show = placeLabels(labelItems.filter(l => (screen.get(l.id)?.[2] ?? 0) > 0.35 || l.priority >= 3), compact ? 6 : 15);
    labels.current?.forEach((el, id) => {
      const s = screen.get(id);
      if (!s || !show.has(id)) { el.style.opacity = "0"; return; }
      el.style.opacity = String(Math.min(1, s[2] + 0.15));
      const half = el.offsetWidth / 2;
      const x = Math.min(Math.max(s[0], half + 4), size.width - half - 4);
      el.style.transform = `translate(${x}px, ${s[1]}px) translate(-50%, -150%)`;
    });
  });

  const hoverIn = (id: string) => (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); onHover(id); document.body.style.cursor = "pointer"; };
  const hoverOut = () => { onHover(null); document.body.style.cursor = "auto"; };
  const click = (id: string) => (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); if (drag.current.didDrag) return; onSelect(id); };

  return <group ref={group}>
    <lineSegments geometry={lineGeo}>
      <lineBasicMaterial vertexColors transparent opacity={0.75} depthWrite={false} />
    </lineSegments>
    {nodes.map(n => {
      const color = clusters[n.cluster].color;
      const r = 0.07 + (n.weight ?? 1) * 0.03 + (n.added ? 0.03 : 0);
      return <group key={n.id}>
        <sprite ref={el => { if (el) halos.current.set(n.id, el); else halos.current.delete(n.id); }} scale={[r * 7, r * 7, 1]}>
          <spriteMaterial map={texture} color={color} transparent blending={AdditiveBlending} depthWrite={false} />
        </sprite>
        <mesh ref={el => { if (el) meshes.current.set(n.id, el); else meshes.current.delete(n.id); }} onClick={click(n.id)} onPointerOver={hoverIn(n.id)} onPointerOut={hoverOut}>
          <sphereGeometry args={[r, 20, 20]} />
          <meshBasicMaterial color={n.added ? "#ffffff" : color} transparent />
        </mesh>
      </group>;
    })}
  </group>;
}

export default function BrainScene(props: SceneProps) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return <Canvas
    camera={{ fov: sceneConfig.fov, position: [0, 0, sceneConfig.distance], near: 0.5, far: 40 }}
    frameloop={props.running ? "always" : "never"}
    dpr={props.compact ? [1, 1.25] : [1, 1.75]}
    gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
    onPointerDown={e => { start.current = { x: e.clientX, y: e.clientY }; }}
    onPointerMissed={e => { const s = start.current; start.current = null; if (!s || Math.hypot(e.clientX - s.x, e.clientY - s.y) < 5) props.onSelect(null); }}
  >
    <Graph {...props} />
  </Canvas>;
}
