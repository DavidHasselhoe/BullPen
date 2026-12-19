'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckIcon } from '@/components/icons/check';
import type { useUserProgress } from '@/hooks/use-user-progress';
import { cn } from '@/lib/utils';
import type { LessonType, LessonWithCompletion } from '@/types/academy';

export type CourseData = NonNullable<ReturnType<typeof useUserProgress>['data']>;

export type NextStep =
  | { kind: 'lesson'; lesson: LessonWithCompletion; index: number }
  | { kind: 'quiz' }
  | { kind: 'done' };

/** Where the reader picks up: the lesson they left mid-way, else the first unfinished one, else the final quiz. */
export function nextStepOf({ lessons, progress, hasFinalQuiz }: CourseData): NextStep {
  const lesson =
    (progress?.last_lesson_id && lessons.find((l) => l.id === progress.last_lesson_id && !l.completed)) ||
    lessons.find((l) => !l.completed);
  if (lesson) return { kind: 'lesson', lesson, index: lessons.indexOf(lesson) };
  return hasFinalQuiz && !progress?.completed_at ? { kind: 'quiz' } : { kind: 'done' };
}

export const lessonHref = (slug: string, lesson: { slug: string }) => `/academy/${slug}/${lesson.slug}`;
export const quizHref = (slug: string, title: string) => `/academy/${slug}/quiz?title=${encodeURIComponent(title)}`;

const TYPE_KEY: Record<LessonType, string> = {
  read: 'courseOverviewTypeRead',
  quiz: 'courseOverviewTypeQuiz',
  match: 'courseOverviewTypeMatch',
  scenario: 'courseOverviewTypeScenario',
  'chart-tour': 'courseOverviewTypeChartTour',
  demo: 'courseOverviewTypeDemo',
};
export const typeKey = (type: LessonType) => TYPE_KEY[type] ?? 'courseOverviewTypeRead';

export const primaryButton =
  'hn-hit inline-flex h-11 items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50';
export const secondaryButton =
  'hn-hit inline-flex h-11 items-center justify-center rounded-lg border border-border bg-card px-4 text-sm font-medium transition-colors hover:border-muted-foreground disabled:opacity-50';

/**
 * The one thing to do next, as a stage: the lesson's name large, its kind and
 * XP, and the button. On Academy home the course's lessons sit beside it; on
 * the course page the full list follows below instead.
 */
export function UpNextStage({ data, step, showList, children }: {
  data: CourseData;
  step: Exclude<NextStep, { kind: 'done' }>;
  showList: boolean;
  /** Extra actions after the main button (See the course, Skip). */
  children?: ReactNode;
}) {
  const { t } = useTranslation('academy');
  const { course, lessons } = data;
  const started = lessons.some((l) => l.completed);
  const label =
    step.kind === 'lesson'
      ? t('academyNextUpNextLesson', { n: step.index + 1, total: lessons.length })
      : t('academyNextUpNextQuiz');
  const title = step.kind === 'lesson' ? step.lesson.title : t('academyNextQuizTitle', { course: course.title });
  const meta =
    step.kind === 'lesson'
      ? `${t(typeKey(step.lesson.type))} · ${t('academyNextXp', { xp: step.lesson.xpReward })}`
      : t('courseOverviewFinalQuizPrompt');
  const href = step.kind === 'lesson' ? lessonHref(course.slug, step.lesson) : quizHref(course.slug, course.title);
  const cta =
    step.kind === 'quiz' ? t('courseOverviewTakeFinalQuiz') : started ? t('pathNodeContinue') : t('courseOverviewStartCourse');

  return (
    <section
      aria-labelledby="an-up-next"
      className={cn(
        'rounded-[20px] border border-border bg-card p-5 sm:p-7',
        showList && 'grid gap-8 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]',
      )}
    >
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <h2 id="an-up-next" className="mt-2 text-balance font-(family-name:--font-display) text-[28px] leading-[1.1] tracking-[-0.015em] sm:text-[34px]">
          {title}
        </h2>
        <p className="mt-2.5 max-w-[60ch] text-pretty text-[15px] leading-[1.55] text-(--body)">{meta}</p>
        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <Link href={href} className={primaryButton}>{cta}</Link>
          {children}
        </div>
      </div>
      {showList && (
        <div className="min-w-0">
          <p className="mb-2.5 text-xs font-medium text-muted-foreground">{course.title}</p>
          <ol className="grid gap-2 text-sm">
            {lessons.map((l) => {
              const current = step.kind === 'lesson' && step.lesson.id === l.id;
              return (
                <li key={l.id} className={cn('flex gap-2.5', l.completed && 'text-muted-foreground', current && 'font-semibold')}>
                  <span aria-hidden className="w-4 shrink-0 text-center">
                    {l.completed ? <CheckIcon className="mt-0.5 h-3.5 w-3.5" /> : current ? '→' : '·'}
                  </span>
                  <span className="min-w-0">
                    {l.title}
                    {l.completed && <span className="sr-only">, {t('courseOverviewLessonDone')}</span>}
                    {current && <span className="sr-only">, {t('courseOverviewUpNext')}</span>}
                  </span>
                </li>
              );
            })}
            {data.hasFinalQuiz && (
              <li className={cn('flex gap-2.5', step.kind === 'quiz' && 'font-semibold')}>
                <span aria-hidden className="w-4 shrink-0 text-center">{step.kind === 'quiz' ? '→' : '·'}</span>
                <span>{t('academyNextFinalQuiz')}</span>
              </li>
            )}
          </ol>
        </div>
      )}
    </section>
  );
}
