// Drag-to-rotate with inertia, adapted from the snapbiz.ai hero graph (graph-drag-state.ts).
const maxPitch = Math.PI / 4;

export class DragController {
  active = false;
  didDrag = false;
  pitch: number;
  yaw = 0;
  private pointerId: number | null = null;
  private lastX = 0;
  private lastY = 0;
  private lastTime = 0;
  private vPitch = 0;
  private vYaw = 0;

  constructor(initialPitch = 0.3) { this.pitch = initialPitch; }

  start(id: number, x: number, y: number, t: number) { this.active = true; this.didDrag = false; this.pointerId = id; this.lastX = x; this.lastY = y; this.lastTime = t; this.vPitch = 0; this.vYaw = 0; }
  move(id: number, x: number, y: number, t: number) {
    if (!this.active || this.pointerId !== id) return;
    const dx = x - this.lastX, dy = y - this.lastY, dt = Math.max(8, t - this.lastTime);
    if (this.didDrag || Math.hypot(dx, dy) >= 4) this.didDrag = true;
    if (this.didDrag) {
      const k = 0.006;
      this.yaw += dx * k;
      this.pitch = Math.max(-maxPitch, Math.min(maxPitch, this.pitch + dy * k));
      this.vYaw = (dx * k * 1000) / dt;
      this.vPitch = (dy * k * 1000) / dt;
    }
    this.lastX = x; this.lastY = y; this.lastTime = t;
  }
  end(id: number) { if (this.pointerId !== id) return false; this.active = false; this.pointerId = null; return true; }
  cancel() { this.active = false; this.pointerId = null; this.vPitch = 0; this.vYaw = 0; }
  /** Applies inertia, then a slow idle spin once the fling has died down. */
  advance(dt: number, reducedMotion: boolean, idleSpeed: number) {
    if (this.active) return;
    if (reducedMotion) { this.vPitch = 0; this.vYaw = 0; return; }
    this.yaw += this.vYaw * dt;
    this.pitch = Math.max(-maxPitch, Math.min(maxPitch, this.pitch + this.vPitch * dt));
    const f = Math.exp(-5.5 * dt);
    this.vYaw *= f; this.vPitch *= f;
    if (Math.abs(this.vYaw) < 0.003 && Math.abs(this.vPitch) < 0.003) { this.vYaw = 0; this.vPitch = 0; this.yaw += dt * idleSpeed; }
  }
}

export const sceneConfig = { fov: 44, distance: 8, idleSpeed: 0.17, restingPitch: 0.3, flyInMs: 1400 } as const;

export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

/** Label placement with simple overlap culling. Returns the set of ids to show. */
export function placeLabels(items: { id: string; x: number; y: number; w: number; priority: number; depth: number }[], max: number) {
  const sorted = [...items].sort((a, b) => b.priority - a.priority || a.depth - b.depth);
  const placed: { x: number; y: number; w: number }[] = [];
  const show = new Set<string>();
  for (const it of sorted) {
    if (show.size >= max && it.priority < 3) break;
    const clash = placed.some(p => Math.abs(p.x - it.x) < (p.w + it.w) / 2 + 4 && Math.abs(p.y - it.y) < 20);
    if (clash && it.priority < 3) continue;
    placed.push(it); show.add(it.id);
  }
  return show;
}
