/**
 * Daily closes for the heatmap's 1W / 1M / YTD views and /2026.
 * GET /api/cron/record-daily-closes
 *
 * Vercel cron at 15:15 UTC (10:15 New York in winter, 11:15 in summer): inside
 * the regular session, where shared quotes are at most 15s old, so each one's
 * previous_close is yesterday's official close. Free when the heatmap or a
 * price stream already has the quotes in Redis, ~535 credits (reserved,
 * chunked) when nobody does, plus 1 credit per ticker it has to repair. See
 * lib/market-data/daily-closes.ts. Weekends and market holidays return at once.
 */

import { NextRequest, NextResponse } from 'next/server';
import { withCronReport } from '@/lib/cron/report';
import { logSecurityEvent } from '@/lib/security/security-events';
import { YEAR_TICKERS } from '@/lib/year/year-tickers';
import { recordPreviousCloses } from '@/lib/market-data/daily-closes';

export const maxDuration = 300;

async function handleGET(request: NextRequest): Promise<NextResponse> {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    logSecurityEvent('cron_secret_mismatch', { path: '/api/cron/record-daily-closes' });
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await recordPreviousCloses(YEAR_TICKERS);
    return NextResponse.json(result.date ? result : { skipped: true, reason: 'not a trading day' });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export const GET = withCronReport('record-daily-closes', handleGET);
