import 'server-only';
import { addDays } from '@/lib/dates/calendar-format';
import { getDisplayNames } from '@/lib/market-data/display-names';
import { createServerClient } from '@/lib/supabase/client';
import { fetchAllPages } from '@/lib/supabase/paging';
import { logger } from '@/lib/utils/logger';
import { countVisits, type PersonFacts } from '@/lib/year/year-person';
import type { YearLock } from '@/lib/year/year-lock';
import { YEAR, YEAR_BASE } from '@/lib/year/year-story';

const FROM = `${YEAR}-01-01T00:00:00Z`;
const TO = `${YEAR + 1}-01-01T00:00:00Z`;

/** Days a stock has to have been known, and percent it has to have risen since. */
const MISSED = { days: 30, pct: 20 };
const FIND = { days: 14, pct: 5 };

/** Rows, or null when the read failed: no fact is better than a partial number. */
async function read<T>(what: string, query: PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[] | null> {
  const { data, error } = await query;
  if (error) logger.error(`[year] ${what} read failed`, error);
  return error ? null : data;
}

/** What the signed-in person did this year. Stored rows only: no paid calls. */
export async function getPersonFacts(userId: string, year: { end: string; moves: Map<string, number> }, owned: number, lock: YearLock | null): Promise<PersonFacts> {
  const db = createServerClient();
  const [visitRows, chats, lessons, watchlist, person, held, bought, sold] = await Promise.all([
    fetchAllPages<{ ticker: string; visited_at: string }>(() =>
      db.from('stock_page_visits').select('ticker, visited_at').eq('user_id', userId).gte('visited_at', FROM).lt('visited_at', TO).order('visited_at').order('id')
        .returns<Array<{ ticker: string; visited_at: string }>>()),
    read('chats', db.from('ai_conversations').select('messages').eq('user_id', userId).gte('created_at', FROM).lt('created_at', TO).returns<Array<{ messages: { role?: string }[] | null }>>()),
    db.from('academy_user_lesson_progress').select('id', { count: 'exact', head: true }).eq('user_id', userId).gte('completed_at', FROM).lt('completed_at', TO),
    lock ? lock.watchlist : read('watchlist', db.from('user_watchlist').select('symbol, added_at').eq('user_id', userId).order('added_at').returns<Array<{ symbol: string; added_at: string }>>()),
    read('name', db.from('users').select('full_name').eq('id', userId).returns<Array<{ full_name: string | null }>>()),
    // closed-ok: a stock they sold was owned, so it is not one they never bought
    read('holdings', db.from('user_holdings').select('symbol').eq('user_id', userId).returns<Array<{ symbol: string }>>()),
    read('purchases', db.from('holding_purchases').select('symbol').eq('user_id', userId).returns<Array<{ symbol: string }>>()),
    read('sales', db.from('holding_sales').select('symbol').eq('user_id', userId).returns<Array<{ symbol: string }>>()),
  ]);
  if (visitRows.error) logger.error('[year] visits read failed', new Error(visitRows.error));

  const visits = visitRows.error ? [] : countVisits(visitRows.rows);
  const top = visits.filter((v) => year.moves.has(v.ticker)).slice(0, 4);
  // The first day each stock was put on any list.
  const followed = new Map<string, string>();
  for (const w of watchlist ?? []) {
    const t = w.symbol.toUpperCase();
    if (!followed.has(t)) followed.set(t, w.added_at.slice(0, 10));
  }

  /** The stock that rose most since the day the person met it, if it rose enough. */
  const bestSince = async (known: Map<string, string>, rule: { days: number; pct: number }) => {
    const old = [...known].filter(([t, day]) => year.moves.has(t) && day <= addDays(year.end, -rule.days));
    if (old.length === 0) return null;
    // ponytail: two small indexed reads per stock. Fine for the ~40 a heavy user has; one SQL function if someone follows hundreds.
    const rises = await Promise.all(old.map(async ([ticker, day]) => {
      const close = (ascending: boolean) => {
        const q = db.from('daily_closes').select('close').eq('ticker', ticker);
        return read('close', (ascending ? q.gte('date', day < YEAR_BASE ? YEAR_BASE : day) : q.lte('date', year.end)).order('date', { ascending }).limit(1).returns<Array<{ close: number }>>());
      };
      const [then, now] = await Promise.all([close(true), close(false)]);
      return { ticker, pct: then?.[0] && now?.[0] ? (Number(now[0].close) / Number(then[0].close) - 1) * 100 : -Infinity };
    }));
    const best = rises.sort((a, b) => b.pct - a.pct)[0];
    return best.pct >= rule.pct ? best : null;
  };

  const everOwned = lock ? new Set(lock.ever_owned) : held && bought && sold && new Set([...held, ...bought, ...sold].map((r) => r.symbol.toUpperCase()));
  const met = new Map(followed);
  for (const v of visits) {
    const day = met.get(v.ticker);
    // Two looks are curiosity. Three, or following it, is interest.
    if (day ? v.first < day : v.visits >= 3) met.set(v.ticker, v.first);
  }
  const neverOwned = everOwned && new Map([...met].filter(([t]) => !everOwned.has(t)));
  const [missed, find] = await Promise.all([
    owned > 0 && neverOwned ? bestSince(neverOwned, MISSED) : null,
    owned === 0 ? bestSince(followed, FIND) : null,
  ]);

  const names = await getDisplayNames([...top.map((v) => v.ticker), ...(missed ? [missed.ticker] : []), ...(find ? [find.ticker] : [])]);
  const name = (ticker: string) => names.get(ticker) ?? ticker;
  return {
    firstName: person?.[0]?.full_name?.trim().split(/\s+/)[0] || null,
    opened: top.map(({ ticker, visits: n, days }) => ({ ticker, name: name(ticker), visits: n, days })),
    openedCount: visits.length,
    bull: lock?.bull ?? (chats ?? []).flatMap((c) => (Array.isArray(c.messages) ? c.messages : [])).filter((m) => m.role === 'user').length,
    lessons: lessons.count ?? 0,
    followed: followed.size,
    owned,
    missed: missed && { ...missed, name: name(missed.ticker), visits: visits.find((v) => v.ticker === missed.ticker)?.visits ?? 0 },
    find: find && { ...find, name: name(find.ticker) },
  };
}
