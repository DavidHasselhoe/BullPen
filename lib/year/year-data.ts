import 'server-only';
import { cache } from 'react';
import { addDays } from '@/lib/dates/calendar-format';
import { createServerClient } from '@/lib/supabase/client';
import { fetchAllPages } from '@/lib/supabase/paging';
import { getClosesOn } from '@/lib/market-data/daily-closes';
import { getDisplayNames } from '@/lib/market-data/display-names';
import { YEAR_TICKERS } from '@/lib/year/year-tickers';
import { buildYearStory, YEAR_BASE, YEAR_END, type YearSeries, type YearStory } from '@/lib/year/year-story';

/** The newest day with a stored close, on or before `date`. */
async function latestClose(date: string): Promise<string | null> {
  const { data, error } = await createServerClient()
    .from('daily_closes')
    .select('date')
    .lte('date', date)
    .order('date', { ascending: false })
    .limit(1)
    .returns<Array<{ date: string }>>();
  if (error) throw new Error(`daily_closes read failed: ${error.message}`);
  return data?.[0]?.date ?? null;
}

/** Every company's year so far in percent, and the close it runs to. Stored closes only: no credits. */
export const getYearMoves = cache(async (): Promise<{ end: string; moves: Map<string, number> } | null> => {
  const first = await getClosesOn(YEAR_BASE, YEAR_TICKERS);
  let end = await latestClose(YEAR_END);
  while (end && end > YEAR_BASE) {
    const last = await getClosesOn(end, YEAR_TICKERS);
    // A backfill fills a new day one company at a time: until nearly all have it, use the day before.
    if (last.size >= first.size * 0.9) {
      const moves = new Map<string, number>();
      for (const [ticker, close] of last) {
        const base = first.get(ticker);
        if (base) moves.set(ticker, (close / base - 1) * 100);
      }
      return { end, moves };
    }
    end = await latestClose(addDays(end, -1));
  }
  return null;
});

/** The companies /2026 can show: listed for the whole year, with a close on both ends of it. */
export async function getYearCompanies(): Promise<{ ticker: string; name: string }[]> {
  const year = await getYearMoves();
  if (!year) return [];
  const tickers = [...year.moves.keys()];
  const names = await getDisplayNames(tickers);
  return tickers
    .map((ticker) => ({ ticker, name: names.get(ticker) ?? ticker }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The slides for a set of picks, or null when any of them is not covered. */
export const getYearStory = cache(async (slugTickers: string): Promise<(YearStory & { end: string }) | null> => {
  const tickers = slugTickers.split(',');
  const year = await getYearMoves();
  if (!year || tickers.some((t) => !year.moves.has(t))) return null;

  const supabase = createServerClient();
  // 4 companies x ~252 sessions is past PostgREST's 1000-row cap.
  // ponytail: one page per ~4 companies, one after another. Fine for the 10 people own today; fetch in parallel if someone syncs 50.
  const [{ rows, error }, names] = await Promise.all([
    fetchAllPages<{ ticker: string; date: string; close: number }>(() =>
      supabase
        .from('daily_closes')
        .select('ticker, date, close')
        .in('ticker', tickers)
        .gte('date', YEAR_BASE)
        .lte('date', year.end)
        .order('ticker')
        .order('date')
        .returns<Array<{ ticker: string; date: string; close: number }>>()
    ),
    getDisplayNames(tickers),
  ]);
  if (error) throw new Error(`daily_closes read failed: ${error}`);

  const series = tickers.map((ticker): YearSeries => ({
    ticker,
    name: names.get(ticker) ?? ticker,
    closes: rows.filter((r) => r.ticker === ticker).map((r) => ({ date: r.date, close: Number(r.close) })),
  }));
  return { ...buildYearStory(series, year.moves.get('SPY') ?? null), end: year.end };
});
