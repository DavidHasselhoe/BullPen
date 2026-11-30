import type { TFunction } from 'i18next';
import { whyBullets } from '@/lib/ai/why-today-shared';

/**
 * Today's Why Today answer, rendered on the server for signed-out visitors and
 * search engines. The price panel shows the same answer to signed-in readers,
 * but it loads in the browser from /api, which robots.txt blocks, so the one
 * paragraph that says why a stock moved never reached a search result.
 *
 * Only an answer someone already paid for (peekWhyToday): rendering this page
 * never calls the model. Shown in full: model-written text is never cut off.
 */
export function WhyMovedSummary({ name, text, changePct, sessionDate, locale, t }: {
  name: string;
  text: string;
  changePct: number;
  /** The ET session the answer explains, YYYY-MM-DD. */
  sessionDate: string;
  locale: string;
  t: TFunction;
}) {
  const pct = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(Math.abs(changePct) / 100);
  const date = new Date(`${sessionDate}T00:00:00Z`).toLocaleDateString(locale, { month: 'long', day: 'numeric', timeZone: 'UTC' });
  const bullets = whyBullets(text);
  return (
    <section aria-labelledby="stock-why-heading" className="mt-12 border-t border-border/50 pt-8">
      <h2 id="stock-why-heading" className="text-lg font-semibold tracking-tight text-foreground">
        {t(changePct >= 0 ? 'stock:whyServerHeadingUp' : 'stock:whyServerHeadingDown', { name, pct, date })}
      </h2>
      <ul className="mt-3 max-w-3xl list-disc space-y-1.5 pl-5 text-pretty text-sm leading-relaxed text-muted-foreground marker:text-muted-foreground/50">
        {bullets.map((b) => <li key={b}>{b}</li>)}
      </ul>
      <p className="mt-4 text-xs text-muted-foreground">
        {t('stock:whyServerNote')} {t('stock:glanceNotAdvice')}
      </p>
    </section>
  );
}
