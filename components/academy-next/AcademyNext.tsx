'use client';

// The new Academy in Paper and Night (direction A plus B's progress band, from
// the Academy board, 2026-12-19): the opening (headline, Bull's note, the band,
// the numbers line), what to do next (Up next, today's question, the Pro
// nudge) and every course, part by part.
// Served at /academy while the preview is on (middleware.ts).

import Link from 'next/link';
import { useTranslation } from 'react-i18next';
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
import { CourseList } from './CourseList';
import { DailyQuestion } from './DailyQuestion';
import { primaryButton, secondaryButton } from './shared';
import { nextStepOf, UpNextStage } from './UpNext';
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
  const { data: courses, isLoading, isError } = useAcademyCourses();
  const { data: stats, isLoading: statsLoading } = useAcademyStats(isAuthenticated);

  const list = courses ?? [];
  // The server prefetch already carries a signed-in reader's progress, so the
  // first HTML can say where they are before auth resolves on the client.
  const member = isAuthenticated || list.some((c) => c.completedLessons > 0 || c.isCompleted);
  const opening = openingFor(list, member);
  const course = 'course' in opening ? opening.course : null;
  const { data: progress, isError: progressFailed } = useUserProgress(course?.slug ?? null);
  const step = progress && member ? nextStepOf(progress) : null;
  const chapters = groupIntoChapters(list);
  const parts = toParts(chapters, isPro);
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
          {isAuthenticated && (
            <Link href="/academy/leaderboard" className="hn-hit flex h-9 items-center rounded-lg border border-border bg-card px-3 text-sm font-medium transition-colors hover:border-muted-foreground">
              {t('homePageLeaderboard')}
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
        <p role={isError ? 'alert' : undefined} className="hn-headline max-w-[880px] pb-10 pt-10 text-balance">
          {isError ? t('academyNextCoursesFailed') : t('homePageNoCourses')}
        </p>
      ) : (
        <>
          <AcademyHeadline opening={opening} courses={list} parts={parts} next={step} calm={calm} />
          {!member && (
            <div className="-mt-3 flex flex-wrap gap-2.5 pb-8 sm:-mt-5 sm:pb-10">
              <Link href="/register?redirect=/academy" className={primaryButton}>{t('homePageStartFree')}</Link>
              <Link href={`/academy/${list[0].slug}`} className={secondaryButton}>{t('academyNextGuestTry', { course: list[0].title })}</Link>
            </div>
          )}
          {course && <AcademyBullNote course={course} calm={calm} />}
          <ProgressBand parts={parts} started={member} />
          {isAuthenticated ? <AcademyLedger stats={stats} isLoading={statsLoading} /> : <GuestLedger courses={list} parts={parts} />}
        </>
      )}

      {(course && member) || isAuthenticated ? (
        <div className="mt-10 grid gap-4 sm:mt-12">
          {finishedFoundations && (
            <section aria-labelledby="an-pro" className="flex flex-col items-start gap-5 rounded-[20px] border border-border bg-card p-5 sm:flex-row sm:items-center sm:p-7">
              <div className="min-w-0 flex-1">
                <h2 id="an-pro" className="font-(family-name:--font-display) text-2xl tracking-[-0.01em]">{t('homePageFoundationsDoneTitle')}</h2>
                <p className="mt-2 max-w-[60ch] text-pretty text-[15px] leading-[1.55] text-(--body)">{t('homePageFoundationsDoneDescription')}</p>
              </div>
              <UpgradeCTA label={t('homePageUnlockProCourses')} className="h-11 shrink-0" />
            </section>
          )}
          {/* Holds the card's place while its lessons load, so today's question doesn't jump. */}
          {course && member && !progress && !progressFailed && <Skeleton className="h-[236px] w-full rounded-[20px]" />}
          {progress && step && step.kind !== 'done' && (
            <UpNextStage data={progress} step={step} showList>
              <Link href={`/academy/${progress.course.slug}`} className={secondaryButton}>{t('academyNextSeeCourse')}</Link>
            </UpNextStage>
          )}
          {isAuthenticated && <DailyQuestion />}
        </div>
      ) : null}

      {list.length > 0 && <CourseList chapters={chapters} parts={parts} current={course} member={member} />}
    </div>
  );
}
