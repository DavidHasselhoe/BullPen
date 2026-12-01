import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/security/api-security';
import { createServerClient } from '@/lib/supabase/client';
import { OPEN_POSITION_FILTER } from '@/lib/holdings/open-position';
import { listingMic } from '@/lib/assets/asset-type';
import { TwelveDataRateLimitError } from '@/lib/twelvedata/twelvedata-client';
import { getMonthCloses, monthClosesKey } from '@/lib/market-data/month-closes';
import { sessionDateET, usMarketHolidays } from '@/lib/market-data/trading-day';
import { addDays, monthKeyOf } from '@/lib/dates/calendar-format';
import { closeOnOrBefore } from '@/lib/watchlist/scorecard';

/** Bounds a cold call at this many credits (1 per symbol). Holdings come first. */
const MAX_SYMBOLS = 60;

const isTradingDay = (d: string) => {
  const dow = new Date(`${d}T12:00:00Z`).getUTCDay();
  return dow !== 0 && dow !== 6 && !usMarketHolidays(Number(d.slice(0, 4))).has(d);
};

export interface SinceResponse {
  /** The person's last active day before today (YYYY-MM-DD), or null: no card. */
  since: string | null;
  /** Each symbol's close on or before `since`, in its listing currency. */
  closes: Record<string, number>;
}

/**
 * GET /api/home/since
 *
 * Home's "Since Tuesday" card: the day this person was last here
 * (user_active_days, migration 182) and each stock they own or watch at that
 * day's close. The client prices "now" with the quotes Home already loads.
 *
 * `since` is null unless at least one full session closed after that day: a
 * visit yesterday is already today's change, which PortfolioHero shows.
 * Closes come from the shared dailycloses cache; a cold symbol costs 1
 * reserved credit and drops out if the budget refuses.
 */
async function handler(_req: NextRequest, _ctx: unknown, session: { userId: string }): Promise<NextResponse> {
  const none: SinceResponse = { since: null, closes: {} };
  const supabase = createServerClient();
  const todayUTC = new Date().toISOString().slice(0, 10);

  const { data: visit } = await supabase
    .from('user_active_days')
    .select('day')
    .eq('user_id', session.userId)
    .lt('day', todayUTC)
    .order('day', { ascending: false })
    .limit(1)
    .maybeSingle();
  const since = (visit as { day: string } | null)?.day;
  if (!since) return NextResponse.json(none);

  // The session today's change is measured from; the card needs one before it.
  let prevSession = addDays(sessionDateET(), -1);
  while (!isTradingDay(prevSession)) prevSession = addDays(prevSession, -1);
  if (since >= prevSession) return NextResponse.json(none);

  const [{ data: holdingRows }, { data: watched }] = await Promise.all([
    supabase.from('user_holdings').select('symbol, mic_code').eq('user_id', session.userId).or(OPEN_POSITION_FILTER),
    supabase.from('user_watchlist').select('symbol').eq('user_id', session.userId),
  ]);
  type Row = { symbol: string; mic_code?: string | null };
  const holdings = holdingRows as Row[] | null;
  // ponytail: a holding pinned to a non-US listing (mic_code) is left out, since
  // the bare-symbol close could be another listing's. Pass the mic to
  // getMonthCloses if foreign holdings become common.
  const pinned = new Set((holdings ?? []).filter((h) => listingMic(h.mic_code)).map((h) => h.symbol));
  const symbols = [...new Set([...(holdings ?? []), ...((watched as Row[] | null) ?? [])].map((r) => r.symbol))]
    .filter((s) => !pinned.has(s))
    .slice(0, MAX_SYMBOLS);
  if (symbols.length === 0) return NextResponse.json(none);

  const month = monthKeyOf(since);
  let result: Awaited<ReturnType<typeof getMonthCloses>>;
  try {
    result = await getMonthCloses(symbols.map((symbol) => ({ symbol, month })));
  } catch (error) {
    if (error instanceof TwelveDataRateLimitError) return NextResponse.json({ error: 'plan_restricted' }, { status: 200 });
    throw error;
  }

  const closes: Record<string, number> = {};
  for (const symbol of symbols) {
    const close = closeOnOrBefore(result.closes.get(monthClosesKey(symbol, month)), since);
    if (close != null && close > 0) closes[symbol] = close;
  }
  return NextResponse.json({ since, closes } satisfies SinceResponse);
}

export const GET = withAuth(handler, { rateLimit: { windowMs: 60_000, maxRequests: 20 } });
