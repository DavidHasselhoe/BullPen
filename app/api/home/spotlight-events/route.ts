/**
 * GET /api/home/spotlight-events?symbols=AVGO,NVDA
 *
 * Which of these stocks has a reason to be Home's "up close" stock today: an
 * earnings report in the next week, or a filing that named it in the last two
 * weeks (a member of Congress disclosing a trade, a fund's 13F). The client
 * adds today's moves, which it already has, and picks.
 *
 * Stored rows only, no TwelveData call: the cron-warmed earnings calendar
 * (allowFetch: false), congress_trades and the 13F tables. Public records keyed
 * by the symbol list, so CDN-cached like the spotlight itself.
 */

import { NextRequest, NextResponse } from 'next/server';
import { withRateLimit } from '@/lib/security/api-security';
import { createServerClient } from '@/lib/supabase/client';
import { validateTicker } from '@/lib/security/input-validation';
import { getCalendarRange } from '@/lib/market-data/calendar-days';
import { addDays, todayET } from '@/lib/dates/calendar-format';
import type { EarningsCalendarItem } from '@/lib/twelvedata/twelvedata-client';
import type { SpotlightEvent } from '@/lib/home/spotlight-pick';

const MAX_SYMBOLS = 50;
const EARNINGS_WITHIN_DAYS = 7;
const FILING_WITHIN_DAYS = 14;

async function handler(request: NextRequest) {
  const symbols = [...new Set(
    (request.nextUrl.searchParams.get('symbols') ?? '')
      .split(',')
      .map((s) => validateTicker(s.trim()))
      .filter((c) => c.valid && c.normalized)
      .map((c) => c.normalized!.toUpperCase()),
  )].slice(0, MAX_SYMBOLS);
  if (symbols.length === 0) return NextResponse.json({ success: false, error: 'No symbols' }, { status: 400 });

  const db = createServerClient();
  const today = todayET();
  const since = addDays(today, -FILING_WITHIN_DAYS);
  const wanted = new Set(symbols);

  try {
    const [calendar, trades, filings] = await Promise.all([
      getCalendarRange<EarningsCalendarItem>('earnings', today, addDays(today, EARNINGS_WITHIN_DAYS), { allowFetch: false })
        .catch(() => null),
      db
        .from('congress_trades')
        .select('symbol, disclosure_date, congress_politicians!inner(is_active)')
        .in('symbol', symbols)
        .eq('congress_politicians.is_active', true)
        .gte('disclosure_date', since)
        .lte('disclosure_date', today),
      db
        .from('institutional_filings')
        .select('id, filed_date, institutional_investors!inner(is_active)')
        .eq('parse_status', 'ok')
        .eq('institutional_investors.is_active', true)
        .gte('filed_date', since),
    ]);
    if (trades.error) throw trades.error;
    if (filings.error) throw filings.error;

    const events: Record<string, SpotlightEvent> = {};
    const at = (s: string) => (events[s] ??= { earnings: null, filed: null });
    const noteFiling = (s: string, date: string, by: 'congress' | 'fund') => {
      const e = at(s);
      if (!e.filed || date > e.filed.date) e.filed = { date, by };
    };

    for (const r of [...(calendar?.byDate.values() ?? [])].flat()) {
      const s = r.symbol?.toUpperCase();
      if (s && wanted.has(s) && (!events[s]?.earnings || r.date < events[s].earnings!)) at(s).earnings = r.date;
    }
    for (const r of (trades.data ?? []) as { symbol: string; disclosure_date: string }[]) {
      noteFiling(r.symbol.toUpperCase(), r.disclosure_date, 'congress');
    }

    const filedOn = new Map(((filings.data ?? []) as { id: string; filed_date: string }[]).map((f) => [f.id, f.filed_date]));
    if (filedOn.size > 0) {
      // ponytail: one page; ~18 funds x 50 symbols stays under PostgREST's 1000-row cap.
      const { data, error } = await db
        .from('institutional_holdings')
        .select('filing_id, symbol')
        .in('filing_id', [...filedOn.keys()])
        .in('symbol', symbols)
        .is('put_call', null);
      if (error) throw error;
      for (const h of (data ?? []) as { filing_id: string; symbol: string }[]) {
        noteFiling(h.symbol.toUpperCase(), filedOn.get(h.filing_id)!, 'fund');
      }
    }

    const res = NextResponse.json({ success: true, events });
    res.headers.set('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    return res;
  } catch (err) {
    console.error('[spotlight-events] failed', err);
    return NextResponse.json({ success: false, error: 'Failed to load' }, { status: 500 });
  }
}

export const GET = withRateLimit(handler, { windowMs: 60 * 1000, maxRequests: 60 });
