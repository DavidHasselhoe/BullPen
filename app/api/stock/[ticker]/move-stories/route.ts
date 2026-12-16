/**
 * GET /api/stock/[ticker]/move-stories?lang=en
 *
 * The kept Why Today answers for one stock over the past ~13 months, one per
 * ET session: the stock page chart's big-move markers show the one for the
 * day tapped. Answers someone already paid for (lib/ai/why-today.ts,
 * keepWhyStory), so this never generates. Signed in only, as Why Today's
 * cached route: a guest sees the date, the move and the close.
 *
 * The reader's language first, English when that day has none.
 */
import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/security/api-security';
import { createServerClient } from '@/lib/supabase/client';
import { whyTodayLanguage } from '@/lib/ai/why-today';

const TICKER_RE = /^[A-Z0-9.\-]{1,12}$/;

async function handler(request: NextRequest, context: unknown): Promise<NextResponse> {
  const { ticker: raw } = await (context as { params: Promise<{ ticker: string }> }).params;
  const ticker = raw.toUpperCase();
  if (!TICKER_RE.test(ticker)) return NextResponse.json({ stories: {} });
  const language = whyTodayLanguage(request.nextUrl.searchParams.get('lang'));
  const since = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10);

  const { data, error } = await createServerClient()
    .from('stock_move_stories')
    .select('session_date, language, change_pct, text')
    .eq('ticker', ticker)
    .in('language', [...new Set([language, 'en'])])
    .gte('session_date', since);
  if (error) return NextResponse.json({ error: 'stories_failed' }, { status: 500 });

  const stories: Record<string, { text: string; changePct: number }> = {};
  for (const row of data ?? []) {
    if (stories[row.session_date] && row.language !== language) continue;
    stories[row.session_date] = { text: row.text, changePct: Number(row.change_pct) };
  }
  return NextResponse.json({ stories });
}

export const GET = withAuth(handler, { rateLimit: { windowMs: 60_000, maxRequests: 30 } });
