'use client';

// The report: its headline, Bull's one line, four figures, the three things to
// know, what it means for you, then everything else one click away.

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { BlockRenderer } from '@/components/deep-dive/blocks';
import { STALE_DAYS, daysSince, fmtAbsolute, fmtRelative, useTimeline } from '@/components/deep-dive/DeepDiveHero';
import { SECTIONS, groupSections, summarize } from '@/components/deep-dive/DeepDiveSections';
import { PortfolioFitSection } from '@/components/deep-dive/PortfolioFitSection';
import { ThreeThings } from '@/components/deep-dive/ThreeThings';
import { CONFIDENCE_KEY, STANCE_STYLE, mismatchKey, useReportHealth } from '@/components/deep-dive/VerdictBar';
import type { DeepDive } from '@/components/deep-dive/useDeepDive';
import { textLink } from '@/components/holdings-next/UpCard';
import { glossaryText } from '@/components/ui/GlossaryText';
import { useDeepDivePrice, type DeepDivePrice } from '@/hooks/use-deep-dive-price';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import type { DeepDiveReport } from '@/lib/ai/deep-dive/schema';
import { direction } from '@/lib/holdings/day-move';
import { DELAYED_QUOTE_MINUTES } from '@/lib/market-data/ws-coverage';
import { cn } from '@/lib/utils';
import { BullBadge, Figure, Fold, sectionTitle } from '../parts';

const StockPricePanel = dynamic(
  () => import('@/components/stock/StockPricePanel').then((m) => ({ default: m.StockPricePanel })),
  { ssr: false, loading: () => <div className="h-[340px] animate-shimmer rounded-2xl" /> },
);

/** Green and red are for prices only, so the report's own ticks, crosses and warnings are drawn in ink. */
export const INK =
  '[--color-emerald-400:var(--foreground)] [--color-emerald-500:var(--foreground)] [--color-red-400:var(--foreground)] [--color-red-500:var(--foreground)] [--color-amber-400:var(--foreground)] [--color-amber-500:var(--foreground)] [--color-amber-600:var(--foreground)] [--color-blue-400:var(--body)] [--color-blue-500:var(--body)] [--dd-bar:color-mix(in_oklab,var(--foreground)_72%,var(--card))] [--font-geist-mono:var(--font-geist-sans)]';

export function DeepDiveReportNext({ dive, report }: { dive: DeepDive; report: DeepDiveReport }) {
  const { t } = useTranslation('tools');
  const locale = useIntlLocale();
  const when = dive.createdAt ?? report.generatedAt;
  // Resolved once: every current price on the report is the same number.
  const price = useDeepDivePrice(report.ticker);
  const { newer, included, storedLags } = useTimeline(report, when);
  const notice = newer
    ? t('deepDiveNewResultsNotice', { date: fmtAbsolute(newer.date, locale) })
    : daysSince(when) > STALE_DAYS ? t('deepDiveStaleNotice', { date: fmtAbsolute(when, locale) }) : null;

  return (
    <article className="page-enter">
      <h2 className="hn-headline mt-7 max-w-[1000px] text-balance sm:mt-10">{report.headline}</h2>

      <div className="mt-6 flex max-w-[800px] items-start gap-3.5">
        <BullBadge />
        <div className="min-w-0 flex-1">
          <p className="mt-1.5 text-xs font-medium text-muted-foreground">{t('ddNextBy', { when: fmtRelative(when, locale) })}</p>
          <p className="mt-1.5 text-pretty font-(family-name:--font-display) text-[17px] leading-[1.45] tracking-[-0.01em] sm:text-xl sm:leading-[1.45]">{report.verdict.oneLiner}</p>
          <p className="mt-2.5 flex flex-wrap gap-x-5 gap-y-2">
            <button type="button" onClick={dive.askAI} className={textLink}>{t('ddNextAskBull')}</button>
            <button type="button" onClick={() => void dive.askRegenerate()} className={textLink}>{t('ddNextRewrite')}</button>
            <Link href={`/stock/${report.ticker}`} className={textLink}>{t('ddNextStockPage')}</Link>
          </p>
        </div>
      </div>

      {notice && <p role="note" className="mt-6 max-w-[70ch] rounded-xl border border-border bg-card px-4 py-3 text-sm leading-relaxed text-(--body)">{notice}</p>}

      <Figures report={report} price={price} when={when} includes={included?.date} storedTo={storedLags ? report.dataAsOf : null} />
      <Things report={report} />
      <ForYou report={report} holds={dive.holds} />

      {report.portfolioFit && (
        <div className="mt-6"><PortfolioFitSection fit={report.portfolioFit} ticker={report.ticker} generatedAt={when} /></div>
      )}

      <section aria-label={t('deepDiveVerdictPrice')} className="mt-10 sm:mt-14 [--font-geist-mono:var(--font-geist-sans)]"><StockPricePanel ticker={report.ticker} minimal /></section>

      <section aria-labelledby="dd-rest" className="mt-10 sm:mt-14">
        <h2 id="dd-rest" className={sectionTitle}>{t('ddNextRest')}</h2>
        <div className="border-t border-border">
          {groupSections(report).map(([key, blocks]) => (
            <Fold key={key} title={t(SECTIONS[key].label)} hint={summarize(key, blocks, t) ?? undefined}>
              <div className={cn('max-w-3xl space-y-8', INK)}>
                {/* A fold holding one block already names it: its own title ("Bull vs bear" under Bull vs bear) would repeat. */}
                {blocks.map((block, i) => <BlockRenderer key={i} block={blocks.length === 1 ? ({ ...block, title: '' } as typeof block) : block} currentPrice={price.price} />)}
              </div>
            </Fold>
          ))}
        </div>
      </section>
      <p className="mt-6 max-w-[70ch] text-xs leading-relaxed text-muted-foreground">{t('ddNextByAi')}</p>
    </article>
  );
}

function Figures({ report, price: p, when, includes, storedTo }: {
  report: DeepDiveReport;
  price: DeepDivePrice;
  when: string;
  /** The day of the newest results the report could use. */
  includes?: string;
  /** Set when BullPen's stored figures end before those results. */
  storedTo: string | null;
}) {
  const { t } = useTranslation('tools');
  const locale = useIntlLocale();
  const { data: health, isLoading: healthLoading } = useReportHealth(report.ticker);
  const { stance, confidence } = report.verdict;
  const note = health ? mismatchKey(health.score, stance) : null;
  const dir = p.changePct == null ? 'flat' : direction(p.changePct);
  const pct = p.changePct == null ? '' : `${dir === 'up' ? '+' : ''}${p.changePct.toFixed(2)}%`;
  const changeKey = p.session === 'pre' ? 'deepDiveChangePre' : p.session === 'post' ? 'deepDiveChangePost' : 'deepDiveChangeToday';

  return (
    <>
      <dl className="mt-8 grid grid-cols-2 border-y border-border sm:mt-10 lg:grid-cols-4">
        <Figure label={t('deepDiveVerdictAiView')} value={t(STANCE_STYLE[stance].key)}>{t(CONFIDENCE_KEY[confidence])}</Figure>
        {(health || healthLoading) && (
          <Figure label={t('deepDiveVerdictHealth')} value={health ? `${Math.round(health.score)}/100` : '…'}>{health?.label}</Figure>
        )}
        <Figure label={t('deepDiveVerdictPrice')} value={p.price != null ? `$${p.price.toFixed(2)}` : '…'}>
          {p.changePct != null && <span className={cn('tabular-nums', dir === 'up' && 'text-gain-text', dir === 'down' && 'text-loss-text')}>{t(changeKey, { pct })}</span>}
          {p.price != null && !p.isLive && <span className="block">{t('deepDiveDelayed', { minutes: DELAYED_QUOTE_MINUTES })}</span>}
        </Figure>
        <Figure label={t('ddNextWritten')} value={fmtAbsolute(when, locale)}>{includes && t('ddNextIncludes', { date: fmtAbsolute(includes, locale) })}</Figure>
      </dl>
      {note && <p className="mt-4 max-w-[70ch] text-[15px] leading-[1.55] text-(--body)">{t(note)}</p>}
      {storedTo && <p className="mt-3 max-w-[70ch] text-[13px] leading-relaxed text-muted-foreground">{t('deepDiveTimelineStoredData', { date: fmtAbsolute(storedTo, locale) })}</p>}
    </>
  );
}

function Things({ report }: { report: DeepDiveReport }) {
  const { t } = useTranslation('tools');
  const three = report.verdict.threeThings;
  // Reports from before the three sentences existed show their top risk and catalyst instead.
  if (!three) return <div className={cn('mt-8', INK)}><ThreeThings report={report} /></div>;
  const seen = new Set<string>();
  const items = [['deepDiveThingGrowth', three.growth], ['deepDiveThingRisk', three.risk], ['deepDiveThingWatch', three.watch]] as const;
  return (
    <section aria-labelledby="dd-things" className="mt-10 sm:mt-14">
      <h2 id="dd-things" className={sectionTitle}>{t('ddNextThings')}</h2>
      <dl className="grid border-t border-border sm:grid-cols-3 sm:gap-x-8">
        {items.map(([label, text]) => (
          <div key={label} className="border-b border-border py-4 sm:border-0 sm:py-5">
            <dt className="text-[13px] font-medium text-muted-foreground">{t(label)}</dt>
            <dd className="mt-1.5 text-pretty text-base leading-[1.55]">{glossaryText(text, seen)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Both lines are always written; which one leads follows what the reader owns today, not when the report was made. */
function ForYou({ report, holds }: { report: DeepDiveReport; holds: boolean }) {
  const { t } = useTranslation('tools');
  const line = report.verdict.bottomLine;
  if (!line) return null;
  const both = [
    { key: 'deepDiveBottomLineConsidering', text: line.considering },
    { key: 'deepDiveBottomLineHolding', text: line.holding },
  ];
  if (holds) both.reverse();
  return (
    <section aria-labelledby="dd-you" className="hn-stage mt-6 px-5 py-6 sm:mt-8 sm:px-8 sm:py-8">
      <h2 id="dd-you" className="text-[13px] font-medium text-muted-foreground">{t('deepDiveBottomLineHeading')}</h2>
      <div className="mt-4 grid gap-6 lg:grid-cols-2 lg:gap-10">
        {both.filter((b) => b.text).map((b, i) => (
          <div key={b.key}>
            <h3 className="text-base font-medium sm:text-[17px]">{t(b.key)}</h3>
            <p className={cn('mt-1.5 text-pretty text-[15px] leading-[1.6] sm:text-base', i === 0 ? 'text-foreground' : 'text-(--body)')}>{b.text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
