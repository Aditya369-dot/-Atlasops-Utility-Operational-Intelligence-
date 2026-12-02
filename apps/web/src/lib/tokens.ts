/**
 * AtlasOps color tokens. Keep in sync with apps/web/src/app/globals.css.
 * Body/numbers/labels are tuned for WCAG AA (4.5:1) on ink, panel and raised;
 * primary numbers aim higher. Accents stay in the same roles: ember = overrun,
 * cyan = model/risk, violet = action.
 */
export const colors = {
  ink: "#0F0D1E",
  panel: "#201C3A",
  raised: "#2F2A52",
  line: "#6A64A0",
  fg: "#F5F3FC",
  muted: "#B7B4D0",
  faint: "#A09CBE",
  violet: "#A898FF",
  violetHover: "#B8ABFF",
  cyan: "#5BD6EA",
  ember: "#FF8F72",
  amber: "#F2B84B",
  mint: "#4ADE9B",
  refs: "#FF8FB1",
  other: "#8B86B0",
} as const;

export type ColorToken = keyof typeof colors;
