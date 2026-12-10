import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/security/api-security';
import { createServerClient as createServiceClient } from '@/lib/supabase/client';
import { isProfilePublic } from '@/lib/social/visibility';
import { liveStreak } from '@/lib/academy/streak';

export interface LeaderboardEntry {
  user_id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
  account_tier: number | null;
  rank: number;
  total_xp?: number;
  level?: number;
  current_streak?: number;
}

interface ProfileRow {
  id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
  account_tier: number | null;
  settings: Record<string, unknown> | null;
}

function isPublic(p: ProfileRow): boolean {
  return isProfilePublic(p.settings);
}

async function handler(
  _req: NextRequest,
  _ctx: unknown,
  _session: { userId: string }
): Promise<NextResponse> {
  // academy_user_stats is owner-only under RLS, so rank with the service client
  // and re-apply the public-profile filter in code.
  const service = createServiceClient();
  const { data: statRows, error } = await service
    .from('academy_user_stats')
    .select('user_id, total_xp, level, current_streak, last_activity_date')
    .gt('total_xp', 0)
    .order('total_xp', { ascending: false })
    .limit(100);

  if (error) {
    return (
      NextResponse.json({ success: false, error: 'Failed to fetch leaderboard' }, { status: 500 })
    );
  }

  const rows = (statRows ?? []) as { user_id: string; total_xp: number; level: number; current_streak: number; last_activity_date: string | null }[];
  if (rows.length === 0) {
    return NextResponse.json({ success: true, leaderboard: [] });
  }

  const statMap = new Map(rows.map((r) => [r.user_id, r]));
  const { data: profileRows } = await service
    .from('users')
    .select('id, username, full_name, avatar_url, account_tier, settings')
    .in('id', rows.map((r) => r.user_id));

  const entries: Omit<LeaderboardEntry, 'rank'>[] = (profileRows ?? [])
    .filter((p: ProfileRow) => isPublic(p))
    .map((p: ProfileRow) => {
      const s = statMap.get(p.id)!;
      return {
        user_id: p.id,
        username: p.username,
        full_name: p.full_name,
        avatar_url: p.avatar_url,
        account_tier: p.account_tier,
        total_xp: s.total_xp,
        level: s.level,
        current_streak: liveStreak(s.current_streak, s.last_activity_date),
      };
    })
    .sort((a, b) => (b.total_xp ?? 0) - (a.total_xp ?? 0))
    .slice(0, 20);

  const leaderboard: LeaderboardEntry[] = entries.map((e, i) => ({ ...e, rank: i + 1 }));
  return NextResponse.json({ success: true, leaderboard });
}

export const GET = withAuth(handler);
