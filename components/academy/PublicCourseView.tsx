import Link from 'next/link';
import type { TFunction } from 'i18next';
import { ArrowLeftIcon } from '@/components/icons/arrow';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { PublicCourse } from '@/lib/academy/public-course';

/**
 * A free course's page for a signed-out visitor and a search engine: what it
 * covers and a link to every lesson (each readable without an account, see
 * PublicLessonView). Signed-in learners get the interactive overview instead.
 */
export function PublicCourseView({ course, t }: { course: PublicCourse; t: TFunction }) {
  const first = course.lessons[0];
  return (
    <article className="pt-2">
      <Link href="/academy" className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeftIcon className="h-3.5 w-3.5" aria-hidden />
        Academy
      </Link>
      <h1 className="mt-4 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">{course.title}</h1>
      {course.description && <p className="mt-3 text-pretty text-base leading-relaxed text-muted-foreground">{course.description}</p>}
      <Link href={`/academy/${course.slug}/${first.slug}`} className={cn(buttonVariants({ size: 'lg' }), 'mt-6')}>
        {t('academy:courseOverviewStartCourse')}
      </Link>

      <section aria-labelledby="course-lessons-heading" className="mt-10">
        <h2 id="course-lessons-heading" className="text-sm font-semibold text-foreground">{t('academy:academyPublicLessonsHeading')}</h2>
        <ol className="mt-3 divide-y divide-border/50 rounded-2xl border border-border/60 bg-card">
          {course.lessons.map((l, i) => (
            <li key={l.slug}>
              <Link href={`/academy/${course.slug}/${l.slug}`} className="flex min-h-12 items-center gap-3 px-4 py-3 text-sm text-foreground transition-colors hover:bg-muted/40">
                <span className="w-5 shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                {l.title}
              </Link>
            </li>
          ))}
        </ol>
      </section>
    </article>
  );
}
