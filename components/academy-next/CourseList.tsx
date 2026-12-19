'use client';

import type { CSSProperties } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { NextCourseCountdownResponse } from '@/app/api/academy/next-course-countdown/route';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { CheckIcon } from '@/components/icons/check';
import { ChevronRightIcon } from '@/components/icons/chevron';
import { LockIcon } from '@/components/icons/lock';
import type { PathChapter } from '@/lib/academy/path-chapters';
import { intlLocale } from '@/lib/i18n/intl-locale';
import { cn } from '@/lib/utils';
import type { CourseWithProgress } from '@/types/academy';
import type { Part } from './Opening';

// Name, then two right-aligned columns that line up down the list like a table.
// Signed out there is no status to show, so that column goes.
const row = (member: boolean) =>
  cn('grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 border-b border-border py-3', member ? 'sm:grid-cols-[minmax(0,1fr)_6rem_8rem]' : 'sm:grid-cols-[minmax(0,1fr)_6rem]');

/** What a course row says on the right: done, how far in, next, or why it is shut. */
function Status({ course, current, member }: { course: CourseWithProgress; current: boolean; member: boolean }) {
  const { t } = useTranslation('academy');
  if (course.isCompleted) {
    return (
      <span className="flex items-center gap-1.5 text-muted-foreground">
        <CheckIcon className="h-3.5 w-3.5" aria-hidden />
        {course.skipped ? t('pathNodeSkipped') : t('courseOverviewLessonDone')}
      </span>
    );
  }
  if (course.lockedReason === 'pro') return <span className="flex items-center gap-1.5 text-muted-foreground"><LockIcon className="h-3.5 w-3.5" aria-hidden />{t('academyNextBandPro')}</span>;
  if (course.completedLessons > 0) return <span className="font-medium text-foreground">{t('academyNextBandOf', { done: course.completedLessons, total: course.totalLessons })}</span>;
  if (current && member) return <span className="font-medium text-foreground">{t('courseOverviewUpNext')}</span>;
  if (course.lockedReason === 'progression' && member) return <span className="text-muted-foreground">{t('academyNextListLater')}</span>;
  return null;
}

/**
 * A course the order lock keeps shut. The lock is a suggestion, not a wall:
 * one confirm and the reader starts it anyway (lib/academy/unlock.ts), the
 * same dialog the old winding path had.
 */
function SkipAhead({ course, children }: { course: CourseWithProgress; children: React.ReactNode }) {
  const { t } = useTranslation('academy');
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" aria-haspopup="dialog" className="group text-left">
          {children}
          <span className="sr-only">. {t('pathNodeLocked')}</span>
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-balance">{t('pathSkipTitle', { title: course.title })}</DialogTitle>
          <DialogDescription className="text-pretty">{t('pathSkipBody')}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:items-center">
          {course.hasFinalQuiz && (
            <Link
              href={`/academy/${course.slug}/quiz?title=${encodeURIComponent(course.title)}`}
              className="inline-flex min-h-11 items-center justify-center text-sm text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground sm:mr-auto"
            >
              {t('pathSkipQuiz')}
            </Link>
          )}
          <DialogClose asChild><Button variant="outline">{t('pathSkipCancel')}</Button></DialogClose>
          <Button asChild><Link href={`/academy/${course.slug}`}>{t('pathSkipConfirm')}</Link></Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CourseRow({ course, current, member, index }: { course: CourseWithProgress; current: boolean; member: boolean; index: number }) {
  const { t } = useTranslation('academy');
  const name = (
    <span className="min-w-0">
      <span className={cn('text-[15px] group-hover:underline', current && member && 'font-semibold', course.isCompleted && 'text-muted-foreground')}>
        {course.title}
      </span>
      {course.isOptional && <span className="ml-2 text-xs text-muted-foreground">{t('pathNodeOptional')}</span>}
      <span className="block text-xs text-muted-foreground sm:hidden">{t('academyNextBandLessons', { count: course.totalLessons })}</span>
    </span>
  );
  const shut = member && course.lockedReason === 'progression' && !course.isCompleted;
  return (
    <li className={cn(row(member), 'an-row')} style={{ '--i': index } as CSSProperties}>
      {shut ? <SkipAhead course={course}>{name}</SkipAhead> : <Link href={`/academy/${course.slug}`} className="group">{name}</Link>}
      <span className="text-right text-sm tabular-nums text-muted-foreground max-sm:hidden">{t('academyNextBandLessons', { count: course.totalLessons })}</span>
      {member && <span className="flex justify-end text-right text-sm"><Status course={course} current={current} member={member} /></span>}
    </li>
  );
}

/**
 * Every course, part by part. The part the reader is in stays open; the
 * others fold into one line each (native <details>), so the list is a table
 * of contents rather than 26 rows. The progress band's labels jump here.
 */
export function CourseList({ chapters, parts, current, member }: {
  chapters: PathChapter[];
  parts: Part[];
  current: CourseWithProgress | null;
  member: boolean;
}) {
  const { t, i18n } = useTranslation('academy');
  const { data: countdown } = useQuery<NextCourseCountdownResponse>({
    queryKey: ['academy-next-course-countdown'],
    queryFn: () => fetch('/api/academy/next-course-countdown').then((r) => r.json()),
    staleTime: 60 * 60 * 1000,
    enabled: member,
  });
  const openIndex = Math.max(0, chapters.findIndex((ch) => current && ch.courses.some((c) => c.id === current.id)));

  return (
    <section aria-labelledby="an-every-course" className="mt-14 sm:mt-16">
      <h2 id="an-every-course" className="font-(family-name:--font-display) text-[26px] tracking-[-0.01em] sm:text-[30px]">{t('academyNextEveryCourse')}</h2>
      <p className="mt-1.5 max-w-[70ch] text-pretty text-sm text-muted-foreground">{t('academyNextEveryCourseSub')}</p>
      <div className="mt-4 border-t border-border">
        {chapters.map((ch, i) => {
          const p = parts[i];
          const summary = p.done >= p.total && p.total > 0
            ? t('academyNextBandDone')
            : member && p.coursesDone > 0
              ? t('academyNextListPartDone', { done: p.coursesDone, total: p.courses })
              : t('academyNextGuestCount', { count: p.courses });
          return (
            <details key={ch.label ?? i} id={`part-${i + 1}`} open={i === openIndex} className="an-part group/part scroll-mt-24 border-b border-border">
              <summary className="flex min-h-14 cursor-pointer list-none items-baseline gap-x-3 py-4 transition-colors duration-150 hover:text-foreground/80 [&::-webkit-details-marker]:hidden">
                <span className="font-(family-name:--font-display) text-lg tracking-[-0.01em] sm:text-xl">{i + 1} · {ch.label}</span>
                <span className="text-[13px] text-muted-foreground">
                  {summary}
                  {p.pro && <> · {t('academyNextBandPro')}</>}
                </span>
                <ChevronRightIcon aria-hidden className="ml-auto h-4 w-4 shrink-0 self-center text-muted-foreground transition-transform duration-300 ease-[cubic-bezier(0.2,0,0,1)] group-open/part:rotate-90 motion-reduce:transition-none" />
              </summary>
              <ol className="-mt-1 border-t border-border [&>li:last-child]:border-b-0">
                {ch.courses.map((c, n) => <CourseRow key={c.id} course={c} current={current?.id === c.id} member={member} index={n} />)}
              </ol>
            </details>
          );
        })}
      </div>
      {countdown?.show && (
        <p className="mt-4 text-sm text-muted-foreground">
          {countdown.status === 'planned' && countdown.title ? countdown.title : t('comingSoonNewCourse')}
          {' · '}
          {countdown.status === 'scheduled' && countdown.daysUntil != null
            ? t('comingSoonUnlocksIn', { count: countdown.daysUntil })
            : countdown.status === 'planned' && countdown.targetMonth
              ? t('comingNextExpected', {
                  month: new Date(`${countdown.targetMonth}-01T12:00:00Z`).toLocaleDateString(intlLocale(i18n.language), { month: 'long', year: 'numeric', timeZone: 'UTC' }),
                })
              : t('comingSoonLaunchingSoon')}
        </p>
      )}
    </section>
  );
}
