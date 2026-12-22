'use client';

import Link from 'next/link';
import { createContext, useContext, type ReactNode } from 'react';
import { ThemeButton } from '@/components/holdings-next/HeaderControls';
import { ArrowLeftIcon } from '@/components/icons/arrow';
import { cn } from '@/lib/utils';

export { lessonTitle } from '@/components/academy-next/shared';

/**
 * Whether a lesson or quiz is drawn in Paper and Night. The player and its
 * lesson types are shared by both looks (all the logic lives there), so they
 * ask this instead of being copied. At the /next switch: delete the old
 * branches and this context.
 */
const LessonLook = createContext(false);
export const useLessonLookNext = () => useContext(LessonLook);

export function LessonLookNext({ children }: { children: ReactNode }) {
  return (
    <LessonLook.Provider value={true}>
      <div className="paper-night">{children}</div>
    </LessonLook.Provider>
  );
}

/** The page behind every lesson, quiz and result: its name in the margin, the work beside it. */
export function LessonFrame({ back, title, meta, aside, children }: {
  back: { href: string; label: string };
  title: ReactNode;
  meta?: ReactNode;
  /** Under the title, wide screens and phones alike. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="container isolate mx-auto max-w-6xl px-4 pb-16 pt-5 sm:px-6 sm:pb-24 sm:pt-8 lg:px-8">
      <div className="flex items-center justify-between gap-3">
        <Link href={back.href} className="hn-hit inline-flex min-w-0 items-center gap-2 text-[15px] font-semibold hover:underline">
          <ArrowLeftIcon className="h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0">{back.label}</span>
        </Link>
        <ThemeButton />
      </div>
      <div className="pt-7 sm:pt-12 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-x-16">
        <header className="lg:sticky lg:top-24 lg:self-start">
          {title}
          {meta && <p className="mt-3 text-sm tabular-nums text-muted-foreground">{meta}</p>}
          {aside}
        </header>
        <div className="mt-7 min-w-0 lg:mt-1">{children}</div>
      </div>
    </div>
  );
}

export type AnswerState = 'open' | 'right' | 'wrong' | 'out';

/** An answer's border and fill. The new look marks it in ink: green and red are kept for money. */
export function answerClass(next: boolean, state: AnswerState) {
  if (next) {
    return {
      open: 'cursor-pointer border-border bg-card hover:border-muted-foreground',
      right: 'border-foreground bg-card font-medium shadow-[inset_0_0_0_1px_var(--foreground)]',
      wrong: 'border-muted-foreground bg-card',
      out: 'border-border text-muted-foreground',
    }[state];
  }
  return {
    open: 'cursor-pointer border-border bg-card hover:border-foreground/30',
    right: 'border-emerald-500 bg-emerald-500/10',
    wrong: 'border-amber-500 bg-amber-500/10',
    out: 'border-border bg-card opacity-50',
  }[state];
}

/** The word above an explanation ("Correct"), and the box it sits in. */
export const verdictClass = (next: boolean, right: boolean) =>
  next ? 'text-foreground' : right ? 'text-emerald-500' : 'text-amber-500';
export const feedbackClass = (next: boolean) =>
  next ? 'border-t border-border pt-5' : 'rounded-2xl border border-border bg-card p-4 sm:p-5';
/** Full width on a phone, its own width beside the margin. */
export const actionClass = (next: boolean) => cn('w-full font-semibold', next && 'sm:w-auto sm:min-w-44');
