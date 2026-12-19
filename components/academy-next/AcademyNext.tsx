'use client';

// The new Academy in Paper and Night (direction A plus B's progress band, from
// the Academy board, 2026-12-19): the opening (headline, Bull's note, the band,
// the numbers line) over the old page's sections, which later phases remake.
// Served at /academy while the preview is on (middleware.ts).

import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { AcademyPath } from '@/components/academy/path/AcademyPath';
import { UpgradeCTA } from '@/components/billing/UpgradeCTA';
import { ThemeButton } from '@/components/holdings-next/HeaderControls';
import { useCalm } from '@/components/holdings-next/first-visit';
import { Skeleton } from '@/components/ui/skeleton';
import { useAcademyStats } from '@/hooks/use-academy-stats';
import { useAuth } from '@/hooks/use-auth';
import { useEntitlements } from '@/hooks/use-entitlements';
import { useAcademyCourses, useUserProgress } from '@/hooks/use-user-progress';
import { findCurrentCourse, groupIntoChapters } from '@/lib/academy/path-chapters';
import type { CourseWithProgress } from '@/types/academy';
import { DailyQuestion } from './DailyQuestion';
import { nextStepOf, secondaryButton, UpNextStage } from './UpNext';
import { AcademyBullNote, AcademyHeadline, AcademyLedger, GuestLedger, ProgressBand, toParts, type Opening } from './Opening';

function openingFor(courses: CourseWithProgress[], member: boolean): Opening {
  if (!member) return { kind: 'guest' };
  const current = findCurrentCourse(courses);
  if (!current) return courses.every((c) => c.isCompleted) ? { kind: 'allDone' } : { kind: 'freeDone' };
  if (current.completedLessons > 0) return { kind: 'in', course: current };
  const started = courses.some((c) => c.completedLessons > 0 || c.isCompleted);
  return { kind: started ? 'next' : 'start', course: current };
}

export function AcademyNext() {
  const { t } = useTranslation('academy');
  const { user, isAuthenticated } = useAuth();
  const { isPro } = useEntitlements();
  const { data: courses, isLoading } = useAcademyCourses();
  const { data: stats, isLoading: statsLoading } = useAcademyStats(isAuthenticated);

  const list = courses ?? [];
  // The server prefetch already carries a signed-in reader's progress, so the
  // first HTML can say where they are before auth resolves on the client.
  const member = isAuthenticated || list.some((c) => c.completedLessons > 0 || c.isCompleted);
  const opening = openingFor(list, member);
  const course = 'course' in opening ? opening.course : null;
  const { data: progress } = useUserProgress(course?.slug ?? null);
  const step = progress && member ? nextStepOf(progress) : null;
  const parts = toParts(groupIntoChapters(list), isPro);
  const calm = useCalm(list.length > 0, 'academy');

  // Finished Foundations: where a free learner is first offered Pro (unchanged from the old page).
  const firstUnit = list[0]?.unitLabel ?? null;
  const foundations = list.filter((c) => c.unitLabel === firstUnit && !c.requiresPro);
  const finishedFoundations = !isPro && list.some((c) => c.requiresPro) && foundations.length > 0 && foundations.every((c) => c.isCompleted);

  return (
    <div className="container isolate mx-auto max-w-6xl px-4 pb-8 pt-5 sm:px-6 sm:pb-24 sm:pt-8 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-3 sm:gap-x-3">
        <h1 className="whitespace-nowrap text-[15px] font-semibold">{t('homePageTitle')}</h1>
        <div className="flex items-center gap-1.5 sm:gap-2">
          {isAuthenticated ? (
            <Link href="/academy/leaderboard" className="hn-hit flex h-9 items-center rounded-lg border border-border bg-card px-3 text-sm font-medium transition-colors hover:border-muted-foreground">
              {t('homePageLeaderboard')}
            </Link>
          ) : (
            <Link href="/register?redirect=/academy" className="hn-hit flex h-9 items-center rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90">
              {t('homePageStartFree')}
            </Link>
          )}
          {user && <ThemeButton />}
        </div>
      </div>

      {isLoading ? (
        <div className="pb-9 pt-10" role="status" aria-label={t('homePageLoadingCourses')}>
          <Skeleton className="h-14 w-full max-w-[700px]" />
          <Skeleton className="mt-4 h-5 w-80 max-w-full" />
        </div>
      ) : list.length === 0 ? (
        <p className="hn-headline max-w-[880px] pb-10 pt-10 text-balance">{t('homePageNoCourses')}</p>
      ) : (
        <>
          <AcademyHeadline opening={opening} courses={list} parts={parts} next={step} calm={calm} />
          {course && <AcademyBullNote course={course} calm={calm} />}
          <ProgressBand parts={parts} started={member} />
          {isAuthenticated ? <AcademyLedger stats={stats} isLoading={statsLoading} /> : <GuestLedger courses={list} parts={parts} />}
        </>
      )}

      {(progress && step && step.kind !== 'done') || isAuthenticated ? (
        <div className="mt-10 grid gap-4 sm:mt-12">
          {progress && step && step.kind !== 'done' && (
            <UpNextStage data={progress} step={step} showList>
              <Link href={`/academy/${progress.course.slug}`} className={secondaryButton}>{t('academyNextSeeCourse')}</Link>
            </UpNextStage>
          )}
          {isAuthenticated && <DailyQuestion />}
        </div>
      ) : null}

      {/* The old page's sections, until phase 3 remakes them. */}
      <div className="mx-auto mt-12 max-w-2xl space-y-6">
        {finishedFoundations && (
          <div className="flex flex-col items-start gap-4 rounded-2xl border border-border bg-card px-5 py-4 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-foreground">{t('homePageFoundationsDoneTitle')}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{t('homePageFoundationsDoneDescription')}</p>
            </div>
            <UpgradeCTA label={t('homePageUnlockProCourses')} className="shrink-0" />
          </div>
        )}
        {list.length > 0 && <AcademyPath courses={list} />}
      </div>
    </div>
  );
}
