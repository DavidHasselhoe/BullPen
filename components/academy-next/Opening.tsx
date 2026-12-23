'use client';

import Link from 'next/link';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { Cell } from '@/components/holdings-next/Ledger';
import { textLink } from '@/components/holdings-next/UpCard';
import { useDailyChallenge } from '@/hooks/use-daily-challenge';
import { useHoldings } from '@/hooks/use-holdings';
import { courseInApp } from '@/lib/academy/course-in-the-app';
import type { PathChapter } from '@/lib/academy/path-chapters';
import { trackEvent } from '@/lib/analytics/track';
import { displayCompanyName } from '@/lib/market-data/company-name';
import { cn } from '@/lib/utils';
import { xpToNextLevel, type AcademyStats, type CourseWithProgress } from '@/types/academy';
import type { NextStep } from './UpNext';

/** Lessons a course counts as done: all of them once the course is complete (a passed final quiz or a skip). */
export const lessonsDone = (c: CourseWithProgress) => (c.isCompleted ? c.totalLessons : c.completedLessons);

/** One part of the path, as the band and the headline read it. */
export interface Part {
  label: string;
  total: number;
  done: number;
  coursesDone: number;
  courses: number;
  /** Every course in it needs Pro and the reader doesn't have it. */
  pro: boolean;
}

export function toParts(chapters: PathChapter[], isPro: boolean): Part[] {
  return chapters.map((ch) => ({
    label: ch.label ?? '',
    total: ch.courses.reduce((n, c) => n + c.totalLessons, 0),
    done: ch.courses.reduce((n, c) => n + lessonsDone(c), 0),
    coursesDone: ch.courses.filter((c) => c.isCompleted).length,
    courses: ch.courses.length,
    pro: !isPro && ch.courses.every((c) => c.requiresPro),
  }));
}

export type Opening =
  | { kind: 'guest' }
  | { kind: 'start'; course: CourseWithProgress }
  | { kind: 'in'; course: CourseWithProgress }
  | { kind: 'next'; course: CourseWithProgress }
  | { kind: 'freeDone' }
  | { kind: 'allDone' };

/** The headline: where the reader is, in one sentence. */
export function AcademyHeadline({ opening, courses, parts, next, calm }: {
  opening: Opening;
  courses: CourseWithProgress[];
  parts: Part[];
  /** The current course's next step, once its lessons have loaded. */
  next: NextStep | null;
  calm: boolean;
}) {
  const { t } = useTranslation('academy');
  const lessons = parts.reduce((n, p) => n + p.total, 0);
  const free = courses.filter((c) => !c.requiresPro).length;
  let title: string;
  let sub: string;

  if (opening.kind === 'guest') {
    title = t('academyNextHeadlineGuest', { count: courses.length });
    sub = t('academyNextSubGuest', { lessons, parts: parts.length, free });
  } else if (opening.kind === 'allDone') {
    title = t('academyNextHeadlineAllDone');
    sub = t('academyNextSubAllDone', { count: courses.length, lessons });
  } else if (opening.kind === 'freeDone') {
    title = t('academyNextHeadlineFreeDone');
    sub = t('academyNextSubFreeDone', { count: courses.length - free });
  } else {
    const c = opening.course;
    const part = parts.find((p) => p.label === (c.unitLabel ?? ''));
    title =
      opening.kind === 'in'
        ? t('academyNextHeadlineIn', { count: c.completedLessons, course: c.title })
        : t(opening.kind === 'start' ? 'academyNextHeadlineStart' : 'academyNextHeadlineNext', { course: c.title });
    const lessonLine =
      next?.kind === 'lesson'
        ? t('academyNextSubLesson', { lesson: next.lesson.title })
        : next?.kind === 'quiz'
          ? t('academyNextSubQuiz')
          : t('academyNextSubLessons', { count: c.totalLessons });
    const partLine = part && part.label && part.coursesDone > 0 ? ` ${t('academyNextSubPart', { part: part.label, done: part.coursesDone, total: part.courses })}` : '';
    sub = lessonLine + partLine;
  }

  // A course title can end in its own mark ("What is a Stock?"): the sentence's period after it goes.
  title = title.replace(/([?!？！])[.。]$/, '$1');

  return (
    <section className={cn('pb-7 pt-4 sm:pb-9 sm:pt-10', calm && 'hn-still')}>
      <h2 className="hn-headline max-w-[900px] text-balance">{title}</h2>
      <p className="mt-4 max-w-[70ch] text-pretty text-sm leading-[1.55] text-(--body) sm:text-base">{sub}</p>
    </section>
  );
}

/**
 * "Bull noticed": the current course, tied to a page the reader already has.
 * Only for courses in lib/academy/course-in-the-app.ts, and only when the
 * reader owns a stock (or, for the portfolio courses, anything at all).
 */
export function AcademyBullNote({ course, calm }: { course: CourseWithProgress; calm: boolean }) {
  const { t } = useTranslation('academy');
  const { open } = useAIPanel();
  const { data: holdings } = useHoldings();
  const row = courseInApp(course.slug);
  if (!row || !holdings || holdings.length === 0) return null;

  // The biggest stock by what was paid for it: the one the reader knows best.
  const stock = holdings
    .filter((h) => h.asset_type === 'stock' || h.asset_type == null)
    .sort((a, b) => (b.quantity ?? 0) * (b.avg_price ?? 0) - (a.quantity ?? 0) * (a.avg_price ?? 0))[0];
  if (row.on === 'stock' && !stock) return null;
  const name = stock ? displayCompanyName(stock.company_name || stock.symbol, stock.symbol) : '';
  const text = t(`academyNextBull_${row.key}`, { name });
  const href = row.on === 'stock' ? `/stock/${encodeURIComponent(stock!.symbol)}` : '/holdings';

  return (
    <section aria-labelledby="an-bull-note" className={cn('flex max-w-[820px] items-start gap-3.5 pb-8 sm:pb-10', calm && 'hn-still')}>
      <span className="hn-badge" aria-hidden>
        <svg viewBox="0 0 16 16" className="h-[13px] w-[13px]" fill="currentColor">
          <path d="M8 1.5l1.6 4.2 4.4 1.3-4.4 1.3L8 12.5 6.4 8.3 2 7l4.4-1.3z" />
          <path d="M13 11l.6 1.5 1.4.5-1.4.5L13 15l-.6-1.5L11 13l1.4-.5z" opacity=".7" />
        </svg>
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="an-bull-note" className="mt-1.5 text-xs font-medium text-muted-foreground">{t('academyNextBullNoticed')}</h2>
        <p className="mt-1.5 text-pretty font-(family-name:--font-display) text-[17px] leading-[1.45] tracking-[-0.01em] text-foreground sm:text-xl sm:leading-[1.45]">
          <span className="sr-only">{text}</span>
          {text.split(' ').map((w, n) => (
            <span key={n} aria-hidden className="hn-word" style={{ '--delay': `${500 + n * 45}ms` } as CSSProperties}>{w} </span>
          ))}
        </p>
        <div className="hn-after mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:gap-y-5" style={{ '--delay': '1000ms' } as CSSProperties}>
          <Link href={href} onClick={() => trackEvent('academy_bull_chip', { chip: 'open', course: course.slug })} className={textLink}>
            {row.on === 'stock' ? t('academyNextBullOpen', { name }) : t('academyNextBullOpenHoldings')}
          </Link>
          <button
            type="button"
            onClick={() => {
              trackEvent('academy_bull_chip', { chip: 'ask', course: course.slug });
              open({ query: t('academyNextAskQuery', { course: course.title }) });
            }}
            className={textLink}
          >
            {t('academyNextAsk')}
          </button>
        </div>
      </div>
    </section>
  );
}

/**
 * How far through the parts the reader is: one bar, each part as wide as its
 * lessons, filled in ink (progress is not a gain, so no emerald). Each label
 * jumps to its part in the course list below.
 */
export function ProgressBand({ parts, started }: { parts: Part[]; started: boolean }) {
  const { t } = useTranslation('academy');
  const summary = parts
    .map((p) => (started ? t('academyNextBandAriaPart', { part: p.label, done: p.done, total: p.total }) : t('academyNextBandAriaTotal', { part: p.label, total: p.total })))
    .join(', ');

  return (
    <section aria-label={t('academyNextBandTitle')} className="pb-2">
      <div role="img" aria-label={summary} className="flex h-9 gap-1 sm:h-11">
        {parts.map((p, i) => (
          <div
            key={p.label || i}
            className={cn('relative overflow-hidden bg-border', i === 0 && 'rounded-l-lg', i === parts.length - 1 && 'rounded-r-lg')}
            style={{ flex: p.total }}
          >
            {p.done > 0 && <div className="absolute inset-y-0 left-0 bg-foreground" style={{ width: `${(p.done / p.total) * 100}%` }} />}
          </div>
        ))}
      </div>
      <ol className="mt-2.5 flex gap-1">
        {parts.map((p, i) => (
          <li key={p.label || i} className="min-w-0" style={{ flex: p.total }}>
            <a
              href={`#part-${i + 1}`}
              // A folded part opens when the band jumps to it.
              onClick={() => document.getElementById(`part-${i + 1}`)?.setAttribute('open', '')}
              className="block rounded-sm pr-2 outline-offset-2 hover:underline">
              {/* clamp-ok: a part name in a narrow band slot; the band's accessible name says it in full */}
              <span className="block truncate text-xs font-semibold text-foreground sm:text-[13px]" title={p.label}>
                {/* A phone has room for the number only; the list below names each numbered part. */}
                <span aria-hidden className="sm:hidden">{i + 1}</span>
                <span className="max-sm:sr-only">{i + 1} · {p.label}</span>
              </span>
              {/* clamp-ok: a short count under the name */}
              <span className="block truncate text-xs text-muted-foreground max-sm:hidden">
                {p.done >= p.total
                  ? t('academyNextBandDone')
                  : started && p.done > 0
                    ? t('academyNextBandOf', { done: p.done, total: p.total })
                    : t('academyNextBandLessons', { count: p.total })}
                {p.pro && <> · {t('academyNextBandPro')}</>}
              </span>
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Streak, this week, level and today's question, as one ruled line. */
export function AcademyLedger({ stats, isLoading }: { stats: AcademyStats | undefined; isLoading: boolean }) {
  const { t } = useTranslation('academy');
  const { data: daily, isLoading: dailyLoading } = useDailyChallenge();
  const xp = xpToNextLevel(stats?.totalXp ?? 0);
  const streak = stats?.currentStreak ?? 0;
  const week = stats?.lessonsThisWeek ?? 0;
  const dailyValue = !daily?.challenge
    ? t('academyNextLedgerQuestionNone')
    : !daily.alreadyDoneToday
      ? t('academyNextLedgerQuestionOpen')
      : daily.wasCorrect
        ? t('academyNextLedgerQuestionRight')
        : t('academyNextLedgerQuestionDone');

  return (
    <dl className="mt-[22px] grid grid-cols-2 border-y border-border sm:mt-[30px] lg:grid-cols-4">
      <Cell label={t('academyNextLedgerStreak')} tip={t('academyNextLedgerStreakTip')} value={t('academyNextLedgerDays', { count: streak })} isLoading={isLoading}>
        {streak === 0 ? t('academyNextLedgerStreakStart') : t('academyNextLedgerStreakBest', { count: Math.max(stats?.longestStreak ?? 0, streak) })}
      </Cell>
      <Cell label={t('academyNextLedgerWeek')} tip={t('academyNextLedgerWeekTip')} value={t('academyNextLedgerLessons', { count: week })} isLoading={isLoading}>
        {t('academyNextLedgerWeekSub')}
      </Cell>
      <Cell label={t('academyNextLedgerLevel')} tip={t('academyNextLedgerLevelTip')} value={String(xp.level)} isLoading={isLoading}>
        {t('academyNextLedgerLevelSub', { xp: xp.needed - xp.current, level: xp.level + 1 })}
      </Cell>
      <Cell label={t('academyNextLedgerQuestion')} tip={t('academyNextLedgerQuestionTip')} value={dailyValue} isLoading={dailyLoading}>
        {daily?.challenge && !daily.alreadyDoneToday
          ? <a href="#daily-question" className="underline decoration-muted-foreground/50 underline-offset-2 hover:decoration-foreground">{t('academyNextLedgerQuestionGo', { xp: daily.challenge.xpReward })}</a>
          : t('academyNextLedgerQuestionMidnight')}
      </Cell>
    </dl>
  );
}

/** Signed out: what Academy holds, worked out from the catalog. */
export function GuestLedger({ courses, parts }: { courses: CourseWithProgress[]; parts: Part[] }) {
  const { t } = useTranslation('academy');
  const free = courses.filter((c) => !c.requiresPro).length;
  return (
    <dl className="mt-[22px] grid grid-cols-2 border-y border-border sm:mt-[30px] lg:grid-cols-4">
      <Cell label={t('academyNextGuestCourses')} tip={t('academyNextGuestCoursesTip')} value={String(courses.length)} isLoading={false}>
        {t('academyNextGuestCoursesSub', { count: parts.length })}
      </Cell>
      <Cell label={t('academyNextGuestLessons')} tip={t('academyNextGuestLessonsTip')} value={String(parts.reduce((n, p) => n + p.total, 0))} isLoading={false}>
        {t('academyNextGuestLessonsSub')}
      </Cell>
      <Cell label={t('academyNextGuestFree')} tip={t('academyNextGuestFreeTip')} value={t('academyNextGuestCount', { count: free })} isLoading={false}>
        {t('academyNextGuestFreeSub')}
      </Cell>
      <Cell label={t('academyNextGuestPro')} tip={t('academyNextGuestProTip')} value={t('academyNextGuestCount', { count: courses.length - free })} isLoading={false}>
        {t('academyNextGuestProSub')}
      </Cell>
    </dl>
  );
}
