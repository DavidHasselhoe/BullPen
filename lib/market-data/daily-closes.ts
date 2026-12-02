/**
 * Official daily closes for S&P 500 members (table daily_closes, migration
 * 205), behind the heatmap's 1W / 1M / YTD views.
 *
 * Two writers, one table:
 *  - backfillDailyCloses: /time_series once per stock (1 credit each, ~503
 *    for the index), run by scripts/backfill-daily-closes.ts.
 *  - recordPreviousCloses: every trading morning, the previous session's close
 *    from the quotes' previous_close. Goes through seedPrices, so it is free
 *    when the heatmap or a price stream has the quotes in Redis and ~503
 *    credits (reserved, chunked) when nobody does.
 */

import { createServerClient } from '@/lib/supabase/client';
import { getStockCandles } from '@/lib/twelvedata/twelvedata-client';
import { waitForCronCreditBudget } from '@/lib/twelvedata/credit-budget';
import { seedPrices } from '@/lib/market-data/seed-prices';
import { isTradingDay, previousTradingDay } from '@/lib/market-data/trading-day';
import { addDays, todayET } from '@/lib/dates/calendar-format';
import { fetchAllPages } from '@/lib/supabase/paging';

async function upsert(rows: Array<{ ticker: string; date: string; close: number }>): Promise<number> {
  if (rows.length === 0) return 0;
  const supabase = createServerClient();
  for (let i = 0; i < rows.length; i += 1000) {
    const { error } = await supabase
      .from('daily_closes')
      // daily_closes is newer than the generated Supabase types, which type it as never.
      .upsert(rows.slice(i, i + 1000) as never, { onConflict: 'ticker,date' });
    if (error) throw new Error(`daily_closes upsert failed: ${error.message}`);
  }
  return rows.length;
}

/** One /time_series call (1 credit), closes from `from` up to yesterday ET. Today's bar is unfinished, so it is never stored. */
export async function backfillTicker(ticker: string, from: string): Promise<number> {
  const today = todayET();
  await waitForCronCreditBudget(1);
  const candles = await getStockCandles(ticker, 0, 0, 'D', {
    startDate: `${from} 00:00:00`,
    endDate: `${today} 00:00:00`,
  });
  const rows = candles.t
    .map((t, i) => ({
      ticker,
      date: new Date(t * 1000).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }),
      close: candles.c[i],
    }))
    .filter((r) => r.date < today && r.close > 0 && isFinite(r.close));
  return upsert(rows);
}

/** Most tickers repaired with /time_series in one run (1 credit each). Past it, the next run carries on. */
const MAX_REPAIRS = 60;

/**
 * Stores the previous session's close for every ticker, then repairs any
 * ticker still missing a close in the last two weeks. Run it during the
 * regular session: a seed quote left over from the day before (seen
 * 2026-12-02 in pre-market, MSFT's previous close was Nov 30's) would file
 * the wrong day's close. As a second guard, a quote whose previous close
 * equals the stored close of the session before is treated as stale and
 * repaired from /time_series instead. Skips non-trading days, where the date
 * would be ambiguous.
 */
export async function recordPreviousCloses(
  tickers: string[]
): Promise<{ date: string | null; fromQuotes: number; stale: number; repaired: number; stillMissing: string[] }> {
  const today = todayET();
  if (!isTradingDay(today)) return { date: null, fromQuotes: 0, stale: 0, repaired: 0, stillMissing: [] };
  const date = previousTradingDay(today);
  const before = await getClosesOn(previousTradingDay(date), tickers);

  const rows: Array<{ ticker: string; date: string; close: number }> = [];
  let stale = 0;
  await seedPrices(tickers, (ticker, quote) => {
    const close = quote.previousClose;
    if (!(close > 0) || !isFinite(close)) return;
    if (before.get(ticker) === close) stale++;
    else rows.push({ ticker, date, close });
  });
  const fromQuotes = await upsert(rows);

  // Anything without a close in the last two weeks: the stale quotes above, a
  // missed run, an index addition.
  const since = addDays(date, -14);
  // ~10 sessions x 503 tickers is past PostgREST's 1000-row cap: page it.
  const supabase = createServerClient();
  const { rows: recent, error } = await fetchAllPages<{ ticker: string; date: string }>(() =>
    supabase
      .from('daily_closes')
      .select('ticker, date')
      .gte('date', since)
      .in('ticker', tickers)
      .order('ticker')
      .order('date')
      .returns<Array<{ ticker: string; date: string }>>()
  );
  if (error) throw new Error(`daily_closes read failed: ${error}`);
  const have = new Set(recent.map((r) => `${r.ticker}|${r.date}`));
  const sessions: string[] = [];
  for (let d = date; d >= since; d = previousTradingDay(d)) sessions.push(d);
  const gaps = tickers.filter((t) => sessions.some((d) => !have.has(`${t}|${d}`)));

  let repaired = 0;
  const stillMissing: string[] = [];
  for (const [i, ticker] of gaps.entries()) {
    if (i >= MAX_REPAIRS) {
      stillMissing.push(ticker);
      continue;
    }
    try {
      repaired += (await backfillTicker(ticker, since)) > 0 ? 1 : 0;
    } catch {
      stillMissing.push(ticker);
    }
  }
  return { date, fromQuotes, stale, repaired, stillMissing };
}

/** ticker → close on `date`, for the heatmap. */
export async function getClosesOn(date: string, tickers: string[]): Promise<Map<string, number>> {
  const { data, error } = await createServerClient()
    .from('daily_closes')
    .select('ticker, close')
    .eq('date', date)
    .in('ticker', tickers)
    .returns<Array<{ ticker: string; close: number }>>();
  if (error) throw new Error(`daily_closes read failed: ${error.message}`);
  return new Map((data ?? []).map((r) => [r.ticker, Number(r.close)]));
}
