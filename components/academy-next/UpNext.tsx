'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRightIcon } from '@/components/icons/arrow';
import { CheckIcon } from '@/components/icons/check';
import type { useUserProgress } from '@/hooks/use-user-progress';
import { cn } from '@/lib/utils';
import type { LessonWithCompletion } from '@/types/academy';
import { lessonHref, primaryButton, quizHref, typeKey } from './shared';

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

/** Done, here, or still to come: drawn marks, one size, in the lesson list beside the stage. */
function Mark({ state }: { state: 'done' | 'current' | 'todo' }) {
  return (
    <span aria-hidden className="flex h-5 w-4 shrink-0 items-center justify-center">
      {state === 'done' ? (
        <CheckIcon className="h-3.5 w-3.5" />
      ) : state === 'current' ? (
        <ArrowRightIcon className="h-3.5 w-3.5" />
      ) : (
        <span className="h-1 w-1 rounded-full bg-muted-foreground/60" />
      )}
    </span>
  );
}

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
  const title = step.kind === 'lesson' ? step.lesson.title : t('academyNextQuizTitle', { course: course.title });
  // What it is goes under the name, not above it as a label.
  const meta =
    step.kind === 'lesson'
      ? `${t('academyNextUpNextLesson', { n: step.index + 1, total: lessons.length })} · ${t(typeKey(step.lesson.type))} · ${t('academyNextXp', { xp: step.lesson.xpReward })}`
      : `${t('academyNextUpNextQuiz')} · ${t('courseOverviewFinalQuizPrompt')}`;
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
        <h2 id="an-up-next" className="text-balance font-(family-name:--font-display) text-[28px] leading-[1.1] tracking-[-0.015em] sm:text-[34px]">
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
          <h3 className="mb-2.5 text-sm font-semibold">{course.title}</h3>
          <ol className="grid gap-2 text-sm">
            {lessons.map((l) => {
              const current = step.kind === 'lesson' && step.lesson.id === l.id;
              return (
                <li key={l.id} className={cn('flex gap-2.5', l.completed && 'text-muted-foreground', current && 'font-semibold')}>
                  <Mark state={l.completed ? 'done' : current ? 'current' : 'todo'} />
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
                <Mark state={step.kind === 'quiz' ? 'current' : 'todo'} />
                <span>{t('academyNextFinalQuiz')}</span>
              </li>
            )}
          </ol>
        </div>
      )}
    </section>
  );
}
