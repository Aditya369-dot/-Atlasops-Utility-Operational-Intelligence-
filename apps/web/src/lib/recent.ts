const KEY = "atlasops.recentWorkOrders";
export function rememberWorkOrder(id: string) {
  try { const list = recentWorkOrders().filter(x => x !== id); localStorage.setItem(KEY, JSON.stringify([id, ...list].slice(0, 12))); } catch { /* storage unavailable */ }
}
export function recentWorkOrders(): string[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v.filter(x => typeof x === "string") : []; } catch { return []; }
}
