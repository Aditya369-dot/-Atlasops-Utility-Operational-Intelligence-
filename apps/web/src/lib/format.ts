import { colors } from "./tokens";

const money0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });

export const currency = (v: string | number) => money0.format(Number(v));
export const currencyShort = (v: string | number) => compact.format(Number(v));
export const pct = (v: string | number, digits = 1) => `${(Number(v) * 100).toFixed(digits)}%`;
export const signedPct = (v: string | number, digits = 1) => { const n = Number(v) * 100; return `${n > 0 ? "+" : ""}${n.toFixed(digits)}%`; };
const acronyms = (s: string) => s.replace(/\bmep\b/gi, "MEP").replace(/\brfi\b/gi, "RFI");
export const humanize = (v: string) => { const s = acronyms(v.replaceAll("_", " ")); return s.charAt(0).toUpperCase() + s.slice(1); };
export const lower = (v: string) => acronyms(v.replaceAll("_", " "));
export const shortDate = (v: string) => new Date(v).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
export const dateTime = (v: string) => new Date(v).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Accepts "1776", "wo-1776", "WO-001776" and returns the canonical id. */
export function normalizeWorkOrderId(input: string): string | null {
  const digits = input.trim().replace(/^wo-?/i, "");
  if (!/^\d{1,6}$/.test(digits)) return null;
  return `WO-${digits.padStart(6, "0")}`;
}

export type Band = "low" | "medium" | "high";
export const bandColor: Record<Band, string> = { low: colors.mint, medium: colors.amber, high: colors.ember };
export const bandLabel: Record<Band, string> = { low: "Low risk", medium: "Medium risk", high: "High risk" };
