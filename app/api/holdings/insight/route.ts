/**
 * /api/holdings/insight: "Today on your stocks" on Holdings
 * (docs/research/holdings-ai-insights-2026-12-08.md, phase 1: no AI).
 *
 * GET: today's card. The first GET of a New York day picks a fact
 * (lib/holdings/insights/picker.ts) and stores it in holding_insights, so the
 * card is the same on every reload that day and the fact is never shown again.
 * POST: "Another one" (Pro, up to PRO_DAILY_INSIGHTS a day).
 *
 * Free accounts get one full fact a week (gate.ts); the redemption is a $0
 * ai_usage row, the lib/billing/free-peek.ts way, so /admin/costs sees it. On
 * other days they get the kind of fact waiting, without its contents.
 *
 * The response carries numbers, never sentences: the card renders an i18n
 * template in the reader's language. Per-user, never in a shared cache.
 */

import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/security/api-security';
import { getTier, isPro } from '@/lib/billing/tier';
import { respondInsight } from '@/lib/holdings/insights/serve';

function handler(another: boolean) {
  return async (_request: NextRequest, _context: unknown, session: { userId: string }): Promise<NextResponse> => {
    try {
      return await respondInsight(session.userId, isPro(await getTier(session.userId)), another);
    } catch (err) {
      console.error('[holdings/insight] failed:', err instanceof Error ? err.message : err);
      return NextResponse.json({ success: false, error: 'insight_unavailable' }, { status: 500 });
    }
  };
}

export const GET = withAuth(handler(false), { rateLimit: { windowMs: 60 * 1000, maxRequests: 20 } });
export const POST = withAuth(handler(true), { rateLimit: { windowMs: 60 * 1000, maxRequests: 6 } });
