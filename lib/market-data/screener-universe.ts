import { SP500_TICKERS } from './sp500';
import { NASDAQ100_TICKERS } from './nasdaq100';
import type { IndexChangesPayload } from './index-events';
import { createServerClient } from '@/lib/supabase/client';
import { getTickerOverride } from './ticker-overrides';
import { getUsStocksList } from '@/lib/twelvedata/twelvedata-client';
import { isUsExchange } from '@/lib/assets/asset-type';

/**
 * Static fallback universe (S&P 500). Used when the DB-backed
 * `screener_universe` table is empty or unreachable.
 */
export { SP500_TICKERS as SCREENER_UNIVERSE } from './sp500';

/**
 * Market-cap floor above which a tier-0 (on-demand) ticker is promoted to
 * tier 1 (actively refreshed). $2B ≈ the small-cap line, giving the active set
 * roughly S&P 1500 breadth, self-maintaining as companies grow/shrink.
 */
export const MARKET_CAP_PROMOTION_FLOOR = 2_000_000_000;

interface TickerRow { ticker: string }

/**
 * The actively-refreshed universe (tier 1), ordered by market cap so the most
 * significant names are refreshed first if a cron run is cut short. Falls back
 * to the static S&P 500 list when the table is empty or the query fails.
 *
 * Paged: PostgREST returns at most 1000 rows per request. Unpaged, the
 * 1,362-ticker universe came back as its top 1000, so the refresh cron said
 * `done` at batch 200 every night and the smallest ~360 names went weeks
 * without a refresh.
 */
export async function getActiveUniverse(): Promise<string[]> {
  const PAGE = 1000;
  try {
    const supabase = createServerClient();
    const tickers: string[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from('screener_universe')
        .select('ticker')
        .eq('tier', 1)
        .order('market_cap', { ascending: false, nullsFirst: false })
        .order('ticker', { ascending: true })
        .range(from, from + PAGE - 1);
      if (error || !data) return [...SP500_TICKERS];
      tickers.push(...(data as TickerRow[]).map((r) => r.ticker));
      if (data.length < PAGE) break;
    }
    return tickers.length > 0 ? tickers : [...SP500_TICKERS];
  } catch {
    return [...SP500_TICKERS];
  }
}

/**
 * A batch of tier-0 (on-demand-only) tickers to refresh during a discovery
 * sweep — least-recently-refreshed first so coverage rotates over time. Their
 * stats get cached and any that clear the market-cap floor are promoted.
 */
export async function getDiscoveryBatch(limit: number): Promise<string[]> {
  try {
    const supabase = createServerClient();
    const { data, error } = await supabase
      .from('screener_universe')
      .select('ticker')
      .eq('tier', 0)
      .order('last_refreshed_at', { ascending: true, nullsFirst: true })
      .order('ticker', { ascending: true })
      .limit(limit);
    if (error || !data) return [];
    return (data as TickerRow[]).map((r) => r.ticker);
  } catch {
    return [];
  }
}

/**
 * Makes every S&P 500 and Nasdaq-100 member tier 1. Runs weekly, after the
 * constituent sync: it used to run only in the manual seed, so a company that
 * joined an index or listed after June 2026 (SPCX, HONA, VYLR) never got a row.
 *
 * Pass the sync's own events too: the lists deployed here only catch up when
 * the sync's commit is merged. Writing every member, not just the new ones,
 * repairs a week whose request failed.
 */
export async function addIndexMembers(events: IndexChangesPayload['events'] = []): Promise<number> {
  const added = events.filter((e) => e.change === 'added');
  // The Dow 30 is a subset of the S&P 500.
  const sp500 = new Set([...SP500_TICKERS, ...added.filter((e) => e.indexId !== 'nasdaq100').map((e) => e.ticker)]);
  const rows = [...new Set([...sp500, ...NASDAQ100_TICKERS, ...added.map((e) => e.ticker)])]
    .map((ticker) => ({ ticker, tier: 1, source: sp500.has(ticker) ? 'sp500' : 'nasdaq100' }));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (createServerClient() as any).from('screener_universe').upsert(rows, { onConflict: 'ticker' });
  if (error) throw new Error(`adding index members: ${error.message}`);
  return rows.length;
}

/**
 * Whether a set of TwelveData exchange names includes a real US listing. IEX
 * alone isn't one: it is a venue every US stock also trades on, and the row
 * TwelveData leaves behind when a company is acquired (KVUE, QRVO, RAMP). Its
 * quote then fails with a vague 400 instead of "symbol is invalid".
 */
export function isListedInUs(exchanges: string[]): boolean {
  return exchanges.some((e) => isUsExchange(e) && e.toUpperCase() !== 'IEX');
}

/** Asks TwelveData's reference list (1 credit). Stocks only: /stocks has no ETFs. */
export async function hasUsListing(ticker: string): Promise<boolean> {
  // Any country, then the exchange: an ADR's row can carry the issuer's
  // home country while it trades on the NYSE.
  return isListedInUs((await getUsStocksList({ symbol: ticker, country: '' })).map((s) => s.exchange));
}

/**
 * Removes the given tickers from the universe and the screener when
 * TwelveData's reference list no longer has them as a US listing. When a US
 * company is acquired the bare symbol either stops resolving or goes to a
 * foreign listing (EA to Energy Absolute on SET, MRO to Melrose on LSE). The
 * refresh used to skip them and move on, so they stayed tier 1 forever, every
 * sweep paid for them again, and the screener kept their last US row: MRO
 * showed as Melrose with a $599B market cap counted in pence.
 *
 * Each candidate is checked against /stocks first, so a symbol that merely
 * resolves oddly but is still listed here stays. A failed lookup keeps it too.
 * Known collisions in ticker-overrides (CTRA, K) are left alone.
 */
export async function dropDelistedTickers(candidates: string[]): Promise<string[]> {
  const checks = await Promise.allSettled(
    candidates
      .filter((t) => !getTickerOverride(t))
      .map(async (t) => ((await hasUsListing(t)) ? null : t)),
  );
  const drop = checks.flatMap((c) => (c.status === 'fulfilled' && c.value ? [c.value] : []));
  if (drop.length === 0) return [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createServerClient() as any;
  const [universe, stats] = await Promise.all([
    db.from('screener_universe').delete().in('ticker', drop),
    db.from('screener_stats').delete().in('ticker', drop),
  ]);
  if (universe.error || stats.error) {
    console.error('[screener-universe] dropping delisted tickers failed:', universe.error ?? stats.error);
  } else {
    console.warn(`[screener-universe] dropped tickers TwelveData no longer lists in the US: ${drop.join(', ')}`);
  }
  return drop;
}
