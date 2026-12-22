import Link from 'next/link';
import type { TFunction } from 'i18next';
import { ArrowLeftIcon, ArrowRightIcon } from '@/components/icons/arrow';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { lessonTitle, primaryButton } from '@/components/academy-next/shared';
import { MatchContentSchema, ReadContentSchema, ScenarioContentSchema } from '@/types/academy';
import type { PublicCourse } from '@/lib/academy/public-course';

const sectionTitle = 'font-(family-name:--font-display) text-[22px] tracking-[-0.01em] text-foreground sm:text-[26px]';

/**
 * A free lesson as a signed-out visitor and a search engine read it, rendered
 * on the server. The interactive player (app/academy/[courseSlug]/[lessonSlug]/
 * LessonPageClient) needs an account for progress and XP; this is the text of
 * the lesson with a way to sign up for the rest. Only the lesson's own words
 * are shown: practice questions are answered in the player.
 */
export function PublicLessonView({ course, index, t, look = false }: { course: PublicCourse; index: number; t: TFunction; look?: boolean }) {
  const lesson = course.lessons[index];
  const prev = course.lessons[index - 1];
  const next = course.lessons[index + 1];
  const here = `/academy/${course.slug}/${lesson.slug}`;

  const read = lesson.type === 'read' ? ReadContentSchema.safeParse(lesson.content) : null;
  const match = lesson.type === 'match' ? MatchContentSchema.safeParse(lesson.content) : null;
  const scenario = lesson.type === 'scenario' ? ScenarioContentSchema.safeParse(lesson.content) : null;

  const terms = new Map<string, string>();
  if (read?.success) for (const s of read.data.sections) for (const h of s.highlightedTerms) terms.set(h.term, h.definition);
  if (match?.success) for (const p of match.data.pairs) terms.set(p.term, p.definition);

  return (
    <article className={look ? 'container isolate mx-auto max-w-6xl px-4 pb-16 pt-5 sm:px-6 sm:pb-24 sm:pt-8 lg:px-8' : 'pt-2'}>
      <Link href={`/academy/${course.slug}`} className={cn('inline-flex min-h-11 items-center gap-1.5 text-sm transition-colors', look ? 'text-[15px] font-semibold hover:underline' : 'text-muted-foreground hover:text-foreground')}>
        <ArrowLeftIcon className="h-3.5 w-3.5" aria-hidden />
        {course.title}
      </Link>
      <div className={cn(look && 'pt-6 sm:pt-10 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-x-16')}>
        <header className={cn(look && 'flex flex-col-reverse lg:sticky lg:top-24 lg:self-start')}>
          <p className={look ? 'mt-3 text-sm text-muted-foreground' : 'mt-4 text-xs font-medium text-muted-foreground'}>
            {t('academy:lessonPlayerPosition', { current: index + 1, total: course.lessons.length })}
          </p>
          <h1 className={look ? lessonTitle : 'mt-1 text-2xl font-bold tracking-tight text-foreground sm:text-3xl'}>{lesson.title}</h1>
        </header>
        <div className={cn(look && 'min-w-0 lg:-mt-6')}>
          {read?.success && (
            <div className="mt-6 space-y-4">
              {read.data.sections.map((s, i) => (
                <p key={i} className={cn('whitespace-pre-line text-pretty text-base leading-relaxed text-foreground', look && 'max-w-[62ch] sm:text-lg sm:leading-relaxed')}>{s.text}</p>
              ))}
            </div>
          )}

          {scenario?.success && <p className={cn('mt-6 whitespace-pre-line text-pretty text-base leading-relaxed text-foreground', look && 'max-w-[62ch] sm:text-lg sm:leading-relaxed')}>{scenario.data.setup}</p>}

          {terms.size > 0 && (
            <section aria-labelledby="lesson-terms-heading" className="mt-8">
              <h2 id="lesson-terms-heading" className={look ? sectionTitle : 'text-sm font-semibold text-foreground'}>{t('academy:academyPublicKeyTerms')}</h2>
              <dl className={look ? 'mt-3 divide-y divide-border border-y border-border [&>div]:py-3.5' : 'mt-3 space-y-3'}>
                {[...terms].map(([term, definition]) => (
                  <div key={term}>
                    <dt className={cn('text-sm font-medium text-foreground', look && 'text-[15px] font-semibold')}>{term}</dt>
                    <dd className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{definition}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {read?.success && read.data.funFact && (
            <aside className={look ? 'mt-8 max-w-[62ch]' : 'mt-8 rounded-2xl border border-border/60 bg-card p-4'}>
              <p className="text-xs font-semibold text-foreground">{t('academy:readLessonFunFact')}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{read.data.funFact}</p>
            </aside>
          )}

          <section className={look ? 'mt-10 rounded-[20px] border border-border bg-card p-5 sm:p-7' : 'mt-10 rounded-2xl border border-border/60 bg-card p-5'}>
            {lesson.type !== 'read' && lesson.type !== 'match' && (
              <p className="mb-3 text-sm text-foreground">{t('academy:academyPublicInteractive')}</p>
            )}
            <h2 className={look ? sectionTitle : 'text-base font-semibold text-foreground'}>{t('academy:academyPublicPracticeTitle')}</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t('academy:academyPublicPracticeBody')}</p>
            <Link href={`/register?redirect=${encodeURIComponent(here)}`} className={look ? cn(primaryButton, 'mt-5') : cn(buttonVariants({ size: 'lg' }), 'mt-4')}>
              {t('academy:homePageStartFree')}
            </Link>
          </section>

          <nav aria-label={course.title} className="mt-8 flex flex-col gap-2 sm:flex-row sm:justify-between">
            {prev ? (
              <Link href={`/academy/${course.slug}/${prev.slug}`} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
                <ArrowLeftIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                {t('academy:academyPublicPrev', { title: prev.title })}
              </Link>
            ) : <span />}
            {next && (
              <Link href={`/academy/${course.slug}/${next.slug}`} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-foreground transition-colors hover:text-primary">
                {t('academy:lessonCompleteNext', { title: next.title })}
                <ArrowRightIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />
              </Link>
            )}
          </nav>
        </div>
      </div>
    </article>
  );
}
