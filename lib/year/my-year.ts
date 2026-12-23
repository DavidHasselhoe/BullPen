import 'server-only';
import { getCurrentUserId } from '@/lib/auth/server-session';
import { getHoldings } from '@/lib/holdings/holdings-db';
import { getClosesOn } from '@/lib/market-data/daily-closes';
import { createServerClient } from '@/lib/supabase/client';
import { listWatchlistItems } from '@/lib/watchlist/list-items';
import { getYearLock, type YearLock } from '@/lib/year/year-lock';
import { getYearMoves, getYearStory } from '@/lib/year/year-data';
import { getPersonFacts } from '@/lib/year/year-person-data';
import { favoriteSector, type MyYear, type YearStory } from '@/lib/year/year-story';

type Mine = { story: YearStory & { end: string }; mine: MyYear };

/**
 * The signed-in person's year: the stocks they own, or the ones they follow
 * when they own none. Null when signed out or nothing has a full year of
 * closes. Works on the CDN copy too: force-static sees no cookies, so no user.
 */
export async function getMyYear(): Promise<Mine | null> {
  const userId = await getCurrentUserId();
  return userId ? getYearOf(userId, await getYearLock(userId)) : null;
}

/** With a lock, what they own and follow is read from it and not from today. */
export async function getYearOf(userId: string, lock: YearLock | null): Promise<Mine | null> {
  const [year, owned] = await Promise.all([getYearMoves(), lock ?? getHoldings(userId)]);
  if (!year) return null;

  // daily_closes holds US listings in dollars: a Frankfurt listing can share a US ticker.
  const usd = (h: { trading_currency?: string | null }) => (h.trading_currency ?? 'USD') === 'USD';
  const covered = (symbol: string) => year.moves.has(symbol.toUpperCase());
  const holdings = owned.holdings ?? [];
  const inStory = holdings.filter((h) => usd(h) && covered(h.symbol));
  const own = inStory.length > 0;
  const symbols = own ? inStory.map((h) => h.symbol) : (lock?.watchlist ?? await listWatchlistItems(userId)).map((w) => w.symbol).filter(covered);
  const tickers = [...new Set(symbols.map((s) => s.toUpperCase()))].sort();
  if (tickers.length === 0) return null;

  const [story, sectors, closes, person] = await Promise.all([
    getYearStory(tickers.join(',')),
    createServerClient().from('screener_stats').select('ticker, sector').in('ticker', tickers).returns<Array<{ ticker: string; sector: string | null }>>(),
    own ? getClosesOn(year.end, tickers) : null,
    getPersonFacts(userId, year, new Set(holdings.map((h) => h.symbol.toUpperCase())).size, lock),
  ]);
  if (!story) return null;

  // Only with every position counted: a partial total would be a wrong number.
  let sinceBought: number | null = null;
  if (closes && inStory.length === holdings.length && holdings.every((h) => h.quantity && h.avg_price)) {
    const cost = holdings.reduce((n, h) => n + h.quantity! * h.avg_price!, 0);
    const value = holdings.reduce((n, h) => n + h.quantity! * closes.get(h.symbol.toUpperCase())!, 0);
    sinceBought = (value / cost - 1) * 100;
  }

  return {
    story,
    mine: {
      own,
      person,
      favorite: favoriteSector(sectors.data ?? []),
      sinceBought,
      skipped: own ? [...new Set(holdings.filter((h) => !inStory.includes(h)).map((h) => h.symbol))] : [],
    },
  };
}
