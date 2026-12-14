/**
 * The line on My Holdings' "Over time" view: what the holdings made or lost
 * since the start of a range, point by point.
 *
 * It is a gain, not a portfolio value, because no portfolio value is stored
 * and `user_holdings` keeps no buy ledger. A value line would also jump up on
 * every purchase, as if buying were a profit.
 *
 * The arithmetic is PortfolioPerformanceChart's, moved out of the component so
 * scripts/test-performance-line.ts can check it. That component goes away when
 * /holdings/next replaces /holdings. Two differences: every range ends on the
 * live price, and 3Y and 10Y are cut from longer history (the candles route
 * only knows 1W, 1M, 6M, 1Y, 5Y and MAX, and answers anything else with 1Y).
 */
import { listingToUsd, type ExchangeRates } from '@/lib/currency/currency-conversion';
import type { HoldingWithPrice } from '@/components/holdings/types';
import type { HoldingSale } from '@/lib/types/database';
import type { TotalReturn } from './total-return';

const DAY = 86_400;

/** `api` is what the candles route is asked for, `days` the part of it that is drawn. */
export const RANGES = {
  '1W': { api: '1W', days: 7, bar: 'intraday' },
  '1M': { api: '1M', days: 31, bar: 'intraday' },
  '6M': { api: '6M', days: 183, bar: 'day' },
  '1Y': { api: '1Y', days: 365, bar: 'day' },
  '3Y': { api: '5Y', days: 365 * 3, bar: 'week' },
  '5Y': { api: '5Y', days: 365 * 5, bar: 'week' },
  '10Y': { api: 'MAX', days: 365 * 10, bar: 'week' },
  MAX: { api: 'MAX', days: Infinity, bar: 'week' },
} as const;

export type Range = keyof typeof RANGES;

export interface Closes { t: number[]; c: number[] }
export interface LinePoint { time: number; pl: number; pct: number; spy?: number }

/** The fields of a holding the line reads. */
export type LineHolding = Pick<
  HoldingWithPrice,
  'symbol' | 'quantity' | 'avg_price' | 'date_purchased' | 'created_at' | 'trading_currency' | 'currentPriceNative'
>;
type LineSale = Pick<HoldingSale, 'symbol' | 'sale_date' | 'quantity_sold' | 'realized_pl' | 'sale_price' | 'avg_cost_basis' | 'trading_currency'>;

const ms = (date: string) => new Date(date).getTime();
const boughtAt = (h: LineHolding) => ms(h.date_purchased ?? h.created_at);

/**
 * Every position with a cost, plus one stand-in per symbol that was sold and
 * then removed: its row is gone, but the gain it locked in still counts.
 */
export function lineHoldings<T extends LineHolding>(holdings: T[], sales: LineSale[]): LineHolding[] {
  const known = new Set(holdings.map((h) => h.symbol));
  const sold = new Set(sales.map((s) => s.symbol));
  const removed = [...sold].filter((symbol) => !known.has(symbol)).map((symbol): LineHolding => {
    const own = sales.filter((s) => s.symbol === symbol).sort((a, b) => ms(a.sale_date) - ms(b.sale_date));
    const last = own[own.length - 1];
    return {
      symbol, quantity: 0, avg_price: last.avg_cost_basis, date_purchased: own[0].sale_date,
      created_at: own[0].sale_date, trading_currency: last.trading_currency,
    };
  });
  return [...holdings, ...removed].filter((h) => h.avg_price != null && ((h.quantity ?? 0) > 0 || sold.has(h.symbol)));
}

/** Ranges the account is old enough to fill, so no button draws the same line as "All". */
export function availableRanges(holdings: LineHolding[], now: number): Range[] {
  const first = Math.min(...holdings.map(boughtAt));
  const age = (now * 1000 - first) / (DAY * 1000);
  return (Object.keys(RANGES) as Range[]).filter((r) => r === '1W' || r === 'MAX' || age >= RANGES[r].days);
}

export function performanceLine({ range, holdings, sales, closes, rates, fxRate, liveTotal, now }: {
  range: Range;
  holdings: LineHolding[];
  sales: LineSale[];
  closes: Record<string, Closes | null>;
  rates: ExchangeRates | null;
  fxRate: number;
  /** The "Total gain" figure. The all-time line ends on it, so the two always match. */
  liveTotal?: TotalReturn;
  /** Unix seconds. */
  now: number;
}): LinePoint[] {
  const from = now - RANGES[range].days * DAY;
  const rows = holdings.flatMap((h) => {
    const all = closes[h.symbol];
    if (!all || h.avg_price == null) return [];
    const start = all.t.findIndex((t) => t >= from);
    return start < 0 ? [] : [{ h, avg: h.avg_price, t: all.t.slice(start), c: all.c.slice(start) }];
  });
  // Every holding is valued at every moment any holding has, carrying its last
  // close forward. Crypto trades on weekends: without this, those points would
  // count the crypto alone and the line would drop every Saturday.
  const times = [...new Set(rows.flatMap((r) => r.t))].sort((a, b) => a - b);
  if (times.length === 0) return [];
  const end = Math.max(now, times[times.length - 1] + 1);

  const byTime = new Map<number, number>();
  let basis = 0;
  for (const { h, avg, t, c } of rows) {
    const bought = boughtAt(h);
    const own = sales.filter((s) => s.symbol === h.symbol);
    const fx = listingToUsd(h.trading_currency, rates);
    const windowStart = t[0] * 1000;
    // Bought inside the range: measured from what was paid. Owned before it:
    // from the price the range opened on.
    const boughtInside = bought > windowStart;
    const base = boughtInside ? avg : c[0];
    const sharesAt = (at: number) =>
      own.reduce((n, s) => (ms(s.sale_date) > at ? n + s.quantity_sold : n), h.quantity ?? 0);
    // A sale's stored gain runs from the purchase price, so it only fits a range
    // that also starts there. Otherwise it is measured from the range's own base.
    const lockedInAt = (at: number) =>
      own.reduce((sum, s) => {
        const sold = ms(s.sale_date);
        if (sold > at) return sum;
        if (boughtInside) return sum + s.realized_pl;
        return sold >= windowStart ? sum + (s.sale_price - base) * s.quantity_sold : sum;
      }, 0);
    basis += base * sharesAt(windowStart) * fx;

    const add = (time: number, price: number) =>
      byTime.set(time, (byTime.get(time) ?? 0) + ((price - base) * sharesAt(time * 1000) + lockedInAt(time * 1000)) * fx);
    let j = -1;
    for (const time of times) {
      while (j + 1 < t.length && t[j + 1] <= time) j++;
      if (j >= 0 && time * 1000 >= bought) add(time, c[j]);
    }
    add(end, h.currentPriceNative ?? c[c.length - 1]);
  }

  const points = [...byTime].sort(([a], [b]) => a - b).map(([time, pl]) => ({
    time,
    pl: pl * fxRate,
    pct: basis > 0 ? (pl / basis) * 100 : 0,
  }));
  if (range === 'MAX' && liveTotal) points[points.length - 1] = { time: end, pl: liveTotal.total, pct: liveTotal.pct };
  return points;
}

/** At most `max` of the points, evenly picked and always with the last: 900 five-minute bars draw as fur, not as a line. */
export function thin<T>(points: T[], max: number): T[] {
  if (points.length <= max || max < 2) return points;
  const step = (points.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => points[Math.round(i * step)]);
}

/**
 * Adds the S&P 500's change since the line's first point, so both start from
 * the same day. `spyNow` ends it at the same moment too: the holdings end on
 * live prices, and the S&P 500's last daily bar can be a whole session older.
 */
export function withBenchmark(points: LinePoint[], spy: Closes | null | undefined, spyNow?: number): LinePoint[] {
  if (!spy || points.length === 0) return points;
  let j = -1;
  let first: number | undefined;
  return points.map((p, i) => {
    while (j + 1 < spy.t.length && spy.t[j + 1] <= p.time) j++;
    if (j < 0) return p;
    first ??= spy.c[j];
    return { ...p, spy: ((i === points.length - 1 && spyNow ? spyNow : spy.c[j]) / first - 1) * 100 };
  });
}
