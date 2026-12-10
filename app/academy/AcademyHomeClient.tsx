'use client';

import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import Link from 'next/link';
import { LeaderboardIcon } from '@/components/icons/leaderboard';
import { AcademyIcon } from '@/components/icons/academy';
import { ChevronRightIcon } from '@/components/icons/chevron';
import { AcademyPath } from '@/components/academy/path/AcademyPath';
import { DailyChallengeCard } from '@/components/academy/DailyChallengeCard';
import { UpgradeCTA } from '@/components/billing/UpgradeCTA';
import { useAuth } from '@/hooks/use-auth';
import { useAcademyCourses } from '@/hooks/use-user-progress';
import { useAcademyStats } from '@/hooks/use-academy-stats';
import { useEntitlements } from '@/hooks/use-entitlements';
import { Skeleton } from '@/components/ui/skeleton';

export function AcademyHomeClient() {
  const { t } = useTranslation('academy');
  const { isAuthenticated } = useAuth();
  const { data: courses, isLoading } = useAcademyCourses();
  const { data: stats, isLoading: isStatsLoading } = useAcademyStats(isAuthenticated);
  const { isPro } = useEntitlements();
  // Gate on isStatsLoading, not just totalXp — while stats is still in flight,
  // stats is undefined and totalXp falls back to 0, which would misfire the
  // "new to Academy" banner for returning users on every load.
  const isFirstVisit = isAuthenticated && !isStatsLoading && (stats?.totalXp ?? 0) === 0;

  // Finished Foundations: the first moment a free learner has shown they will
  // stick with it, so it's where Pro gets offered. This used to wait for every
  // free course (13 of them), which in practice nobody ever reached.
  const firstUnit = courses?.[0]?.unitLabel ?? null;
  const foundations = courses?.filter((c) => c.unitLabel === firstUnit && !c.requiresPro) ?? [];
  const hasProCourses = courses?.some((c) => c.requiresPro) ?? false;
  const finishedFoundations =
    !isPro && hasProCourses && foundations.length > 0 && foundations.every((c) => c.isCompleted);

  return (
    <div className="space-y-6 pt-2">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
            <AcademyIcon className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{t('homePageTitle')}</h1>
            {/* A returning learner on a phone needs the path, not the pitch: the
                daily challenge already fills the first screen. */}
            <p className={isAuthenticated ? 'mt-0.5 hidden text-sm text-muted-foreground sm:block' : 'mt-0.5 text-sm text-muted-foreground'}>
              {t('homePageSubtitle')}
            </p>
          </div>
        </div>
        {isAuthenticated ? (
          <Link
            href="/academy/leaderboard"
            className="flex items-center gap-1.5 shrink-0 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <LeaderboardIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t('homePageLeaderboard')}</span>
            <ChevronRightIcon className="h-3.5 w-3.5 opacity-50" />
          </Link>
        ) : (
          <Link
            href="/register?redirect=/academy"
            className="flex items-center gap-1.5 shrink-0 rounded-lg bg-primary px-3 py-2 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
          >
            {t('homePageStartFree')}
          </Link>
        )}
      </div>

      {!isAuthenticated && (
        <p className="text-sm text-muted-foreground -mt-2">
          {t('homePageSignedOutNote')}
        </p>
      )}

      {isFirstVisit && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="flex items-center gap-4 rounded-2xl border border-border bg-card px-5 py-4"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/illustrations/bull-welcome.webp"
            alt=""
            aria-hidden
            className="h-16 w-16 shrink-0 opacity-95 dark:invert"
          />
          <div>
            <p className="text-sm font-semibold text-foreground">{t('homePageWelcomeTitle')}</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t('homePageWelcomeDescription')}
            </p>
          </div>
        </motion.div>
      )}

      {/* Daily challenge — requires a signed-in user */}
      {isAuthenticated && <DailyChallengeCard />}

      {/* Finished Foundations → nudge toward Pro courses */}
      {finishedFoundations && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="flex flex-col items-start gap-4 rounded-2xl border border-amber-500/25 bg-amber-500/[0.05] px-5 py-4 sm:flex-row sm:items-center"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/illustrations/bull-celebrate.webp"
            alt=""
            aria-hidden
            className="h-16 w-16 shrink-0 opacity-95 dark:invert"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-foreground">{t('homePageFoundationsDoneTitle')}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {t('homePageFoundationsDoneDescription')}
            </p>
          </div>
          <UpgradeCTA label={t('homePageUnlockProCourses')} className="shrink-0" />
        </motion.div>
      )}

      {/* Course path */}
      {isLoading ? (
        <div className="flex flex-col items-center gap-4 py-4" role="status" aria-label={t('homePageLoadingCourses')}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-14 w-14 rounded-full" />
          ))}
        </div>
      ) : courses && courses.length > 0 ? (
        <AcademyPath courses={courses} />
      ) : (
        <div className="py-20 text-center text-sm text-muted-foreground">
          {t('homePageNoCourses')}
        </div>
      )}
    </div>
  );
}
