/**
 * GET /api/asset/majors?kind=crypto|forex
 *
 * Today's move for the big coins or the major currency pairs: the asset
 * page's "Today, next to it" tiles. One batch quote (7 or 6 credits), shared
 * by every visitor and cached a minute, like the commodity route's quotes.
 */

import { NextRequest, NextResponse } from 'next/server';
import { withRateLimit } from '@/lib/security/api-security';
import { getStockQuotes, TwelveDataRateLimitError } from '@/lib/twelvedata/twelvedata-client';
import { CRYPTO_MAJORS, FOREX_MAJORS } from '@/lib/assets/asset-type';
import { rget, rset } from '@/lib/cache/redis-cache';

export interface MajorQuote { ticker: string; price: number; changePct: number }

const LISTS = { crypto: CRYPTO_MAJORS.map((c) => c.ticker), forex: FOREX_MAJORS };

async function handler(req: NextRequest) {
  const kind = req.nextUrl.searchParams.get('kind');
  if (kind !== 'crypto' && kind !== 'forex') {
    return NextResponse.json({ success: false, error: 'bad_kind' }, { status: 400 });
  }
  const key = `asset-majors:${kind}`;
  const cached = await rget<MajorQuote[]>(key);
  if (cached) return NextResponse.json({ success: true, quotes: cached });
  try {
    const quotes = await getStockQuotes(LISTS[kind]);
    const out = LISTS[kind].flatMap((ticker) => {
      const q = quotes.get(ticker);
      return q && q.c > 0 ? [{ ticker, price: q.c, changePct: q.dp }] : [];
    });
    if (out.length > 0) void rset(key, out, 60);
    return NextResponse.json({ success: true, quotes: out }, { headers: { 'Cache-Control': 'private, max-age=60' } });
  } catch (err) {
    if (err instanceof TwelveDataRateLimitError) return NextResponse.json({ success: false, error: 'plan_restricted' }, { status: 200 });
    console.error(`[asset-majors] ${kind} failed:`, err);
    return NextResponse.json({ success: false, error: 'Failed to load' }, { status: 500 });
  }
}

export const GET = withRateLimit(handler, { windowMs: 60_000, maxRequests: 60 });
