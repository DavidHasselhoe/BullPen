import { NextRequest, NextResponse } from 'next/server';
import { guestCacheOnly } from '@/lib/security/api-security';
import { getSymbolEarnings } from '@/lib/market-data/symbol-earnings';

async function get(
  _request: NextRequest,
  context: { params: Promise<{ ticker: string }> }
) {
  const params = await context.params;
  const ticker = params.ticker?.toUpperCase();

  if (!ticker) {
    return NextResponse.json(
      { success: false, error: 'Ticker parameter required' },
      { status: 400 }
    );
  }

  return NextResponse.json({ success: true, earnings: await getSymbolEarnings(ticker) });
}

// Signed out: cache only, no TwelveData credits (see guestCacheOnly).
export const GET = (request: NextRequest, context: { params: Promise<{ ticker: string }> }) => guestCacheOnly(request, () => get(request, context));
