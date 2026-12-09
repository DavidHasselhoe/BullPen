/**
 * GET /api/holdings/dividends
 *
 * The dividend hub on My holdings. Free: each dividend-paying holding's next
 * payment (ex-date, pay date when known, per share, and the user's amount).
 * Pro (`dividend_hub`): the next 12 calendar months of announced and projected
 * payments across holdings, by month. Projections repeat each holding's last
 * year of real payments; see lib/dividends/dividend-income.ts.
 *
 * The data and the gate live in lib/dividends/holdings-dividends.ts, which
 * Bull's getDividendIncome reads too. Per-symbol schedules are shared and
 * cached (lib/dividends/dividend-schedule.ts); the response is per user.
 */

import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/security/api-security';
import { loadHoldingsDividends } from '@/lib/dividends/holdings-dividends';

async function get(_request: NextRequest, _context: unknown, session: { userId: string }): Promise<NextResponse> {
  const result = await loadHoldingsDividends(session.userId);
  if (!result) {
    return NextResponse.json({ success: false, error: 'holdings_unavailable' }, { status: 500 });
  }
  return NextResponse.json({ success: true, ...result }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export const GET = withAuth(get, { rateLimit: { windowMs: 60_000, maxRequests: 30 } });
