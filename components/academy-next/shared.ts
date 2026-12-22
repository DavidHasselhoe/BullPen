import type { LessonType } from '@/types/academy';

// Plain values the new Academy's client and server parts share (a server
// component cannot read values out of a 'use client' file).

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

/** A lesson, quiz or result title: smaller than a page headline, because it sits in the margin. */
export const lessonTitle =
  'text-balance font-(family-name:--font-display) text-[32px] font-medium leading-[1.08] tracking-[-0.02em] sm:text-[42px] dark:font-semibold';
