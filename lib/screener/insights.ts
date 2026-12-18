/**
 * The new screener's phase 2 (direction A): the four figures over the whole
 * result and Bull's watch-outs. Every number is worked out from the rows the
 * screener returned, by fixed rules: no model writes these. Pure, so
 * `npx tsx scripts/test-screener-sentence.ts` checks it. Text is i18n keys in
 * 'tools' (scrNextFig_*, scrNextNote_*); the caller formats with `Fmt`.
 *
 * Units, as /api/screener returns them: dividend_yield, payout_ratio and
 * profit_margin are fractions (0.025 = 2.5%); revenue_growth_yoy is already a
 * percent (12.3 = 12.3%); market_cap is dollars.
 */
import type { CondId } from './sentence';

export interface InsightRow {
  ticker: string;
  name: string;
  sector: string | null;
  market_cap: number | null;
  pe_ratio: number | null;
  pb_ratio: number | null;
  beta: number | null;
  dividend_yield: number | null;
  payout_ratio: number | null;
  profit_margin: number | null;
  revenue_growth_yoy: number | null;
  health_score: number | null;
}

export interface Fmt {
  /** A percent that is already ×100: pct(2.5) = "2.5%". */
  pct: (v: number, digits?: number) => string;
  /** Signed percent: "+12.3%". */
  signed: (v: number) => string;
  num: (v: number, digits?: number) => string;
  cap: (dollars: number) => string;
  /** "A, B and C" in the reader's language. */
  list: (names: string[]) => string;
  name: (row: InsightRow) => string;
}

export interface Text { key: string; values: Record<string, string | number> }
export interface Figure { id: string; label: Text; value: string; sub: Text; tip: Text }

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const vals = (rows: InsightRow[], pick: (r: InsightRow) => number | null) =>
  rows.map(pick).filter((v): v is number => v != null && Number.isFinite(v));

export const healthWord = (h: number) => (h >= 85 ? 'strong' : h >= 70 ? 'good' : h >= 55 ? 'fair' : 'weak');

/** The most common sector, ties broken by name so the answer is stable. */
function topSector(rows: InsightRow[]): { name: string; n: number } | null {
  const by = new Map<string, number>();
  for (const r of rows) if (r.sector) by.set(r.sector, (by.get(r.sector) ?? 0) + 1);
  const best = [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return best ? { name: best[0], n: best[1] } : null;
}

const fig = (id: string, value: string, values: Record<string, string | number> = {}): Figure => ({
  id,
  label: { key: `scrNextFig_${id}`, values: {} },
  value,
  sub: { key: `scrNextFig_${id}_sub`, values },
  tip: { key: `scrNextFig_${id}_tip`, values: {} },
});

/** One figure for a condition's own number: a dividend screen shows typical pay. */
function metricFigure(id: CondId, rows: InsightRow[], f: Fmt): Figure | null {
  const typical = (pick: (r: InsightRow) => number | null) => median(vals(rows, pick));
  switch (id) {
    case 'divYield': { const m = typical((r) => (r.dividend_yield ? r.dividend_yield * 100 : null)); return m == null ? null : fig('pay', f.pct(m, 1)); }
    case 'revenueGrowth': { const m = typical((r) => r.revenue_growth_yoy); return m == null ? null : fig('growth', f.signed(m)); }
    case 'profitMargin': { const m = typical((r) => (r.profit_margin != null ? r.profit_margin * 100 : null)); return m == null ? null : fig('margin', f.pct(m, 1)); }
    case 'pe': return peFigure(rows, f);
    case 'pb': { const m = typical((r) => (r.pb_ratio != null && r.pb_ratio > 0 ? r.pb_ratio : null)); return m == null ? null : fig('pb', f.num(m, 1)); }
    case 'beta': { const m = typical((r) => r.beta); return m == null ? null : fig('beta', f.num(m, 2)); }
    case 'marketCap': return sizeFigure(rows, f);
    default: return null;
  }
}

/** Companies losing money have no meaningful P/E, so the typical one is of the profitable ones. */
function peFigure(rows: InsightRow[], f: Fmt): Figure | null {
  const m = median(vals(rows, (r) => (r.pe_ratio != null && r.pe_ratio > 0 ? r.pe_ratio : null)));
  return m == null ? null : fig('pe', f.num(m, 1));
}
function sizeFigure(rows: InsightRow[], f: Fmt): Figure | null {
  const m = median(vals(rows, (r) => (r.market_cap && r.market_cap > 0 ? r.market_cap : null)));
  return m == null ? null : fig('size', f.cap(m));
}

/**
 * The four figures. The count comes first, then the numbers the sentence is
 * about, then health and what kind of companies these are.
 */
export function figures(rows: InsightRow[], universe: number, conds: CondId[], f: Fmt): Figure[] {
  if (!rows.length) return [];
  const out: (Figure | null)[] = [
    conds.length ? fig('match', f.num(rows.length, 0), { n: f.num(universe, 0) }) : fig('all', f.num(rows.length, 0)),
    ...conds.map((id) => metricFigure(id, rows, f)),
  ];
  const h = median(vals(rows, (r) => r.health_score));
  if (h != null) out.push({ ...fig('health', f.num(Math.round(h), 0)), sub: { key: `scrNextHealthWord_${healthWord(h)}`, values: {} } });
  if (conds.includes('sector') || conds.includes('industry')) {
    const big = [...rows].filter((r) => r.market_cap).sort((a, b) => b.market_cap! - a.market_cap!)[0];
    if (big) out.push({ ...fig('biggest', f.name(big)), sub: { key: 'scrNextFig_biggest_sub', values: { size: f.cap(big.market_cap!) } } });
  } else if (rows.length > 1) {
    const top = topSector(rows);
    if (top) out.push({ ...fig('group', top.name), sub: { key: 'scrNextFig_group_sub', values: { count: top.n, total: f.num(rows.length, 0) } } });
  }
  out.push(peFigure(rows, f), sizeFigure(rows, f));
  const seen = new Set<string>();
  return out.filter((x): x is Figure => !!x && !seen.has(x.id) && !!seen.add(x.id)).slice(0, 4);
}

/** "BX, MCHP and 3 more" stays short: at most three names. */
function someNames(rows: InsightRow[], f: Fmt, more: (n: number) => string): string {
  const names = rows.slice(0, 3).map(f.name);
  return rows.length > 3 ? f.list([...names, more(rows.length - 3)]) : f.list(names);
}

/**
 * Bull's watch-outs, most useful first. Each holds only when the numbers say
 * so, and none repeats what the sentence already asked for (a screen for good
 * health is not told that some companies are weak).
 */
export function watchOuts(rows: InsightRow[], conds: CondId[], f: Fmt, more: (n: number) => string): Text[] {
  const out: Text[] = [];
  const total = rows.length;
  if (!total) return out;
  const has = (id: CondId) => conds.includes(id);
  const bySize = [...rows].filter((r) => r.market_cap).sort((a, b) => b.market_cap! - a.market_cap!);

  // Paying out more than they earned. Property trusts count building wear as a cost, so theirs runs high by design.
  if (has('divYield')) {
    const over = bySize.filter((r) => r.dividend_yield && r.payout_ratio != null && r.payout_ratio > 1);
    if (over.length) {
      const trusts = over.filter((r) => r.sector === 'Real Estate');
      const rest = over.filter((r) => r.sector !== 'Real Estate');
      const values = { count: over.length, trusts: trusts.length, example: trusts[0] ? f.name(trusts[0]) : '', rest: rest.length, names: someNames(rest, f, more) };
      out.push({ key: !rest.length ? 'scrNextNote_payoutTrusts' : !trusts.length ? 'scrNextNote_payout' : 'scrNextNote_payoutMixed', values });
    }
  }

  // The cheapest looks cheap after a sales boom: the market may expect profit to fall back.
  const cheapest = [...rows].filter((r) => r.pe_ratio != null && r.pe_ratio > 0).sort((a, b) => a.pe_ratio! - b.pe_ratio!)[0];
  if (total >= 3 && cheapest && cheapest.pe_ratio! < 12 && (cheapest.revenue_growth_yoy ?? 0) >= 100) {
    out.push({ key: 'scrNextNote_boom', values: { name: f.name(cheapest), pe: f.num(cheapest.pe_ratio!, 1), growth: f.pct(cheapest.revenue_growth_yoy!, 0) } });
  }

  // Size is not health: the weakest of the ten biggest.
  if (!has('health') && bySize.length >= 10) {
    const top = bySize.slice(0, 10).filter((r) => r.health_score != null);
    const weakest = [...top].sort((a, b) => a.health_score! - b.health_score!)[0];
    if (weakest && weakest.health_score! < 70) {
      const pe = weakest.pe_ratio != null && weakest.pe_ratio > 100;
      out.push({ key: pe ? 'scrNextNote_bigWeakPe' : 'scrNextNote_bigWeak', values: { name: f.name(weakest), rank: bySize.indexOf(weakest) + 1, health: weakest.health_score!, pe: pe ? f.num(weakest.pe_ratio!, 0) : '' } });
    }
  }

  // One kind of business makes up most of the list.
  if (!has('sector') && !has('industry') && total >= 8) {
    const top = topSector(rows);
    if (top && top.n / total >= 0.6) out.push({ key: 'scrNextNote_oneSector', values: { count: top.n, total, sector: top.name } });
  }

  // Losing money, or weak finances, when the sentence did not already rule them out.
  if (!has('profitMargin') && !has('pe')) {
    const losing = bySize.filter((r) => r.profit_margin != null && r.profit_margin < 0);
    if (losing.length && losing.length / total >= 0.05) out.push({ key: 'scrNextNote_losing', values: { count: losing.length, total, names: someNames(losing, f, more) } });
  }
  if (!has('health')) {
    const weak = bySize.filter((r) => r.health_score != null && r.health_score < 55);
    if (weak.length && weak.length / total >= 0.1) out.push({ key: 'scrNextNote_weak', values: { count: weak.length, total, names: someNames(weak, f, more) } });
  }
  return out;
}
