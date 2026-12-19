'use client';

// The Academy leaderboard in Paper and Night: who leads, where you stand, and
// the top 20 public profiles as one ruled table. Served at /academy/leaderboard
// while the preview is on (middleware.ts).

import Image from 'next/image';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { LeaderboardEntry } from '@/app/api/social/leaderboard/route';
import { ThemeButton } from '@/components/holdings-next/HeaderControls';
import { Skeleton } from '@/components/ui/skeleton';
import { useAcademyStats } from '@/hooks/use-academy-stats';
import { useAuth } from '@/hooks/use-auth';
import { tierLabel } from '@/lib/billing/tier';
import { intlLocale } from '@/lib/i18n/intl-locale';
import { cn } from '@/lib/utils';

export function LeaderboardNext() {
  const { t, i18n } = useTranslation('academy');
  const { user } = useAuth();
  const { data: stats } = useAcademyStats(!!user);
  const { data, isLoading, isError } = useQuery({
    queryKey: ['leaderboard', 'xp'],
    queryFn: async (): Promise<LeaderboardEntry[]> => {
      const res = await fetch('/api/social/leaderboard');
      if (!res.ok) throw new Error('leaderboard failed');
      return (await res.json()).leaderboard ?? [];
    },
    staleTime: 2 * 60_000,
    refetchOnWindowFocus: 'always',
  });
  const n = (v: number) => v.toLocaleString(intlLocale(i18n.language));
  const list = data ?? [];
  const nameOf = (e: LeaderboardEntry) => e.full_name || e.username || t('leaderboardAnonymous');
  const leader = list[0];
  const me = list.find((e) => e.user_id === user?.id);

  return (
    <div className="container isolate mx-auto max-w-4xl px-4 pb-8 pt-5 sm:px-6 sm:pb-24 sm:pt-8 lg:px-8">
      <div className="flex items-center justify-between gap-3">
        <Link href="/academy" className="hn-hit text-[15px] font-semibold hover:underline">{t('homePageTitle')}</Link>
        <ThemeButton />
      </div>

      <section className="pb-7 pt-4 sm:pb-9 sm:pt-10">
        {isLoading ? (
          <div role="status" aria-label={t('academyNextBoardLoading')}>
            <Skeleton className="h-14 w-full max-w-[640px]" />
            <Skeleton className="mt-4 h-5 w-80 max-w-full" />
          </div>
        ) : (
          <>
            <h1 className="hn-headline max-w-[860px] text-balance">
              {isError
                ? t('academyNextBoardFailed')
                : leader
                  ? t('academyNextBoardLeads', { name: nameOf(leader), xp: n(leader.total_xp ?? 0) })
                  : t('leaderboardEmpty')}
            </h1>
            {!isError && (
              <p className="mt-4 max-w-[70ch] text-pretty text-sm leading-[1.55] text-(--body) sm:text-base">
                {me
                  ? t('academyNextBoardYou', { rank: me.rank, xp: n(me.total_xp ?? 0) })
                  : stats
                    ? t('academyNextBoardYouOff', { xp: n(stats.totalXp) })
                    : null}{' '}
                {t('leaderboardSubtitle')}
              </p>
            )}
          </>
        )}
      </section>

      {isLoading ? (
        <div className="border-t border-border">
          {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="my-3 h-10 w-full" />)}
        </div>
      ) : list.length > 0 && (
        <table className="w-full border-t border-border text-sm">
          <caption className="sr-only">{t('leaderboardTitle')}</caption>
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th scope="col" className="w-10 py-2.5 font-medium">#</th>
              <th scope="col" className="py-2.5 font-medium">{t('academyNextBoardLearner')}</th>
              <th scope="col" className="py-2.5 font-medium max-sm:hidden">{t('academyNextLedgerStreak')}</th>
              <th scope="col" className="py-2.5 font-medium max-sm:hidden">{t('academyNextLedgerLevel')}</th>
              <th scope="col" className="py-2.5 text-right font-medium">XP</th>
            </tr>
          </thead>
          <tbody>
            {list.map((e) => {
              const name = nameOf(e);
              const mine = e.user_id === user?.id;
              const pro = tierLabel(e.account_tier) === 'Pro';
              const href = e.username ? `/users/${encodeURIComponent(e.username)}` : null;
              const who = (
                <span className="flex min-w-0 items-center gap-3">
                  {e.avatar_url ? (
                    <Image src={e.avatar_url} alt="" width={32} height={32} className="h-8 w-8 shrink-0 rounded-full object-cover" />
                  ) : (
                    <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">
                      {name.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <span className="min-w-0">
                    {/* clamp-ok: a person's name in a table row */}
                    <span className={cn('block truncate text-[15px] group-hover:underline', mine && 'font-semibold')}>
                      {name}
                      {mine && <span className="ml-2 text-xs font-normal text-muted-foreground">{t('academyNextBoardYouTag')}</span>}
                    </span>
                    {(e.username || pro) && (
                      <span className="block text-xs text-muted-foreground">
                        {e.username && `@${e.username}`}
                        {e.username && pro && ' · '}
                        {pro && t('leaderboardTierPro')}
                      </span>
                    )}
                  </span>
                </span>
              );
              return (
                <tr key={e.user_id} className={cn('border-b border-border', mine && 'bg-muted/60')}>
                  <td className="py-3 font-mono text-xs tabular-nums text-muted-foreground">{e.rank}</td>
                  <td className="py-3 pr-3">{href ? <Link href={href} className="group block">{who}</Link> : who}</td>
                  <td className="py-3 tabular-nums text-muted-foreground max-sm:hidden">
                    {t('academyNextLedgerDays', { count: e.current_streak ?? 0 })}
                  </td>
                  <td className="py-3 tabular-nums text-muted-foreground max-sm:hidden">{e.level ?? 1}</td>
                  <td className="py-3 text-right font-medium tabular-nums">{n(e.total_xp ?? 0)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      <p className="mt-6 max-w-[70ch] text-xs text-muted-foreground">{t('leaderboardFooter')}</p>
    </div>
  );
}
