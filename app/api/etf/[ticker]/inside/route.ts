/**
 * GET /api/etf/[ticker]/inside
 *
 * What a fund holds, its yearly fee and its size, from SEC filings
 * (lib/etf/fund-inside.ts): no TwelveData credits. The ETF page gets this in
 * its first render; this is for a client refetch. `inside` is null for a fund
 * SEC has no holdings for (SPY, GLD).
 */
import { NextRequest, NextResponse } from 'next/server';
import { getFundInside } from '@/lib/etf/fund-inside';
import { withRateLimit } from '@/lib/security/api-security';

async function handler(_request: NextRequest, context: unknown): Promise<NextResponse> {
  const { ticker } = await (context as { params: Promise<{ ticker: string }> }).params;
  const inside = await getFundInside(ticker);
  return NextResponse.json({ inside }, { headers: { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' } });
}

export const GET = withRateLimit(handler, { windowMs: 60_000, maxRequests: 30 });
