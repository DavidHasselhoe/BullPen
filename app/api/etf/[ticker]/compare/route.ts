/**
 * GET /api/etf/[ticker]/compare?with=VOO,VTI
 *
 * Other funds beside this one: fee, number of companies, and how much of the
 * two is the same companies in the same amounts. From SEC filings, no
 * TwelveData credits. Worked out here because the overlap needs every
 * company in both funds (VTI has 3,600), not the top 120 the page gets.
 * For the ETF page's "Funds like QQQ" and "You also own VOO".
 */
import { NextRequest, NextResponse } from 'next/server';
import { compareFunds } from '@/lib/etf/fund-inside';
import { getDisplayNames } from '@/lib/market-data/display-names';
import { withRateLimit } from '@/lib/security/api-security';
import { KNOWN_ETF_TICKERS } from '@/lib/assets/asset-type';
import { getCurrentUserId } from '@/lib/auth/server-session';

/** A cold fund waits on SEC (~10s); several build at once. */
export const maxDuration = 60;
const MAX_OTHERS = 6;

async function handler(request: NextRequest, context: unknown): Promise<NextResponse> {
  const { ticker } = await (context as { params: Promise<{ ticker: string }> }).params;
  const others = [...new Set((request.nextUrl.searchParams.get('with') ?? '').split(',').map((t) => t.trim().toUpperCase()).filter((t) => /^[A-Z0-9.\-]{1,12}$/.test(t) && t !== ticker.toUpperCase()))].slice(0, MAX_OTHERS);
  // A guest compares only the fixed fund list (the "funds like" peers), so random
  // combinations can't fan out uncached SEC fetches. Signed in, any fund you hold.
  const allowed = (await getCurrentUserId().catch(() => null)) ? others : others.filter((t) => KNOWN_ETF_TICKERS.has(t));
  const pairs = allowed.length ? await compareFunds(ticker, allowed) : [];
  const names = pairs.length ? await getDisplayNames(pairs.map((p) => p.ticker)).catch(() => new Map<string, string>()) : new Map<string, string>();
  const funds = pairs.map((p) => ({ ...p, name: names.get(p.ticker) ?? p.ticker }));
  return NextResponse.json({ funds }, { headers: { 'Cache-Control': allowed.length === others.length ? 'public, s-maxage=3600, stale-while-revalidate=86400' : 'private, no-store' } });
}

export const GET = withRateLimit(handler, { windowMs: 60_000, maxRequests: 30 });
