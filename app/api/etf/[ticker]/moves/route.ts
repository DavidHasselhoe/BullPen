/**
 * GET /api/etf/[ticker]/moves
 *
 * Today's move of the fund's biggest holdings, for the ETF page's "What's
 * inside" map and Bull's "NVIDIA added about 1 point". Through seedPrices, the
 * heatmap's price cache: the S&P 500 names are almost always already there, so
 * a reader costs nothing; only a miss buys a quote (reserved, chunked).
 * Signed-out readers get the cache only. The answer is kept 60 seconds per fund.
 */
import { NextRequest, NextResponse } from 'next/server';
import { rget, rset } from '@/lib/cache/redis-cache';
import { getFundInside } from '@/lib/etf/fund-inside';
import { seedPrices } from '@/lib/market-data/seed-prices';
import { withRateLimit } from '@/lib/security/api-security';
import { runCacheOnly } from '@/lib/twelvedata/twelvedata-client';
import { getCurrentUserId } from '@/lib/auth/server-session';

/** The map tints this many: past it a tile is too small to read a colour from. */
const MOVES_KEPT = 60;

async function handler(request: NextRequest, context: unknown): Promise<NextResponse> {
  const { ticker: raw } = await (context as { params: Promise<{ ticker: string }> }).params;
  const ticker = raw.toUpperCase();
  // A checked session, not a cookie's name: anyone can send an `sb-` cookie.
  const signedIn = !!(await getCurrentUserId().catch(() => null));
  const key = `etf-moves:${ticker}`;
  const kept = await rget<Record<string, number>>(key);
  if (kept) return NextResponse.json({ moves: kept });

  const inside = await getFundInside(ticker);
  const tickers = (inside?.holdings ?? []).filter((h) => h.kind === 'stock' && h.tickers[0]).slice(0, MOVES_KEPT).map((h) => h.tickers[0]);
  const moves: Record<string, number> = {};
  const seed = () => seedPrices(tickers, (sym, q) => { if (q.changePercent != null && Number.isFinite(q.changePercent)) moves[sym] = q.changePercent; });
  await (signedIn ? seed() : runCacheOnly(seed)).catch(() => {});
  // Keep a full answer only: a guest's partial one would hide what a signed-in reader could buy.
  if (signedIn && Object.keys(moves).length > 0) await rset(key, moves, 60);
  return NextResponse.json({ moves });
}

export const GET = withRateLimit(handler, { windowMs: 60_000, maxRequests: 30 });
