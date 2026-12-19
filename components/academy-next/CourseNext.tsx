'use client';

// The new course page in Paper and Night: the course's name and what it
// covers, the same Up next stage as Academy home, then every lesson as a ruled
// row with the final quiz as the last one. Served at /academy/<course> while
// the preview is on (middleware.ts).

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { ProGate } from '@/components/billing/ProGate';
import { ThemeButton } from '@/components/holdings-next/HeaderControls';
import { textLink } from '@/components/holdings-next/UpCard';
import { CheckIcon } from '@/components/icons/check';
import { LockIcon } from '@/components/icons/lock';
import { Skeleton } from '@/components/ui/skeleton';
import { useAcademyCourses, useUserProgress } from '@/hooks/use-user-progress';
import { trackEvent } from '@/lib/analytics/track';
import { cn } from '@/lib/utils';
import { lessonHref, primaryButton, quizHref, secondaryButton, typeKey } from './shared';
import { nextStepOf, UpNextStage } from './UpNext';

export function CourseNext({ slug }: { slug: string }) {
  const { t } = useTranslation('academy');
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data, isLoading, isError } = useUserProgress(slug);
  const { data: courses } = useAcademyCourses();
  const [skipping, setSkipping] = useState(false);
  const [skipFailed, setSkipFailed] = useState(false);

  const locked = data?.locked ?? false;
  const sampleDone = !!data?.lessons.find((l) => l.isSample)?.completed;
  useEffect(() => {
    if (locked) trackEvent('academy_paywall_shown', { course_slug: slug, source: 'course_page', sample_completed: sampleDone });
  }, [locked, slug, sampleDone]);

  const header = (
    <div className="flex items-center justify-between gap-3">
      <Link href="/academy" className="hn-hit text-[15px] font-semibold hover:underline">{t('homePageTitle')}</Link>
      <ThemeButton />
    </div>
  );

  if (isLoading || isError || !data) {
    return (
      <div className="container mx-auto max-w-4xl px-4 pb-8 pt-5 sm:px-6 sm:pb-24 sm:pt-8 lg:px-8">
        {header}
        {isError ? (
          <p role="alert" className="hn-headline pt-10 text-balance">{t('academyNextCourseFailed')}</p>
        ) : (
          <div role="status" aria-label={t('homePageLoadingCourses')} className="pt-10">
            <Skeleton className="h-14 w-full max-w-[560px]" />
            <Skeleton className="mt-4 h-5 w-96 max-w-full" />
            <Skeleton className="mt-10 h-48 w-full rounded-[20px]" />
          </div>
        )}
      </div>
    );
  }

  const { course, lessons, hasFinalQuiz, progress } = data;
  const step = nextStepOf(data);
  const done = lessons.filter((l) => l.completed).length;
  const xp = lessons.reduce((n, l) => n + l.xpReward, 0);
  const sample = lessons.find((l) => l.isSample);
  const canSkip = course.isOptional && !locked && done < lessons.length;
  const inPart = (courses ?? []).filter((c) => c.unitLabel === course.unitLabel);
  const position = inPart.findIndex((c) => c.slug === course.slug);
  const allLessonsDone = done === lessons.length && lessons.length > 0;

  const skip = async () => {
    if (skipping) return;
    setSkipping(true);
    setSkipFailed(false);
    try {
      const res = await fetch(`/api/academy/courses/${course.slug}/skip`, { method: 'POST' });
      if (!res.ok) throw new Error('skip failed');
      const json: { nextCourseSlug: string | null } = await res.json();
      queryClient.invalidateQueries({ queryKey: ['academy-courses'] });
      queryClient.invalidateQueries({ queryKey: ['academy-progress', course.slug] });
      router.push(json.nextCourseSlug ? `/academy/${json.nextCourseSlug}` : '/academy');
    } catch {
      setSkipFailed(true);
    } finally {
      setSkipping(false);
    }
  };

  return (
    <div className="container isolate mx-auto max-w-4xl px-4 pb-8 pt-5 sm:px-6 sm:pb-24 sm:pt-8 lg:px-8">
      {header}

      <section className="pb-7 pt-4 sm:pb-9 sm:pt-10">
        <p className="text-xs font-medium text-muted-foreground">
          {course.unitLabel && position >= 0
            ? t('academyNextCoursePosition', { part: course.unitLabel, n: position + 1, total: inPart.length })
            : course.unitLabel}
          {course.isOptional && <> · {t('pathNodeOptional')}</>}
          {course.requiresPro && <> · {t('academyNextBandPro')}</>}
        </p>
        <h2 className="hn-headline mt-3 max-w-[820px] text-balance">{course.title}</h2>
        {course.description && <p className="mt-4 max-w-[70ch] text-pretty text-sm leading-[1.55] text-(--body) sm:text-base">{course.description}</p>}
        <p className="mt-3 text-sm tabular-nums text-muted-foreground">
          {done > 0
            ? t('academyNextCourseDone', { done, total: lessons.length, xp })
            : t('academyNextCourseTotal', { count: lessons.length, xp })}
        </p>
      </section>

      {locked ? (
        <div className="grid gap-3">
          {sample && !sample.completed && (
            <Link href={lessonHref(course.slug, sample)} className={cn(primaryButton, 'w-fit')}>{t('courseOverviewTrySampleLesson')}</Link>
          )}
          <ProGate
            feature="academy_pro"
            title={t('academyProGateTitle')}
            description={sampleDone ? t('academyProGateDescriptionAfterSample', { count: lessons.length - 1 }) : t('academyProGateDescriptionLesson')}
          />
        </div>
      ) : step.kind === 'done' ? (
        <section className="rounded-[20px] border border-border bg-card p-5 sm:p-7">
          <h2 className="flex items-center gap-2 font-(family-name:--font-display) text-2xl tracking-[-0.01em]">
            <CheckIcon className="h-5 w-5" aria-hidden />
            {t('courseOverviewCourseComplete')}
          </h2>
          <p className="mt-2 max-w-[60ch] text-[15px] leading-[1.55] text-(--body)">
            {hasFinalQuiz ? t('courseOverviewPassedQuizMessage') : t('courseOverviewFinishedLessonsMessage')}
          </p>
          <Link href="/academy" className={cn(secondaryButton, 'mt-5')}>{t('academyNextBackHome')}</Link>
        </section>
      ) : (
        <UpNextStage data={data} step={step} showList={false}>
          {canSkip && (
            <button type="button" onClick={skip} disabled={skipping} className={cn(textLink, 'ml-1 text-muted-foreground')}>
              {skipping ? t('courseOverviewSkipping') : t('courseOverviewSkipCourse')}
            </button>
          )}
        </UpNextStage>
      )}
      {skipFailed && <p role="alert" className="mt-3 text-sm text-destructive">{t('academyNextSkipFailed')}</p>}

      <section aria-labelledby="an-lessons" className="mt-10 sm:mt-12">
        <h2 id="an-lessons" className="font-(family-name:--font-display) text-[22px] tracking-[-0.01em] sm:text-[26px]">{t('academyNextLessons')}</h2>
        <ol className="mt-3 border-t border-border">
          {lessons.map((l, i) => {
            const rowLocked = locked && !l.isSample;
            const current = step.kind === 'lesson' && step.lesson.id === l.id && !locked;
            return (
              <li key={l.id} className="border-b border-border">
                <Link
                  href={rowLocked ? '/upgrade' : lessonHref(course.slug, l)}
                  className="group grid min-h-14 grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-3 py-3 outline-offset-2"
                >
                  <span className="font-mono text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                  <span className="min-w-0">
                    <span className={cn('block text-[15px] group-hover:underline', l.completed && 'text-muted-foreground', current && 'font-semibold')}>{l.title}</span>
                    <span className="block text-xs text-muted-foreground">
                      {t(typeKey(l.type))} · {t('academyNextXp', { xp: l.xpReward })}
                      {rowLocked && <span className="sr-only">, {t('courseOverviewLockedPro')}</span>}
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    {l.completed ? (
                      <><CheckIcon className="h-3.5 w-3.5" aria-hidden />{t('courseOverviewLessonDone')}</>
                    ) : current ? (
                      <span className="font-medium text-foreground">{t('courseOverviewUpNext')}</span>
                    ) : locked && l.isSample ? (
                      t('courseOverviewFreeSample')
                    ) : rowLocked ? (
                      <LockIcon className="h-3.5 w-3.5" aria-hidden />
                    ) : null}
                  </span>
                </Link>
              </li>
            );
          })}
          {hasFinalQuiz && (
            <li className="border-b border-border">
              {allLessonsDone && !locked ? (
                <Link href={quizHref(course.slug, course.title)} className="group grid min-h-14 grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-3 py-3">
                  <span aria-hidden />
                  <span className={cn('text-[15px] group-hover:underline', !progress?.completed_at && 'font-semibold')}>{t('academyNextFinalQuiz')}</span>
                  <span className="text-xs text-muted-foreground">
                    {progress?.completed_at ? t('academyNextQuizPassed') : t('courseOverviewUpNext')}
                  </span>
                </Link>
              ) : (
                <div className="grid min-h-14 grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-3 py-3 text-muted-foreground">
                  <span aria-hidden />
                  <span className="text-[15px]">{t('academyNextFinalQuiz')}</span>
                  <span className="text-xs">{t('academyNextQuizAfter')}</span>
                </div>
              )}
            </li>
          )}
        </ol>
      </section>
    </div>
  );
}
