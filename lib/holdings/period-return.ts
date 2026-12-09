import { getHoldings, getHoldingPurchases, getHoldingSales } from '@/lib/holdings/holdings-db';
import { getLivePrices } from '@/lib/holdings/portfolio-positions';
import { createServerClient } from '@/lib/supabase/client';
import { getStockCandles, withRateLimitRetry } from '@/lib/twelvedata/twelvedata-client';
import { tryReserveOrganicCredits } from '@/lib/twelvedata/credit-budget';
import { rmget, rset } from '@/lib/cache/redis-cache';
import { listingMic } from '@/lib/assets/asset-type';
import { addDays } from '@/lib/dates/calendar-format';

/**
 * How much the user's holdings made or lost since a date (year to date when
 * the date is Jan 1), from their recorded buys and sells.
 *
 * Per holding: value at the start (shares then x the last close before the
 * start), plus every buy in the period at its own price, against value now
 * plus the cash from every sale in the period.
 *   gain   = valueNow + sold - valueAtStart - bought
 *   return = gain / (valueAtStart + bought)
 * The same "money at work" basis as the Holdings page's performance chart.
 *
 * A holding is left out, with the reason, rather than guessed at: no purchase
 * date at all, buys and sells that don't add up to today's share count, no
 * price for the start or for today, or a non-US listing (daily closes and the
 * candle fetch are US-dollar US listings only).
 */

const EPS = 1e-9;

export interface Trade { date: string; quantity: number; price: number }

export interface HoldingHistory {
  ticker: string;
  /** Today's share count, 0 for a position sold out. Null = tracked with no count. */
  quantity: number | null;
  avgPrice: number | null;
  /** The date typed in when the holding was added. Only used when there are no lots. */
  datePurchased: string | null;
  foreign: boolean;
  lots: Trade[];
  sales: Trade[];
}

export interface Flows {
  ticker: string;
  sharesAtStart: number;
  sharesNow: number;
  buys: Trade[];
  sells: Trade[];
}

export interface Skip { ticker: string; reason: string }

export interface ReturnRow {
  ticker: string;
  sharesAtStart: number;
  startPrice: number | null;
  valueAtStart: number;
  buys: Trade[];
  sells: Trade[];
  bought: number;
  sold: number;
  sharesNow: number;
  priceNow: number | null;
  valueNow: number;
  gain: number;
  returnPct: number;
}

const sumQty = (ts: Trade[]) => ts.reduce((n, t) => n + t.quantity, 0);
const sumCash = (ts: Trade[]) => ts.reduce((n, t) => n + t.quantity * t.price, 0);

/** What happened to one holding from `start` on. Null when it was closed out before `start` and nothing happened since. */
export function flowsSince(h: HoldingHistory, start: string): Flows | Skip | null {
  const sharesNow = h.quantity ?? 0;
  const sells = h.sales.filter((s) => s.date >= start);

  let buyList: Trade[];
  if (h.lots.length > 0) {
    // Lots and sales must explain today's share count, or the shares held at
    // the start are unknowable (seen when a quantity was edited by hand).
    const net = sumQty(h.lots) - sumQty(h.sales);
    if (Math.abs(net - sharesNow) > 1e-6) {
      return { ticker: h.ticker, reason: `its recorded buys minus sells come to ${round(net, 6)} shares but the holding shows ${sharesNow}, so the shares held on the start date are unknown` };
    }
    buyList = h.lots;
  } else if (h.datePurchased && h.avgPrice != null) {
    // One buy of every share ever held, on the date the user typed in.
    buyList = [{ date: h.datePurchased, quantity: sharesNow + sumQty(h.sales), price: h.avgPrice }];
  } else {
    if (sharesNow <= EPS && sells.length === 0) return null;
    return { ticker: h.ticker, reason: 'no purchase date was recorded, only an average price' };
  }

  const buys = buyList.filter((b) => b.date >= start);
  const sharesAtStart = sharesNow + sumQty(sells) - sumQty(buys);
  if (sharesAtStart <= EPS && buys.length === 0 && sells.length === 0) return null;
  if (h.quantity == null) return { ticker: h.ticker, reason: 'no share count was recorded' };
  if (h.foreign) return { ticker: h.ticker, reason: 'it is a non-US listing, which this calculation does not cover yet' };
  return { ticker: h.ticker, sharesAtStart: Math.max(0, sharesAtStart), sharesNow, buys, sells };
}

/** Puts prices on the flows. Skips when a price it needs is missing. */
export function priceFlows(f: Flows, startPrice: number | null, priceNow: number | null, startLabel: string): ReturnRow | Skip {
  if (f.sharesAtStart > EPS && startPrice == null) return { ticker: f.ticker, reason: `no closing price was found for ${startLabel}` };
  if (f.sharesNow > EPS && priceNow == null) return { ticker: f.ticker, reason: 'no current price was available' };
  const valueAtStart = f.sharesAtStart * (startPrice ?? 0);
  const bought = sumCash(f.buys);
  const sold = sumCash(f.sells);
  const valueNow = f.sharesNow * (priceNow ?? 0);
  const gain = valueNow + sold - valueAtStart - bought;
  const base = valueAtStart + bought;
  return {
    ticker: f.ticker, sharesAtStart: f.sharesAtStart, startPrice, valueAtStart, buys: f.buys, sells: f.sells,
    bought, sold, sharesNow: f.sharesNow, priceNow, valueNow, gain, returnPct: base > 0 ? (gain / base) * 100 : 0,
  };
}

export function totals(rows: ReturnRow[]) {
  const sum = (k: 'valueAtStart' | 'bought' | 'sold' | 'valueNow' | 'gain') => rows.reduce((n, r) => n + r[k], 0);
  const base = sum('valueAtStart') + sum('bought');
  return {
    valueAtStart: sum('valueAtStart'), bought: sum('bought'), sold: sum('sold'), valueNow: sum('valueNow'),
    gain: sum('gain'), returnPct: base > 0 ? (sum('gain') / base) * 100 : null,
  };
}

function round(n: number, dp = 2): number {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

/** Most start-date closes fetched from TwelveData in one call (1 credit each). Past it, holdings are skipped. */
const MAX_FETCHED_CLOSES = 20;

/**
 * Each ticker's last close before `date`: daily_closes (S&P 500 and Nasdaq
 * 100, free), then Redis, then one /time_series per ticker for the rest
 * (1 credit each, reserved). A close in the past never changes, so it is
 * cached for 30 days.
 */
export async function closesBefore(date: string, tickers: string[]): Promise<Map<string, { date: string; close: number }>> {
  const out = new Map<string, { date: string; close: number }>();
  if (tickers.length === 0) return out;
  const from = addDays(date, -10);
  const { data } = await createServerClient()
    .from('daily_closes')
    .select('ticker, date, close')
    .in('ticker', tickers)
    .gte('date', from)
    .lt('date', date)
    // Newest first, so a 1000-row cap drops old days, never the close we want.
    .order('date', { ascending: false })
    .returns<Array<{ ticker: string; date: string; close: number }>>();
  for (const r of data ?? []) if (!out.has(r.ticker)) out.set(r.ticker, { date: r.date, close: Number(r.close) });

  // v2: v1 entries for stocks could be a session early (see the fetch below).
  const key = (t: string) => `close-before:v2:${t}:${date}`;
  let missing = tickers.filter((t) => !out.has(t));
  if (missing.length === 0) return out;
  const cached = await rmget<{ date: string; close: number }>(missing.map(key));
  for (const t of missing) {
    const hit = cached.get(key(t));
    if (hit) out.set(t, hit);
  }

  missing = missing.filter((t) => !out.has(t)).slice(0, MAX_FETCHED_CLOSES);
  if (missing.length === 0 || !(await tryReserveOrganicCredits(missing.length))) return out;
  await Promise.all(missing.map(async (t) => {
    try {
      // TwelveData's end_date leaves that day out for stocks but keeps it for crypto, so ask up to `date`
      // and keep only bars before it: asking for the day before lost a stock's last session (2021-01-04
      // came back as Dec 31).
      const c = await withRateLimitRetry(() => getStockCandles(t, 0, 0, 'D', { startDate: `${from} 00:00:00`, endDate: `${date} 00:00:00` }));
      const dayOf = (s: number) => new Date(s * 1000).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
      let i = c.t.length - 1;
      while (i >= 0 && dayOf(c.t[i]) >= date) i--;
      if (i < 0 || !(c.c[i] > 0)) return;
      const hit = { date: dayOf(c.t[i]), close: c.c[i] };
      out.set(t, hit);
      void rset(key(t), hit, 30 * 86400);
    } catch {
      // No close: the holding is listed as left out, with the reason.
    }
  }));
  return out;
}

/** The user's return since `start` (YYYY-MM-DD), holding by holding and in total. */
export async function loadPeriodReturn(userId: string, start: string) {
  // closed-ok: a position sold out during the period still made or lost money in it.
  const [holdingsRes, purchasesRes, salesRes] = await Promise.all([
    getHoldings(userId, { includeClosed: true }),
    getHoldingPurchases(userId),
    getHoldingSales(userId),
  ]);
  if (!holdingsRes.success || !purchasesRes.success || !salesRes.success) return { error: 'Could not load holdings.' };

  const trade = (date: string, quantity: unknown, price: unknown): Trade => ({ date, quantity: Number(quantity), price: Number(price) });
  const holdingIds = new Set((holdingsRes.holdings ?? []).map((h) => h.id));
  // Older sales carry no holding id: they belong to the one holding with that symbol, if there is exactly one.
  const idBySymbol = new Map<string, string | null>();
  for (const h of holdingsRes.holdings ?? []) {
    const sym = h.symbol.toUpperCase();
    idBySymbol.set(sym, idBySymbol.has(sym) ? null : h.id);
  }
  const holdingOf = (s: { original_holding_id: string | null; symbol: string }) =>
    s.original_holding_id ? (holdingIds.has(s.original_holding_id) ? s.original_holding_id : null) : idBySymbol.get(s.symbol.toUpperCase()) ?? null;
  const histories: HoldingHistory[] = (holdingsRes.holdings ?? []).map((h) => ({
    ticker: h.symbol.toUpperCase(),
    quantity: h.quantity == null ? null : Number(h.quantity),
    avgPrice: h.avg_price == null ? null : Number(h.avg_price),
    datePurchased: h.date_purchased ? h.date_purchased.slice(0, 10) : null,
    foreign: (h.trading_currency ?? 'USD') !== 'USD' || listingMic(h.mic_code) != null,
    lots: (purchasesRes.purchases ?? []).filter((p) => p.holding_id === h.id).map((p) => trade(p.purchase_date, p.quantity, p.price)),
    sales: (salesRes.sales ?? []).filter((s) => holdingOf(s) === h.id).map((s) => trade(s.sale_date, s.quantity_sold, s.sale_price)),
  }));

  const skipped: Skip[] = [];
  // Sales whose holding was removed afterwards: their buys went with it. One line per stock.
  const removed = new Set<string>();
  for (const s of salesRes.sales ?? []) {
    const sym = s.symbol.toUpperCase();
    if (s.sale_date >= start && !holdingOf(s) && !removed.has(sym)) {
      removed.add(sym);
      skipped.push({ ticker: sym, reason: 'it was sold and then removed from holdings, so its buys are no longer recorded' });
    }
  }

  const flows: Flows[] = [];
  for (const h of histories) {
    const f = flowsSince(h, start);
    if (!f) continue;
    if ('reason' in f) skipped.push(f);
    else flows.push(f);
  }

  const [startCloses, live] = await Promise.all([
    closesBefore(start, [...new Set(flows.filter((f) => f.sharesAtStart > EPS).map((f) => f.ticker))]),
    getLivePrices([...new Set(flows.filter((f) => f.sharesNow > EPS).map((f) => f.ticker))]),
  ]);

  const rows: ReturnRow[] = [];
  const startLabel = `the trading day before ${start}`;
  for (const f of flows) {
    const r = priceFlows(f, startCloses.get(f.ticker)?.close ?? null, live.get(f.ticker) ?? null, startLabel);
    if ('reason' in r) skipped.push(r);
    else rows.push(r);
  }

  const t = totals(rows);
  const startPriceDate = [...startCloses.values()].map((c) => c.date).sort().at(-1) ?? null;
  return {
    startDate: start,
    startPriceDate,
    total: rows.length > 0 ? {
      returnPct: t.returnPct == null ? null : round(t.returnPct),
      gain: round(t.gain), valueAtStart: round(t.valueAtStart), boughtInPeriod: round(t.bought),
      soldInPeriod: round(t.sold), valueNow: round(t.valueNow),
    } : null,
    holdings: rows.map((r) => ({
      ticker: r.ticker,
      sharesAtStart: round(r.sharesAtStart, 6),
      startPrice: r.startPrice == null ? null : round(r.startPrice),
      buys: r.buys.map((b) => ({ ...b, price: round(b.price) })),
      sells: r.sells.map((s) => ({ ...s, price: round(s.price) })),
      sharesNow: round(r.sharesNow, 6),
      priceNow: r.priceNow == null ? null : round(r.priceNow),
      gain: round(r.gain),
      returnPct: round(r.returnPct),
    })),
    notIncluded: skipped,
  };
}
