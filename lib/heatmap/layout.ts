import { tradingDaysBefore } from '@/lib/market-data/trading-day';

/**
 * Heatmap geometry and colour, pure so scripts/test-heatmap.ts can check them.
 *
 * Own squarified treemap instead of Recharts' Treemap: Recharts lays children
 * over the whole parent rect, so a sector's name was drawn and then covered by
 * its own tiles. Laying the stocks out inside the sector rect minus a header
 * strip is what makes the sector names visible.
 */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Squarified layout (Bruls, Huizing, van Wijk 2000). Items with value <= 0 are dropped. */
export function squarify<T>(items: T[], value: (item: T) => number, rect: Rect): Array<Rect & { item: T }> {
  const nodes = items
    .map((item) => ({ item, v: value(item) }))
    .filter((n) => n.v > 0)
    .sort((a, b) => b.v - a.v);
  const total = nodes.reduce((s, n) => s + n.v, 0);
  const out: Array<Rect & { item: T }> = [];
  if (total <= 0 || rect.w <= 0 || rect.h <= 0) return out;

  const scale = (rect.w * rect.h) / total;
  let { x, y, w, h } = rect;
  let row: Array<{ item: T; a: number }> = [];

  const worst = (areas: number[], side: number) => {
    const s = areas.reduce((a, b) => a + b, 0);
    const max = Math.max(...areas);
    const min = Math.min(...areas);
    return Math.max((side * side * max) / (s * s), (s * s) / (side * side * min));
  };

  const flush = () => {
    const s = row.reduce((a, r) => a + r.a, 0);
    if (w >= h) {
      // Column along the short (vertical) side.
      const cw = s / h;
      let cy = y;
      for (const r of row) {
        const rh = r.a / cw;
        out.push({ item: r.item, x, y: cy, w: cw, h: rh });
        cy += rh;
      }
      x += cw;
      w -= cw;
    } else {
      const rh = s / w;
      let cx = x;
      for (const r of row) {
        const rw = r.a / rh;
        out.push({ item: r.item, x: cx, y, w: rw, h: rh });
        cx += rw;
      }
      y += rh;
      h -= rh;
    }
    row = [];
  };

  for (const n of nodes) {
    const a = n.v * scale;
    const side = Math.min(w, h);
    const areas = row.map((r) => r.a);
    if (row.length > 0 && worst([...areas, a], side) > worst(areas, side)) flush();
    row.push({ item: n.item, a });
  }
  if (row.length > 0) flush();
  return out;
}

// ─── Colour ──────────────────────────────────────────────────────────────────
// One diverging scale for every Color by mode: a dark neutral at 0 that grows
// into Signal Emerald or Signal Red at |score| = 1. The ends are darkened from
// DESIGN.md's signal tones so white tile text stays above 4.5:1 at every step
// (white on L 0.52 is ~5:1), and the same fills work on light and dark pages,
// as Finviz's do. The old six fixed steps painted -0.05% as red as -0.9%.

const ZERO = { l: 0.34, c: 0.004 };
const UP = { l: 0.53, c: 0.13, h: 163 };
const DOWN = { l: 0.52, c: 0.19, h: 25 };

export function heatFill(score: number): string {
  const t = Math.pow(Math.min(1, Math.abs(score)), 0.75);
  const end = score >= 0 ? UP : DOWN;
  const l = ZERO.l + (end.l - ZERO.l) * t;
  const c = ZERO.c + (end.c - ZERO.c) * t;
  return `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${end.h})`;
}

/** Stocks with no value for the chosen metric: neutral and striped, never coloured as a 0. */
export const NOT_RATED_FILL = `repeating-linear-gradient(135deg, oklch(${ZERO.l} ${ZERO.c} 260) 0 6px, oklch(0.30 0.004 260) 6px 12px)`;

// Paper and Night: the same score as a tint on the page's own card. No change is
// the card itself and full colour is just over half gain or loss, so the page's
// ink stays readable on every box (5:1 or better in both themes).
const softMix = (score: number) => Math.round(8 + 47 * Math.min(1, Math.abs(score)) ** 0.75);
export function softFill(score: number): string {
  if (score === 0) return 'var(--card)';
  return `color-mix(in oklab, var(${score > 0 ? '--gain' : '--loss'}) ${softMix(score)}%, var(--card))`;
}
export const NOT_RATED_SOFT = 'repeating-linear-gradient(135deg, var(--card) 0 6px, var(--border) 6px 7px)';

export type ColorBy = 'today' | 'high' | 'health' | 'yield' | 'pe';

export interface ColorInput {
  change: number;
  /** The move over the chosen timeframe; null when it has no base close. Absent = today's change. */
  move?: number | null;
  price: number;
  week52High?: number | null;
  healthScore?: number | null;
  dividendYield?: number | null;
  pe?: number | null;
}

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

/** Distance below the 52-week high in percent (0 at or above the high). */
export function pctFromHigh(s: ColorInput): number | null {
  if (!s.week52High || s.week52High <= 0 || !(s.price > 0)) return null;
  return Math.min(0, (s.price / s.week52High - 1) * 100);
}

/** Score in [-1, 1], or null when the stock has no value for this metric. */
export function colorScore(mode: ColorBy, s: ColorInput, tf: Timeframe = '1D'): number | null {
  switch (mode) {
    case 'today': {
      const m = s.move === undefined ? s.change : s.move;
      return m == null ? null : clamp(m / MOVE_SCALE[tf]);
    }
    case 'high': {
      const d = pctFromHigh(s);
      // At the high = full emerald, 15% below = neutral, 30%+ below = full red.
      return d == null ? null : clamp((d + 15) / 15);
    }
    case 'health':
      // Centred on a C (60): an A (85+) is full emerald, 35 and below full red.
      // S&P scores cluster around 75, so a 50 centre painted the whole map green.
      return s.healthScore == null ? null : clamp((s.healthScore - 60) / 25);
    case 'yield':
      // No yield on file means the company pays none: a real 0, not unrated.
      return clamp(((s.dividendYield ?? 0) * 100) / 4);
    case 'pe':
      // Negative or missing P/E (a loss, or no data) has no meaningful colour.
      return s.pe == null || s.pe <= 0 ? null : clamp((25 - s.pe) / 15);
  }
}

// ─── Timeframes ──────────────────────────────────────────────────────────────

export type Timeframe = '1D' | '1W' | '1M' | 'YTD';

/** The move that reads as full colour, near the 10th/90th percentile of S&P moves over each span (measured 2026-12-02). */
export const MOVE_SCALE: Record<Timeframe, number> = { '1D': 3, '1W': 6, '1M': 10, YTD: 30 };

/**
 * The session whose close a timeframe is measured from, for a live price on
 * `today` (YYYY-MM-DD, New York): 1W = 5 sessions before today's session,
 * 1M = 21 (a trading month), YTD = the last session of the previous year.
 * On a weekend or holiday "today's session" is the last one that traded.
 */
export function baseDate(tf: Exclude<Timeframe, '1D'>, today: string): string {
  if (tf === 'YTD') return tradingDaysBefore(`${Number(today.slice(0, 4)) - 1}-12-31`, 0);
  return tradingDaysBefore(today, tf === '1W' ? 5 : 21);
}
