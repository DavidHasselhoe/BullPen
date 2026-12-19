/**
 * GET /api/academy/stats
 * Returns the current user's academy stats, creating the row on first access.
 */

import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/security/api-security';
import { createServerClient } from '@/lib/supabase/client';
import { levelForXp } from '@/types/academy';
import { liveStreak, todayInET } from '@/lib/academy/streak';
import { weekRangeOf } from '@/lib/dates/calendar-format';
import type { AcademyStats } from '@/types/academy';

interface StatsRow {
  total_xp: number;
  current_streak: number;
  longest_streak: number;
  last_activity_date: string | null;
  level: number;
}

const EMPTY_STATS: AcademyStats = {
  totalXp: 0,
  currentStreak: 0,
  longestStreak: 0,
  lastActivityDate: null,
  level: 1,
};

async function handler(
  _req: NextRequest,
  _ctx: unknown,
  session: { userId: string }
): Promise<NextResponse> {
  const supabase = createServerClient();

  const { data } = await supabase
    .from('academy_user_stats')
    .select('total_xp, current_streak, longest_streak, last_activity_date, level')
    .eq('user_id', session.userId)
    .maybeSingle<StatsRow>();

  // Lessons finished since Monday, on the same New York days as the streak.
  // Eight days back is enough to hold any week; the ET date of each row decides.
  const monday = weekRangeOf(todayInET()).from;
  const { data: recent } = await supabase
    .from('academy_user_lesson_progress')
    .select('completed_at')
    .eq('user_id', session.userId)
    .gte('completed_at', new Date(Date.now() - 8 * 86_400_000).toISOString());
  const lessonsThisWeek = (recent ?? []).filter(
    (r: { completed_at: string | null }) =>
      r.completed_at != null && new Date(r.completed_at).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) >= monday,
  ).length;

  const stats: AcademyStats = data
    ? {
        lessonsThisWeek,
        totalXp: data.total_xp,
        currentStreak: liveStreak(data.current_streak, data.last_activity_date),
        longestStreak: data.longest_streak,
        lastActivityDate: data.last_activity_date,
        level: data.level || levelForXp(data.total_xp),
      }
    : EMPTY_STATS;

  return NextResponse.json({ success: true, stats });
}

export const GET = withAuth(handler);
