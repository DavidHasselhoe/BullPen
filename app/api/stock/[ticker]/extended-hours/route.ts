import { NextRequest, NextResponse } from 'next/server';
import { getExtendedHoursQuote, isCacheOnly, spendAsGuest, TwelveDataRateLimitError, type ExtendedHoursQuote } from '@/lib/twelvedata/twelvedata-client';
import { getMarketSession, rget, rset } from '@/lib/cache/redis-cache';
import { withRateLimit } from '@/lib/security/api-security';
import { slugToSymbol, inferAssetType, has24hTrading } from '@/lib/assets/asset-type';

async function handler(
  _request: NextRequest,
  { params }: { params: Promise<{ ticker: string }> }
) {
  const { ticker } = await params;
  const symbol = slugToSymbol(ticker).toUpperCase();

  // Crypto trades 24/7 — no "extended hours" concept
  if (has24hTrading(inferAssetType(symbol))) {
    return (
      NextResponse.json(
        { success: true, data: null, reason: 'not_applicable' },
        { headers: { 'Cache-Control': 'public, s-maxage=3600' } }
      )
    );
  }

  // During the regular session TwelveData reports is_market_open and this is
  // always null, so the call is skipped. ponytail: a half-day close (1pm) shows
  // no after-hours price until 4pm; key this on the exchange calendar if it matters.
  if (getMarketSession() === 'regular') {
    return NextResponse.json({ success: true, data: null, reason: 'regular_session' }, { headers: { 'Cache-Control': 'public, s-maxage=60' } });
  }

  // Shared copy: a signed-out visitor reads it under a minute old, buys one
  // call a minute per ticker (spendAsGuest), and otherwise gets the last copy.
  const key = `ext-hours:${symbol}`;
  const last = await rget<{ data: ExtendedHoursQuote | null; at: number }>(key);
  const guest = isCacheOnly();
  try {
    const data = guest && last && Date.now() - last.at < 60_000
      ? last.data
      : await spendAsGuest(`ext:${symbol}`, () => getExtendedHoursQuote(symbol));
    if (!guest || !last || last.data !== data) void rset(key, { data, at: Date.now() }, 15 * 60);
    if (!data) {
      return (
        NextResponse.json(
          { success: true, data: null, reason: 'no_extended_data' },
          { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=30' } }
        )
      );
    }
    return (
      NextResponse.json(
        { success: true, data },
        { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=30' } }
      )
    );
  } catch (err) {
    if (err instanceof TwelveDataRateLimitError) {
      if (last) return NextResponse.json({ success: true, data: last.data }, { headers: { 'Cache-Control': 'private, no-cache' } });
      return (
        NextResponse.json({ success: false, error: 'rate_limited' }, { status: 429 })
      );
    }
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return (
      NextResponse.json({ success: false, error: msg }, { status: 500 })
    );
  }
}

export const GET = withRateLimit(handler, { windowMs: 60_000, maxRequests: 60 });
