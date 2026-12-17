/**
 * GET /api/stock/[ticker]/peer-pe?peers=AMD,QCOM
 *
 * The price-to-earnings ratio of a stock's rivals, for the stock page's
 * "What you pay for $1 of profit" card. Stored rows only (screener_stats, the
 * daily prefetch universe), never a market-data call, so it is public and
 * CDN-cached. A rival outside that universe, or with no profit, comes back null.
 */

import { NextRequest, NextResponse } from 'next/server';
import { withRateLimit } from '@/lib/security/api-security';
import { createServerClient } from '@/lib/supabase/client';

const TICKER_RE = /^[A-Z0-9.]{1,10}$/;

async function handler(req: NextRequest): Promise<NextResponse> {
  const peers = (req.nextUrl.searchParams.get('peers') ?? '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => TICKER_RE.test(s))
    .slice(0, 8);
  if (peers.length === 0) return NextResponse.json({ pe: {} });

  const { data, error } = await createServerClient().from('screener_stats').select('ticker, pe_ratio').in('ticker', peers);
  if (error) return NextResponse.json({ error: 'failed' }, { status: 500 });

  const pe: Record<string, number | null> = Object.fromEntries(peers.map((p) => [p, null]));
  for (const r of data ?? []) pe[r.ticker] = r.pe_ratio != null && r.pe_ratio > 0 ? Number(r.pe_ratio) : null;
  return NextResponse.json({ pe }, { headers: { 'Cache-Control': 'public, s-maxage=43200, stale-while-revalidate=86400' } });
}

export const GET = withRateLimit(handler, { windowMs: 60_000, maxRequests: 30 });
