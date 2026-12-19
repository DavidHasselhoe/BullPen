import Link from 'next/link';
import type { TFunction } from 'i18next';
import type { PublicCourse } from '@/lib/academy/public-course';
import { lessonHref, primaryButton, secondaryButton, typeKey } from './shared';

/**
 * A free course for a signed-out visitor and a search engine, in the new
 * look: what it covers, a way in, and every lesson (each readable without an
 * account, see PublicLessonView). Rendered on the server.
 */
export function PublicCourseNext({ course, t }: { course: PublicCourse; t: TFunction }) {
  const first = course.lessons[0];
  return (
    <div className="container isolate mx-auto max-w-4xl px-4 pb-8 pt-5 sm:px-6 sm:pb-24 sm:pt-8 lg:px-8">
      <Link href="/academy" className="hn-hit text-[15px] font-semibold hover:underline">{t('academy:homePageTitle')}</Link>

      <section className="pb-7 pt-4 sm:pb-9 sm:pt-10">
        <h1 className="hn-headline max-w-[820px] text-balance">{course.title}</h1>
        {course.description && <p className="mt-4 max-w-[70ch] text-pretty text-sm leading-[1.55] text-(--body) sm:text-base">{course.description}</p>}
        <p className="mt-3 text-sm text-muted-foreground">{t('academy:academyNextPublicMeta', { count: course.lessons.length })}</p>
        <div className="mt-6 flex flex-wrap gap-2.5">
          {first && <Link href={lessonHref(course.slug, first)} className={primaryButton}>{t('academy:courseOverviewStartCourse')}</Link>}
          <Link href={`/register?redirect=${encodeURIComponent(`/academy/${course.slug}`)}`} className={secondaryButton}>{t('academy:academyNextPublicSave')}</Link>
        </div>
      </section>

      <section aria-labelledby="an-lessons">
        <h2 id="an-lessons" className="font-(family-name:--font-display) text-[22px] tracking-[-0.01em] sm:text-[26px]">{t('academy:academyPublicLessonsHeading')}</h2>
        <ol className="mt-3 border-t border-border">
          {course.lessons.map((l, i) => (
            <li key={l.slug} className="border-b border-border">
              <Link href={lessonHref(course.slug, l)} className="group grid min-h-14 grid-cols-[2rem_minmax(0,1fr)] items-center gap-x-3 py-3">
                <span className="font-mono text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                <span className="min-w-0">
                  <span className="block text-[15px] group-hover:underline">{l.title}</span>
                  <span className="block text-xs text-muted-foreground">{t(`academy:${typeKey(l.type)}`)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
