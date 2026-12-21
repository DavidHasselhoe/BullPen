'use client';

// Compare in Paper and Night (direction A from the Tools board, 2026-12-21):
// the sentence you edit, the answer in one line, Bull's note on what it means
// in money, then the six questions. The AI explanation, every number, the
// years, the companies and similar pairs open under it.

import Link from 'next/link';
import { useEffect, useMemo, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { primaryButton } from '@/components/academy-next/shared';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { InkBullets, InkReveal } from '@/components/ai/InkText';
import { AiPaywallDialog } from '@/components/billing/AiPaywallDialog';
import { textLink } from '@/components/holdings-next/UpCard';
import { CompanyCards, HistoryTable, NumbersTable, historyYears } from '@/components/tools/compare/CompareTables';
import { Skeleton } from '@/components/ui/skeleton';
import { useCompareExplain } from '@/hooks/use-compare-explain';
import { useMarkPath } from '@/hooks/use-mark-path';
import { useRecentlyCompared } from '@/hooks/use-recently-compared';
import { QUOTAS } from '@/lib/billing/quotas';
import type { CompareCompany } from '@/lib/compare/fetch-compare-company';
import { bullNote, headlineSentences } from '@/lib/compare/headline';
import { compareHref } from '@/lib/compare/popular-pairs';
import { buildVerdict, type VerdictRow } from '@/lib/compare/verdict';
import { cn } from '@/lib/utils';
import { BullBadge, Fold, ToolFrame } from '../parts';
import { CompareSentence, type Picked } from './CompareSentence';

/** Rows whose words after the figure say more here than on the old page ("sales a year", not "a year"). */
const OWN_UNIT = ['size', 'profit', 'growth'];

export function CompareResultsNext({ companies, missing = [], related = [] }: {
  companies: CompareCompany[];
  /** Asked for, but with no numbers to show. */
  missing?: Picked[];
  related?: Picked[][];
}) {
  const { t } = useTranslation('tools');
  const { open, setAIContext } = useAIPanel();
  const { add: addRecent } = useRecentlyCompared();
  const markPath = useMarkPath();
  const rows = useMemo(() => buildVerdict(companies, t), [companies, t]);
  const note = useMemo(() => bullNote(companies, t), [companies, t]);
  const sentences = headlineSentences(rows, companies.length, t);
  const names = companies.map((c) => c.name);
  const tickersKey = companies.map((c) => c.ticker).join(',');
  const years = historyYears(companies);
  const context = companies.length === 2 ? 'pair' : 'group';

  // Keyed on the tickers: `companies` is a fresh array on every render of the tool page.
  useEffect(() => {
    const tickers = tickersKey.split(',');
    setAIContext({ tickers, label: tickers.join(' vs ') });
    return () => setAIContext(null);
  }, [tickersKey, setAIContext]);
  useEffect(() => {
    addRecent(companies.map((c) => ({ ticker: c.ticker, name: c.name, logo_url: c.logo_url })));
    markPath('compare');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tickersKey]);

  return (
    <ToolFrame title={names.join(' vs ')} note={t('comparePairSubtitle', { tickers: companies.map((c) => c.ticker).join(' vs ') })}>
      <article>
        <CompareSentence companies={[...companies, ...missing]} />
        {missing.length > 0 && (
          <p role="alert" className="mt-3 text-sm text-muted-foreground">{t('cmpNextMissing', { names: missing.map((m) => m.name).join(', ') })}</p>
        )}

        <p className="hn-headline mt-7 max-w-[1000px] text-balance sm:mt-10">
          {/* One line per company where the screen allows it. */}
          {sentences.map((s) => <span key={s} className="sm:block">{s} </span>)}
        </p>

        <section aria-labelledby="cmp-bull" className="mt-6 flex max-w-[800px] items-start gap-3.5">
          <BullBadge />
          <div className="min-w-0 flex-1">
            <h2 id="cmp-bull" className="mt-1.5 text-xs font-medium text-muted-foreground">{t('cmpNextNoteTitle')}</h2>
            {note && <p className="mt-1.5 text-pretty font-(family-name:--font-display) text-[17px] leading-[1.45] tracking-[-0.01em] text-foreground sm:text-xl sm:leading-[1.45]">{note}</p>}
            <button type="button" onClick={() => open()} className={cn(textLink, 'mt-2.5')}>{t('cmpNextAsk', { context })}</button>
          </div>
        </section>

        {rows.length > 0 && <Questions rows={rows} companies={companies} />}
        <Explanation companies={companies} />

        <div className="mt-10 border-t border-border sm:mt-12">
          <Fold title={t('cmpNextFoldNumbers')} hint={t('cmpNextFoldNumbersHint')}>
            <p className="mb-4 max-w-[70ch] text-sm text-muted-foreground">{t('compareKeyMetricsPeriodNote')}</p>
            <NumbersTable companies={companies} />
          </Fold>
          {years.length > 0 && (
            <Fold title={t('compareHistoryHeading')} hint={years.length > 1 ? t('cmpNextFoldYears', { from: years.at(-1), to: years[0] }) : String(years[0])}>
              <HistoryTable companies={companies} />
            </Fold>
          )}
          <Fold title={t('cmpNextFoldCompanies')} hint={names.join(', ')}>
            <CompanyCards companies={companies} />
          </Fold>
          {related.length > 0 && (
            <Fold title={t('cmpNextFoldRelated')} hint={related.slice(0, 2).map((p) => t('comparePairLink', { a: p[0].name, b: p[1].name })).join(', ')}>
              <ul className="flex flex-wrap gap-2">
                {related.map((pair) => (
                  <li key={pair.map((p) => p.ticker).join()}>
                    <Link href={compareHref(pair.map((p) => p.ticker))} className="inline-flex min-h-11 items-center rounded-xl border border-border bg-card px-4 text-sm font-medium transition-colors hover:border-muted-foreground">
                      {t('comparePairLink', { a: pair[0].name, b: pair[1].name })}
                    </Link>
                  </li>
                ))}
              </ul>
            </Fold>
          )}
        </div>
        <p className="mt-6">
          <Link href="/tools/compare" className={textLink}>{t('compareOtherCompanies')}</Link>
        </p>
      </article>
    </ToolFrame>
  );
}

/**
 * The questions people ask of two companies, with everyone's figure. The one
 * ahead is in ink and named in words under its question, so the answer never
 * rests on the shade alone.
 */
function Questions({ rows, companies }: { rows: VerdictRow[]; companies: CompareCompany[] }) {
  const { t } = useTranslation('tools');
  const two = companies.length === 2;
  const context = two ? 'pair' : 'group';
  // Two companies share columns under their names. Three to five carry their name on every figure, so nothing gets squeezed.
  const cols = two ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-[repeat(var(--n),minmax(0,1fr))]';
  const line = cn('grid gap-x-6 gap-y-2.5 lg:items-center', two ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]' : 'lg:grid-cols-[minmax(0,1fr)_minmax(0,2.6fr)]');

  return (
    <section aria-label={companies.map((c) => c.name).join(' vs ')} className="hn-stage mt-9 px-4 py-1 sm:mt-11 sm:px-7 sm:py-2">
      {two && (
        <div className={cn(line, 'border-b border-border py-4')}>
          <span aria-hidden className="hidden lg:block" />
          <div className={cn('grid gap-x-4', cols)}>
            {companies.map((c) => (
              <Link key={c.ticker} href={`/stock/${c.ticker}`} className="hn-hit w-fit text-[15px] font-medium underline-offset-4 hover:underline">{c.name}</Link>
            ))}
          </div>
        </div>
      )}
      <dl className="divide-y divide-border" style={{ '--n': companies.length } as CSSProperties}>
        {rows.map((row) => {
          const ahead = row.values.find((v) => v.leads);
          return (
            <div key={row.key} className={cn(line, 'py-4 sm:py-[18px]')}>
              <dt>
                <span className="block text-base font-medium leading-snug sm:text-[17px]">{t(`cmpNextQ_${row.key}`, { context })}</span>{' '}
                {/* No winner: the row's own words say why ("Too close to call", "Neither made a profit"). */}
                <span className="mt-0.5 block text-[13px] text-muted-foreground">{ahead ? ahead.name : row.headline}</span>
              </dt>
              <dd className={cn('grid gap-x-4 gap-y-4', cols)}>
                {row.values.map((v) => {
                  const none = v.text === t('compareVerdictNoData') || v.text === t('compareVerdictDividendNone');
                  const unit = none ? null : OWN_UNIT.includes(row.key) ? t(`cmpNextUnit_${row.key}`) : v.unit;
                  return (
                    <div key={v.ticker} className="min-w-0">
                      <span className={cn('block text-[13px] text-muted-foreground', two && 'sr-only')}>{v.name}</span>{' '}
                      <span
                        className={cn(
                          'mr-2 font-(family-name:--font-display) tracking-[-0.02em] tabular-nums lining-nums',
                          none ? 'text-base' : 'text-2xl leading-tight sm:text-[28px]',
                          v.leads ? 'text-foreground' : 'text-muted-foreground',
                        )}
                      >
                        {v.text}
                      </span>{' '}
                      {unit && <span className="inline-block text-[13px] text-muted-foreground">{unit}</span>}
                      {v.leads && <span className="sr-only"> {t('compareVerdictAhead')}</span>}
                    </div>
                  );
                })}
              </dd>
            </div>
          );
        })}
      </dl>
      <p className="border-t border-border py-4 text-xs leading-relaxed text-muted-foreground">{t('compareVerdictFootnote')}</p>
    </section>
  );
}

/** The model's reading of the numbers: on request for free readers, already on its way for Pro. */
function Explanation({ companies }: { companies: CompareCompany[] }) {
  const { t } = useTranslation('tools');
  const { text, error, generating, run, showButton, paywallQuota, closePaywall } = useCompareExplain(companies);

  return (
    <section aria-label={t('compareExplainFeatureName')} className="mt-6">
      {showButton && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
          <button type="button" onClick={run} disabled={generating} className={cn(primaryButton, 'hn-ai')}>
            {generating ? t('compareGeneratingButton') : t('cmpNextExplain')}
          </button>
          <span className="text-[13px] text-muted-foreground">{t('cmpNextExplainNote', { n: QUOTAS.compare_explain.count })}</span>
        </div>
      )}
      {generating && !text && (
        <div className="mt-5 max-w-[70ch] space-y-2.5" role="status">
          <span className="sr-only">{t('compareGeneratingButton')}</span>
          {['w-full', 'w-11/12', 'w-4/5'].map((w) => <Skeleton key={w} className={cn('h-4', w)} aria-hidden />)}
        </div>
      )}
      {error && !generating && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error} <button type="button" onClick={run} className={textLink}>{t('compareExplainRetry')}</button>
        </p>
      )}
      {text && (
        <InkReveal>
          <h2 className="pt-4 font-(family-name:--font-display) text-xl font-medium tracking-[-0.01em] sm:text-[22px]">{t('cmpNextExplained')}</h2>
          <div className="mt-3 max-w-[70ch] text-[15px] leading-[1.6] text-(--body) sm:text-base">
            <InkBullets bullets={text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)} bulletClassName={(i) => (i > 0 ? 'mt-3' : undefined)} />
          </div>
          <p className="mt-3 text-xs text-muted-foreground">{t('cmpNextByAi')}</p>
        </InkReveal>
      )}
      <AiPaywallDialog
        open={paywallQuota !== null}
        onOpenChange={(o) => { if (!o) closePaywall(); }}
        featureName={t('compareExplainFeatureName')}
        preview="Ask Bull"
        quota={paywallQuota ?? undefined}
      />
    </section>
  );
}
