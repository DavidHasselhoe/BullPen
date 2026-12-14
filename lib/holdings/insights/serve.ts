/**
 * The body of /api/holdings/insight, outside the route file so it can be run
 * for a test account without a browser session. See the route for the rules.
 */

import { NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/client';
import { logAiCall } from '@/lib/billing/log-ai-call';
import { etWallToUnix } from '@/lib/market-data/trading-day';
import { todayET } from '@/lib/dates/calendar-format';
import { allCandidates, readsLivePrice, TYPE_WEIGHT, type Candidate, type FactNumbers, type FactType } from './facts';
import { pickFact } from './picker';
import { canSeeAnother, freeOpensToday } from './gate';
import { etDate, loadInsightInput, recentShown, seenKeys, type ShownRow } from './load';
import type { InsightCard, InsightResponse } from './types';

const PEEK_FEATURE = 'holdings_insight_peek';

const factCard = (type: FactType, symbols: string[], numbers: FactNumbers, shownAt: string): InsightCard =>
  ({ kind: 'fact', type, symbols, numbers, ...(readsLivePrice(type, numbers) ? { asOf: shownAt } : {}) });

const toCard = (r: ShownRow): InsightCard => {
  const { symbols, ...numbers } = r.numbers as { symbols?: string[] } & Record<string, string | number | null>;
  return factCard(r.type, symbols ?? [], numbers, r.shown_at);
};

/** Free looks spent since Monday 00:00 New York. */
async function freeLooksThisWeek(userId: string, today: string): Promise<number> {
  const d = new Date(`${today}T12:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - back);
  const monday = etWallToUnix(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), 0, 0);
  const { count } = await createServerClient()
    .from('ai_usage')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('feature', PEEK_FEATURE)
    .gte('created_at', new Date(monday * 1000).toISOString());
  return count ?? 0;
}

async function store(userId: string, fact: Candidate): Promise<void> {
  // A second tab racing the first picks the same key; the unique index keeps one row.
  const { error } = await createServerClient()
    .from('holding_insights')
    .upsert({ user_id: userId, key: fact.key, type: fact.type, numbers: { symbols: fact.symbols, ...fact.numbers } } as never, { onConflict: 'user_id,key', ignoreDuplicates: true });
  if (error) throw new Error(error.message);
}

function split(rows: ShownRow[], today: string) {
  const todayRows = rows.filter((r) => etDate(r.shown_at) === today);
  const earlier = rows.filter((r) => etDate(r.shown_at) < today);
  const lastDay = earlier.length ? etDate(earlier[earlier.length - 1].shown_at) : null;
  // Rows are oldest first, so the first row of that day is the one that led it.
  const lastLeadType = lastDay ? earlier.find((r) => etDate(r.shown_at) === lastDay)!.type : null;
  return { todayRows, lastLeadType };
}

export async function respondInsight(userId: string, pro: boolean, another: boolean): Promise<NextResponse> {
  const today = todayET();
  const { todayRows, lastLeadType } = split(await recentShown(userId), today);
  const cards = todayRows.map(toCard);
  const body = (extra: Partial<InsightResponse> = {}) =>
    NextResponse.json({ success: true, pro, cards, shownToday: cards.length, ...extra } satisfies InsightResponse);

  // Today's card already exists: the same one on every reload.
  if (!another && todayRows.length) return body();
  if (another && !canSeeAnother(pro, todayRows.length)) {
    return NextResponse.json({ success: false, error: pro ? 'daily_limit' : 'pro_only' }, { status: 403 });
  }

  const input = await loadInsightInput(userId);
  if (input.positions.length === 0) return body({ cards: [{ kind: 'empty' }], shownToday: 0 });
  const candidates = allCandidates(input);
  const pick = pickFact(candidates, {
    seen: await seenKeys(userId, candidates.map((c) => c.key)),
    lastLeadType,
    todayTypes: new Set<FactType>(todayRows.map((r) => r.type)),
  });

  if (pick.kind === 'quiet') {
    // Never stored: a quiet day is not a fact, and must not count as one.
    return another ? body({ exhausted: true }) : body({ cards: [{ kind: 'quiet', next: pick.next }], shownToday: 0 });
  }

  if (!pro) {
    const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
    if (!freeOpensToday(await freeLooksThisWeek(userId, today), TYPE_WEIGHT[pick.fact.type], weekday)) {
      return body({ cards: [{ kind: 'locked', type: pick.fact.type, symbolCount: pick.fact.symbols.length }], shownToday: 0 });
    }
  }

  // Stored before the free look is logged, so a failed store never spends the week's look.
  await store(userId, pick.fact);
  if (!pro) {
    // ponytail: two first-visit tabs can each log a look; the second only marks the same week twice.
    const id = await logAiCall({ userId, feature: PEEK_FEATURE, model: 'none' });
    if (!id) console.error('[holdings/insight] could not record the free look for', userId);
  }
  const shown = [...cards, factCard(pick.fact.type, pick.fact.symbols, pick.fact.numbers, new Date().toISOString())];
  return body({ cards: shown, shownToday: shown.length });
}
