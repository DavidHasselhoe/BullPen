/**
 * Server side of "Today on your stocks": gathers the data the fact engine
 * (facts.ts) reads, and the user's shown-insight history. Every source is one
 * we already store or cache; the only TwelveData call is red_day_context's
 * 5-year closes (1 credit per symbol, cached 30 days, only for a holding down
 * RED_DAY_PCT+ today, reserved against the organic budget).
 */

import { createServerClient } from '@/lib/supabase/client';
import { getHoldings } from '@/lib/holdings/holdings-db';
import { listingMic } from '@/lib/assets/asset-type';
import { getLastPrices } from '@/lib/market-data/last-price-cache';
import { getSymbolEarnings } from '@/lib/market-data/symbol-earnings';
import { getDividendSchedules } from '@/lib/dividends/dividend-schedule';
import { getTradesForSymbols } from '@/lib/congress/insights';
import { getFundMovesForSymbols } from '@/lib/institutions/fund-overlap';
import { getCached, setCached } from '@/lib/cache/market-data-cache';
import { tryReserveOrganicCredits } from '@/lib/twelvedata/credit-budget';
import { getStockCandles } from '@/lib/twelvedata/twelvedata-client';
import { fetchAllPages } from '@/lib/supabase/paging';
import { isTradingDay, tradingMinutesET } from '@/lib/market-data/trading-day';
import { todayET } from '@/lib/dates/calendar-format';
import { logger } from '@/lib/utils/logger';
import { RED_DAY_PCT, type Close, type FactType, type HealthPoint, type InsightInput, type Position } from './facts';

const LONG_CLOSES_TTL = 30 * 24 * 60 * 60;
/** Congress trades are fetched by trade date; a disclosure can lag the trade by up to 45 days. */
const CONGRESS_TRADE_DAYS = 60;

/** New York calendar date of an instant. */
export const etDate = (iso: string | Date) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

/** Open, US-listed stock positions, one per symbol (lots add up). */
async function positionsFor(userId: string): Promise<Omit<Position, 'price' | 'changePct' | 'sector'>[]> {
  const res = await getHoldings(userId);
  if (!res.success) throw new Error(res.error ?? 'holdings_unavailable');
  const by = new Map<string, { shares: number; cost: number; costKnown: boolean; purchased: string | null }>();
  for (const h of res.holdings ?? []) {
    // Crypto and foreign listings price in other units; the money facts would mix currencies.
    if (h.symbol.includes('/') || listingMic(h.mic_code) || (h.trading_currency ?? 'USD') !== 'USD') continue;
    if (!h.quantity || h.quantity <= 0) continue;
    const sym = h.symbol.toUpperCase();
    const p = by.get(sym) ?? { shares: 0, cost: 0, costKnown: true, purchased: null };
    p.shares += h.quantity;
    if (h.avg_price == null) p.costKnown = false;
    else p.cost += h.avg_price * h.quantity;
    if (h.date_purchased && (!p.purchased || h.date_purchased < p.purchased)) p.purchased = h.date_purchased;
    by.set(sym, p);
  }
  return [...by].map(([symbol, p]) => ({
    symbol,
    shares: p.shares,
    avgPrice: p.costKnown && p.shares > 0 ? p.cost / p.shares : null,
    purchased: p.purchased,
  }));
}

/** ~5 years of daily closes before today, cached 30 days. Null when the budget or provider says no. */
async function longCloses(symbol: string, today: string): Promise<number[] | null> {
  const key = `red-day-closes:${symbol}`;
  const cached = await getCached<number[]>(key);
  if (cached) return cached;
  if (!(await tryReserveOrganicCredits(1))) return null;
  try {
    const now = Math.floor(Date.now() / 1000);
    const candles = await getStockCandles(symbol, now - 5 * 365 * 86_400, now, 'D');
    // Today's bar is unfinished; history is up to yesterday.
    const closes = candles.t.map((t, i) => ({ d: etDate(new Date(t * 1000)), c: candles.c[i] })).filter((x) => x.d < today && x.c > 0).map((x) => x.c);
    if (closes.length) void setCached(key, symbol, 'red_day_closes', closes, LONG_CLOSES_TTL);
    return closes;
  } catch (err) {
    logger.warn(`[holdings-insight] 5y closes failed for ${symbol}`, { err });
    return null;
  }
}

export async function loadInsightInput(userId: string, now = new Date()): Promise<InsightInput> {
  const today = todayET();
  const minutes = tradingMinutesET(now);
  const sessionToday = isTradingDay(today) && minutes != null && minutes >= 9 * 60 + 30;
  const base = await positionsFor(userId);
  const symbols = base.map((p) => p.symbol);
  if (symbols.length === 0) {
    return { today, sessionToday, positions: [], closes: new Map(), earnings: new Map(), dividends: new Map(), congress: [], fundMoves: [], health: new Map(), longCloses: new Map() };
  }

  const db = createServerClient();
  const yearAgo = `${Number(today.slice(0, 4)) - 1}-${today.slice(5, 7)}-01`;
  const [prices, sectors, companies, closeRows, earnings, dividends, congress, fundMoves, healthRows] = await Promise.all([
    getLastPrices(symbols),
    db.from('ticker_sectors').select('ticker, sector').in('ticker', symbols),
    db.from('companies').select('ticker, sector').in('ticker', symbols),
    fetchAllPages<{ ticker: string; date: string; close: number }>(() =>
      db.from('daily_closes').select('ticker, date, close').in('ticker', [...symbols, 'SPY']).gte('date', yearAgo).order('ticker').order('date')),
    Promise.all(symbols.map((s) => getSymbolEarnings(s, { allowFetch: false }).catch(() => []))),
    getDividendSchedules(symbols, 'cache-only'),
    getTradesForSymbols(symbols, CONGRESS_TRADE_DAYS, 1000).catch(() => []),
    getFundMovesForSymbols(symbols).catch(() => []),
    fetchAllPages<{ ticker: string; snapshot_date: string; grade: string; method: number }>(() =>
      db.from('health_score_history').select('ticker, snapshot_date, grade, method').in('ticker', symbols).not('grade', 'is', null).order('ticker').order('snapshot_date')),
  ]);

  const sectorOf = new Map<string, string>();
  for (const r of (companies.data ?? []) as { ticker: string; sector: string | null }[]) if (r.sector) sectorOf.set(r.ticker, r.sector);
  for (const r of (sectors.data ?? []) as { ticker: string; sector: string | null }[]) if (r.sector) sectorOf.set(r.ticker, r.sector);

  const closes = new Map<string, Close[]>();
  for (const r of closeRows.rows) {
    const list = closes.get(r.ticker) ?? [];
    list.push({ date: r.date, close: Number(r.close) });
    closes.set(r.ticker, list);
  }

  const health = new Map<string, HealthPoint[]>();
  for (const r of healthRows.rows) {
    health.set(r.ticker, [...(health.get(r.ticker) ?? []), { date: r.snapshot_date, grade: r.grade, method: r.method }]);
  }

  const positions: Position[] = base.map((p) => {
    const q = prices.get(p.symbol);
    return { ...p, price: q?.price ?? null, changePct: q?.changePercent ?? null, sector: sectorOf.get(p.symbol) ?? null };
  });

  const long = new Map<string, number[]>();
  if (sessionToday) {
    const red = positions.filter((p) => p.changePct != null && p.changePct <= -RED_DAY_PCT).map((p) => p.symbol);
    await Promise.all(red.map(async (s) => {
      const c = await longCloses(s, today);
      if (c) long.set(s, c);
    }));
  }

  return {
    today,
    sessionToday,
    positions,
    closes,
    earnings: new Map(symbols.map((s, i) => [s, earnings[i]])),
    dividends: dividends.schedules,
    congress,
    fundMoves,
    health,
    longCloses: long,
  };
}

export interface ShownRow { key: string; type: FactType; shown_at: string; numbers: Record<string, unknown> }

/** The user's rows from the last 10 days, oldest first: today's cards and the last day's lead type. */
export async function recentShown(userId: string): Promise<ShownRow[]> {
  const { data, error } = await createServerClient()
    .from('holding_insights')
    .select('key, type, shown_at, numbers')
    .eq('user_id', userId)
    .gte('shown_at', new Date(Date.now() - 10 * 86_400_000).toISOString())
    .order('shown_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as ShownRow[];
}

/** Which of these keys the user has ever been shown. Bounded by the candidate list, not by history. */
export async function seenKeys(userId: string, keys: string[]): Promise<Set<string>> {
  if (keys.length === 0) return new Set();
  const { data, error } = await createServerClient().from('holding_insights').select('key').eq('user_id', userId).in('key', keys);
  if (error) throw new Error(error.message);
  return new Set(((data ?? []) as { key: string }[]).map((r) => r.key));
}
