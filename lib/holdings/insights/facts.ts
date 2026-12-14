/**
 * The fact engine behind "Today on your stocks" on Holdings
 * (docs/research/holdings-ai-insights-2026-12-08.md). Pure: holdings plus data
 * we already store or cache in, candidate facts out. No I/O, no AI.
 *
 * Every number in a candidate is computed here from real rows. A function that
 * lacks the data for its fact returns nothing rather than a guess. The key names
 * the fact; it changes only when the fact materially changes (a new quarter, a
 * correlation that moved a 5-point bucket), which is what lets the picker
 * promise a fact is never shown twice.
 *
 * Money is USD (US listings only); the card converts to the display currency.
 */

import type { EarningsCalendar } from '@/lib/finnhub/finnhub-client';
import type { ActivityTrade } from '@/lib/congress/insights';
import type { FundMove } from '@/lib/institutions/fund-overlap';
import { holdingYear, type DividendEvent } from '@/lib/dividends/dividend-income';

export const FACT_TYPES = [
  'day_attribution', 'twin_bet', 'hidden_concentration', 'earnings_soon', 'earnings_streak',
  'red_day_context', 'dividend_income', 'congress_trade', 'fund_moved', 'health_change',
  'milestone', 'vs_index', 'biggest_winner',
] as const;
export type FactType = (typeof FACT_TYPES)[number];

export type FactNumbers = Record<string, string | number | null>;

export interface Candidate {
  type: FactType;
  key: string;
  symbols: string[];
  numbers: FactNumbers;
  /** Higher leads. Static type weight x the share of the user's money involved. */
  surprise: number;
}

export interface Position {
  symbol: string;
  shares: number | null;
  /** Per share, USD. */
  avgPrice: number | null;
  /** YYYY-MM-DD, null when never entered. */
  purchased: string | null;
  /** Latest price, USD; null when no quote is cached. */
  price: number | null;
  /** The current session's move, %; null when unknown. */
  changePct: number | null;
  sector: string | null;
}

export interface Close { date: string; close: number }
export interface HealthPoint { date: string; grade: string; method: number }

export interface InsightInput {
  /** YYYY-MM-DD, New York. */
  today: string;
  /** A regular session has opened today, so changePct is today's move. */
  sessionToday: boolean;
  /** Open US-listed positions, one per symbol. */
  positions: Position[];
  /** daily_closes per ticker (SPY included), ascending. */
  closes: Map<string, Close[]>;
  earnings: Map<string, EarningsCalendar[]>;
  dividends: Map<string, DividendEvent[]>;
  congress: ActivityTrade[];
  fundMoves: FundMove[];
  health: Map<string, HealthPoint[]>;
  /** About 5 years of daily closes, ascending, only for holdings down RED_DAY_PCT or more today. */
  longCloses: Map<string, number[]>;
}

/**
 * How surprising each type is on its own. Event types sit on top so they jump
 * the queue on their day (they only exist on that day). Tunable by hand.
 */
export const TYPE_WEIGHT: Record<FactType, number> = {
  red_day_context: 10,
  day_attribution: 9,
  congress_trade: 8,
  twin_bet: 7,
  earnings_soon: 6.5,
  fund_moved: 6,
  health_change: 5.5,
  hidden_concentration: 5,
  earnings_streak: 5,
  milestone: 4.5,
  vs_index: 4,
  dividend_income: 3.5,
  biggest_winner: 3,
};

/**
 * Facts worked out from the live price. Stored at the first look and shown all
 * day, they drift away from the figures beside them, so the card says what time
 * they were true. scripts/test-insight-as-of.ts fails if a type is missing here.
 */
const LIVE_PRICE_TYPES: ReadonlySet<FactType> = new Set<FactType>([
  'day_attribution', 'red_day_context', 'hidden_concentration', 'milestone', 'biggest_winner',
]);
export const readsLivePrice = (type: FactType, numbers: FactNumbers): boolean =>
  // An anniversary with no known gain is only a date.
  LIVE_PRICE_TYPES.has(type) && !(type === 'milestone' && numbers.gainPct == null);

// ─── thresholds (each a judgement call; change freely) ─────────────────────
/** A portfolio move this size is worth explaining. Smaller days are noise. */
export const DAY_MOVE_PCT = 1;
/** "Almost all" of the move: one stock carries at least this share of it. */
const DAY_SHARE = 0.5;
/**
 * Same-direction days for a pair to read as one bet. Measured 2026-12-08 on a
 * year of daily_closes: 45 pairs of ten stocks from different industries had a
 * median of 54.5%; chip pairs (AMD+MU, MU+TSM, AMD+TSM) ran 73%.
 */
const TWIN_AGREE = 0.7;
/** At least this many shared trading days before a pair counts (about half a year). */
const TWIN_MIN_DAYS = 120;
/** One sector holding this share of the money, spread over two or more stocks. */
const CONCENTRATION_PCT = 50;
const EARNINGS_SOON_DAYS = 14;
/** Beat streaks shorter than this are common enough not to surprise. */
const STREAK_MIN = 4;
/** A daily drop that counts as a red day. */
export const RED_DAY_PCT = 5;
/** Trading days in "a month later". */
const MONTH_BARS = 21;
/** Fewer past red days than this is not history, it is an anecdote. */
const RED_DAY_MIN_SAMPLE = 3;
const CONGRESS_DISCLOSED_DAYS = 14;
/** A fund's 13F move older than this is not news. 13Fs land ~45 days after the quarter. */
const FUND_MOVE_MAX_DAYS = 150;
/** A position change smaller than this is a rebalance, not a decision worth a card. New and sold-out always count. */
const FUND_MOVE_MIN_PCT = 25;
/** Anniversaries count for a week, so a weekly visitor still sees one. */
const MILESTONE_WINDOW_DAYS = 7;

const DAY_MS = 86_400_000;
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);
const round = (n: number, dp = 1) => Math.round(n * 10 ** dp) / 10 ** dp;
const bucket = (n: number, size: number) => Math.floor(n / size) * size;

function values(input: InsightInput): Map<string, number> {
  const out = new Map<string, number>();
  for (const p of input.positions) {
    const px = p.price ?? lastClose(input, p.symbol) ?? p.avgPrice;
    if (px != null && p.shares != null && p.shares > 0) out.set(p.symbol, px * p.shares);
  }
  return out;
}

function lastClose(input: InsightInput, symbol: string): number | null {
  const c = input.closes.get(symbol);
  return c?.length ? c[c.length - 1].close : null;
}

/** Weight x (0.5 + the share of the portfolio's value in these symbols). */
function score(type: FactType, input: InsightInput, symbols: string[]): number {
  const v = values(input);
  const total = [...v.values()].reduce((a, b) => a + b, 0);
  const share = total > 0 ? symbols.reduce((a, s) => a + (v.get(s) ?? 0), 0) / total : 0;
  return round(TYPE_WEIGHT[type] * (0.5 + Math.min(1, share)), 3);
}

// ─── one function per type ──────────────────────────────────────────────────

export function dayAttribution(input: InsightInput): Candidate[] {
  if (!input.sessionToday) return [];
  const v = values(input);
  let moved = 0;
  let before = 0;
  const contrib: Array<{ symbol: string; usd: number; pct: number }> = [];
  for (const p of input.positions) {
    const value = v.get(p.symbol);
    if (value == null || p.changePct == null || p.price == null) continue;
    const prev = value / (1 + p.changePct / 100);
    moved += value - prev;
    before += prev;
    contrib.push({ symbol: p.symbol, usd: value - prev, pct: p.changePct });
  }
  if (before <= 0 || contrib.length < 2) return [];
  const pct = (moved / before) * 100;
  if (Math.abs(pct) < DAY_MOVE_PCT) return [];
  const top = contrib.filter((c) => Math.sign(c.usd) === Math.sign(moved)).sort((a, b) => Math.abs(b.usd) - Math.abs(a.usd))[0];
  if (!top) return [];
  const share = top.usd / moved;
  if (share < DAY_SHARE) return [];
  return [{
    type: 'day_attribution',
    key: `day_attribution:${input.today}`,
    symbols: [top.symbol],
    numbers: { symbol: top.symbol, portfolioPct: round(pct, 2), symbolPct: round(top.pct, 2), share: Math.round(Math.min(1, share) * 100) },
    surprise: score('day_attribution', input, [top.symbol]),
  }];
}

/** Share of shared days on which two stocks closed in the same direction. */
export function sameDirectionShare(a: Close[], b: Close[]): { agree: number; days: number } {
  const bBy = new Map(b.map((c) => [c.date, c.close]));
  let agree = 0;
  let n = 0;
  for (let i = 1; i < a.length; i++) {
    const b0 = bBy.get(a[i - 1].date);
    const b1 = bBy.get(a[i].date);
    if (b0 == null || b1 == null) continue;
    const ra = Math.sign(a[i].close - a[i - 1].close);
    const rb = Math.sign(b1 - b0);
    if (ra === 0 || rb === 0) continue;
    n++;
    if (ra === rb) agree++;
  }
  return { agree: n ? agree / n : 0, days: n };
}

export function twinBet(input: InsightInput): Candidate[] {
  const since = `${Number(input.today.slice(0, 4)) - 1}${input.today.slice(4)}`;
  const syms = input.positions.map((p) => p.symbol).filter((s) => (input.closes.get(s)?.length ?? 0) > TWIN_MIN_DAYS).sort();
  const out: Candidate[] = [];
  for (let i = 0; i < syms.length; i++) {
    for (let j = i + 1; j < syms.length; j++) {
      const a = input.closes.get(syms[i])!.filter((c) => c.date >= since);
      const b = input.closes.get(syms[j])!.filter((c) => c.date >= since);
      const { agree, days: n } = sameDirectionShare(a, b);
      if (n < TWIN_MIN_DAYS || agree < TWIN_AGREE) continue;
      const pct = Math.round(agree * 100);
      out.push({
        type: 'twin_bet',
        key: `twin_bet:${syms[i]}+${syms[j]}:${bucket(pct, 5)}`,
        symbols: [syms[i], syms[j]],
        // `since`: daily_closes may start later than a year ago; the sentence names the real start.
        numbers: { a: syms[i], b: syms[j], pct, days: n, since: (a[0].date > b[0].date ? a[0] : b[0]).date },
        surprise: score('twin_bet', input, [syms[i], syms[j]]),
      });
    }
  }
  return out;
}

export function hiddenConcentration(input: InsightInput): Candidate[] {
  const v = values(input);
  const total = [...v.values()].reduce((a, b) => a + b, 0);
  if (total <= 0 || v.size < 3) return [];
  const bySector = new Map<string, string[]>();
  for (const p of input.positions) {
    if (!p.sector || !v.has(p.symbol)) continue;
    bySector.set(p.sector, [...(bySector.get(p.sector) ?? []), p.symbol]);
  }
  const out: Candidate[] = [];
  for (const [sector, symbols] of bySector) {
    const pct = (symbols.reduce((a, s) => a + v.get(s)!, 0) / total) * 100;
    if (pct < CONCENTRATION_PCT || symbols.length < 2) continue;
    out.push({
      type: 'hidden_concentration',
      key: `hidden_concentration:${sector}:${bucket(pct, 10)}`,
      symbols,
      numbers: { sector, pct: Math.round(pct), count: symbols.length },
      surprise: score('hidden_concentration', input, symbols),
    });
  }
  return out;
}

/** The close-to-close move a report caused: the day itself before the open, the next day after the close. */
export function reportMove(closes: Close[], date: string, hour: string): number | null {
  const after = hour === 'bmo' ? closes.findIndex((c) => c.date >= date) : closes.findIndex((c) => c.date > date);
  if (after < 1) return null;
  // A gap (missing rows) would turn several days into one "reaction".
  if (days(closes[after - 1].date, closes[after].date) > 4) return null;
  return ((closes[after].close - closes[after - 1].close) / closes[after - 1].close) * 100;
}

export function earningsSoon(input: InsightInput): Candidate[] {
  const out: Candidate[] = [];
  for (const p of input.positions) {
    const rows = input.earnings.get(p.symbol) ?? [];
    const next = rows
      .filter((r) => r.date >= input.today && r.epsActual == null && days(input.today, r.date) <= EARNINGS_SOON_DAYS)
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    if (!next) continue;
    const closes = input.closes.get(p.symbol) ?? [];
    const moves = rows
      .filter((r) => r.date < input.today && r.epsActual != null)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 4)
      .map((r) => reportMove(closes, r.date, r.hour))
      .filter((m): m is number => m != null);
    const avgMove = moves.length >= 2 ? round(moves.reduce((a, m) => a + Math.abs(m), 0) / moves.length) : null;
    out.push({
      type: 'earnings_soon',
      key: `earnings_soon:${p.symbol}:${next.date}`,
      symbols: [p.symbol],
      numbers: { symbol: p.symbol, date: next.date, estimated: next.estimated ? 1 : 0, avgMove, reports: avgMove == null ? null : moves.length },
      // Sooner is more pressing; a projected date is less of a fact.
      surprise: round(score('earnings_soon', input, [p.symbol]) * (next.estimated ? 0.6 : 1) * (1 - days(input.today, next.date) / (EARNINGS_SOON_DAYS * 2)), 3),
    });
  }
  return out;
}

export function earningsStreak(input: InsightInput): Candidate[] {
  const out: Candidate[] = [];
  for (const p of input.positions) {
    const reported = (input.earnings.get(p.symbol) ?? [])
      .filter((r) => r.epsActual != null && r.epsEstimate != null && r.date <= input.today)
      .sort((a, b) => b.date.localeCompare(a.date));
    let n = 0;
    while (n < reported.length && reported[n].epsActual! > reported[n].epsEstimate!) n++;
    if (n < STREAK_MIN) continue;
    out.push({
      type: 'earnings_streak',
      key: `earnings_streak:${p.symbol}:${reported[0].date}`,
      symbols: [p.symbol],
      // "at least" when the whole history we hold is a beat: the streak may be longer.
      numbers: { symbol: p.symbol, quarters: n, atLeast: n === reported.length ? 1 : 0 },
      surprise: score('earnings_streak', input, [p.symbol]),
    });
  }
  return out;
}

/** Past single-day drops of RED_DAY_PCT+, and how many were higher MONTH_BARS later. Today's bar is excluded. */
export function redDayHistory(closes: number[]): { count: number; higher: number } {
  let count = 0;
  let higher = 0;
  for (let i = 1; i + MONTH_BARS < closes.length; i++) {
    if ((closes[i] - closes[i - 1]) / closes[i - 1] * 100 > -RED_DAY_PCT) continue;
    count++;
    if (closes[i + MONTH_BARS] > closes[i]) higher++;
  }
  return { count, higher };
}

export function redDayContext(input: InsightInput): Candidate[] {
  if (!input.sessionToday) return [];
  const out: Candidate[] = [];
  for (const p of input.positions) {
    if (p.changePct == null || p.changePct > -RED_DAY_PCT) continue;
    const closes = input.longCloses.get(p.symbol);
    if (!closes) continue;
    const { count, higher } = redDayHistory(closes);
    if (count < RED_DAY_MIN_SAMPLE) continue;
    out.push({
      type: 'red_day_context',
      key: `red_day_context:${p.symbol}:${input.today}`,
      symbols: [p.symbol],
      numbers: { symbol: p.symbol, todayPct: round(p.changePct, 2), count, higher, years: round(closes.length / 252, 0) },
      surprise: score('red_day_context', input, [p.symbol]),
    });
  }
  return out;
}

export function dividendIncome(input: InsightInput): Candidate[] {
  const entries = input.positions.flatMap((p) => {
    const events = input.dividends.get(p.symbol);
    return events ? holdingYear(p.symbol, events, p.shares, input.today) : [];
  }).filter((e) => e.total != null && e.total > 0);
  if (entries.length === 0) return [];
  const total = entries.reduce((a, e) => a + e.total!, 0);
  const next = entries.filter((e) => e.date >= input.today).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!next) return [];
  const payers = [...new Set(entries.map((e) => e.symbol))];
  return [{
    type: 'dividend_income',
    key: `dividend_income:${next.symbol}:${next.date}`,
    symbols: payers,
    numbers: { totalUsd: round(total, 0), payers: payers.length, nextSymbol: next.symbol, nextUsd: round(next.total!, 2), nextDate: next.date, nextProjected: next.kind === 'projected' ? 1 : 0 },
    surprise: score('dividend_income', input, payers),
  }];
}

const BUYS = new Set(['buy', 'purchase']);
const SELLS = new Set(['sell', 'sale']);

export function congressTrade(input: InsightInput): Candidate[] {
  const held = new Set(input.positions.map((p) => p.symbol));
  const out: Candidate[] = [];
  for (const t of input.congress) {
    const side = BUYS.has(t.tradeType.toLowerCase()) ? 'buy' : SELLS.has(t.tradeType.toLowerCase()) ? 'sell' : null;
    if (!side || !held.has(t.symbol) || !t.disclosureDate) continue;
    if (t.assetType && t.assetType !== 'Stock') continue;
    const age = days(t.disclosureDate, input.today);
    if (age < 0 || age > CONGRESS_DISCLOSED_DAYS) continue;
    const key = `congress_trade:${t.symbol}:${t.slug}:${t.transactionDate}:${side}`;
    if (out.some((c) => c.key === key)) continue;
    out.push({
      type: 'congress_trade',
      key,
      symbols: [t.symbol],
      numbers: { symbol: t.symbol, member: t.displayName, slug: t.slug, side, tradeDate: t.transactionDate, amountRange: t.amountRange },
      surprise: round(score('congress_trade', input, [t.symbol]) * (1 - age / (CONGRESS_DISCLOSED_DAYS * 2)), 3),
    });
  }
  return out;
}

export function fundMoved(input: InsightInput): Candidate[] {
  // ~18 funds trade most big stocks every quarter; a 3% trim is noise. One move per stock: the biggest position.
  const best = new Map<string, FundMove>();
  for (const m of input.fundMoves) {
    if (days(m.period, input.today) > FUND_MOVE_MAX_DAYS) continue;
    if (m.sharesChangePct != null && Math.abs(m.sharesChangePct) < FUND_MOVE_MIN_PCT) continue;
    const prev = best.get(m.symbol);
    if (!prev || m.valueUsd > prev.valueUsd) best.set(m.symbol, m);
  }
  return [...best.values()]
    .map((m) => ({
      type: 'fund_moved' as const,
      key: `fund_moved:${m.fund.slug}:${m.symbol}:${m.period}`,
      symbols: [m.symbol],
      numbers: { symbol: m.symbol, fund: m.fund.name, slug: m.fund.slug, status: m.status, pct: m.sharesChangePct == null ? null : Math.round(Math.abs(m.sharesChangePct)), period: m.period },
      surprise: score('fund_moved', input, [m.symbol]),
    }));
}

export function healthChange(input: InsightInput): Candidate[] {
  const out: Candidate[] = [];
  for (const p of input.positions) {
    const all = input.health.get(p.symbol) ?? [];
    if (!all.length) continue;
    // Only within the newest scoring method: a rescore is not the company changing.
    const method = all[all.length - 1].method;
    const pts = all.filter((h) => h.method === method);
    const from = pts.find((h) => !p.purchased || h.date >= p.purchased) ?? pts[0];
    const to = pts[pts.length - 1];
    if (from === to || from.grade === to.grade) continue;
    out.push({
      type: 'health_change',
      key: `health_change:${p.symbol}:${from.date}:${from.grade}>${to.grade}`,
      symbols: [p.symbol],
      numbers: { symbol: p.symbol, from: from.grade, to: to.grade, since: from.date, sinceBought: p.purchased && from.date >= p.purchased ? 1 : 0 },
      surprise: score('health_change', input, [p.symbol]),
    });
  }
  return out;
}

export function milestone(input: InsightInput): Candidate[] {
  const out: Candidate[] = [];
  for (const p of input.positions) {
    const px = p.price ?? lastClose(input, p.symbol);
    const gainPct = px != null && p.avgPrice ? ((px - p.avgPrice) / p.avgPrice) * 100 : null;
    if (p.purchased) {
      const years = Number(input.today.slice(0, 4)) - Number(p.purchased.slice(0, 4));
      const anniv = `${input.today.slice(0, 4)}${p.purchased.slice(4)}`;
      const since = days(anniv, input.today);
      if (years >= 1 && since >= 0 && since < MILESTONE_WINDOW_DAYS) {
        out.push({
          type: 'milestone',
          key: `milestone:${p.symbol}:${years}y`,
          symbols: [p.symbol],
          numbers: { symbol: p.symbol, kind: 'anniversary', years, gainPct: gainPct == null ? null : round(gainPct) },
          surprise: score('milestone', input, [p.symbol]),
        });
      }
    }
    // Doubled, tripled...: the multiple is the key, so each is shown once.
    const multiple = gainPct == null ? 0 : Math.floor(1 + gainPct / 100);
    if (multiple >= 2) {
      out.push({
        type: 'milestone',
        key: `milestone:${p.symbol}:${multiple}x`,
        symbols: [p.symbol],
        numbers: { symbol: p.symbol, kind: 'multiple', multiple, gainPct: round(gainPct!) },
        surprise: score('milestone', input, [p.symbol]),
      });
    }
  }
  return out;
}

/** Last full calendar month: the stocks you own now (today's share counts) against SPY, from daily closes. */
export function vsIndex(input: InsightInput): Candidate[] {
  const thisMonth = input.today.slice(0, 7);
  const spy = input.closes.get('SPY') ?? [];
  const inMonth = (c: Close[], m: string) => c.filter((x) => x.date.slice(0, 7) === m);
  const before = (c: Close[], m: string) => c.filter((x) => x.date.slice(0, 7) < m).at(-1);
  const month = spy.filter((c) => c.date.slice(0, 7) < thisMonth).at(-1)?.date.slice(0, 7);
  if (!month) return [];
  const change = (c: Close[]) => {
    const start = before(c, month);
    const end = inMonth(c, month).at(-1);
    return start && end ? { start: start.close, end: end.close } : null;
  };
  const spyChange = change(spy);
  if (!spyChange) return [];
  let start = 0;
  let end = 0;
  let counted = 0;
  for (const p of input.positions) {
    const c = change(input.closes.get(p.symbol) ?? []);
    if (!c || !p.shares) continue;
    start += c.start * p.shares;
    end += c.end * p.shares;
    counted++;
  }
  // Half the portfolio missing from daily_closes would make "your stocks" a few of them.
  if (counted < 2 || counted < input.positions.length / 2) return [];
  return [{
    type: 'vs_index',
    key: `vs_index:${month}`,
    symbols: [],
    numbers: { month, pct: round(((end - start) / start) * 100), spyPct: round(((spyChange.end - spyChange.start) / spyChange.start) * 100), counted, total: input.positions.length },
    surprise: score('vs_index', input, []),
  }];
}

export function biggestWinner(input: InsightInput): Candidate[] {
  if (input.positions.length < 2) return [];
  const gains = input.positions
    .map((p) => ({ p, px: p.price ?? lastClose(input, p.symbol) }))
    .filter(({ p, px }) => px != null && p.avgPrice != null && p.avgPrice > 0 && p.shares)
    .map(({ p, px }) => ({ p, usd: (px! - p.avgPrice!) * p.shares!, pct: ((px! - p.avgPrice!) / p.avgPrice!) * 100 }))
    .sort((a, b) => b.usd - a.usd);
  const top = gains[0];
  if (!top || top.usd <= 0) return [];
  return [{
    type: 'biggest_winner',
    key: `biggest_winner:${top.p.symbol}:${bucket(top.pct, 25)}`,
    symbols: [top.p.symbol],
    numbers: { symbol: top.p.symbol, gainUsd: round(top.usd, 0), gainPct: round(top.pct) },
    surprise: score('biggest_winner', input, [top.p.symbol]),
  }];
}

const ALL: Record<FactType, (input: InsightInput) => Candidate[]> = {
  day_attribution: dayAttribution,
  twin_bet: twinBet,
  hidden_concentration: hiddenConcentration,
  earnings_soon: earningsSoon,
  earnings_streak: earningsStreak,
  red_day_context: redDayContext,
  dividend_income: dividendIncome,
  congress_trade: congressTrade,
  fund_moved: fundMoved,
  health_change: healthChange,
  milestone,
  vs_index: vsIndex,
  biggest_winner: biggestWinner,
};

/** Every candidate fact for this portfolio today. */
export function allCandidates(input: InsightInput): Candidate[] {
  return FACT_TYPES.flatMap((t) => ALL[t](input));
}
