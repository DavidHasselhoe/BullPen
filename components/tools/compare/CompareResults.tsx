'use client';

import { useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { useMarkPath } from '@/hooks/use-mark-path';
import { AskBullIcon } from '@/components/icons/ask-bull';
import { WhyTodayIcon } from '@/components/icons/why-today';
import { ArrowRightIcon } from '@/components/icons/arrow';
import { CheckIcon } from '@/components/icons/check';
import type { CompareCompany } from '@/lib/compare/fetch-compare-company';
import { buildVerdict } from '@/lib/compare/verdict';
import { pairSlug } from '@/lib/compare/popular-pairs';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { Button } from '@/components/ui/button';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { useRecentlyCompared } from '@/hooks/use-recently-compared';
import { cn } from '@/lib/utils';
import { AiPaywallDialog } from '@/components/billing/AiPaywallDialog';
import { InkReveal, InkBullets } from '@/components/ai/InkText';
import { useCompareExplain } from '@/hooks/use-compare-explain';
import { CompanyCards, HistoryTable, NumbersTable, historyYears } from './CompareTables';

/**
 * Compare's results, shared by the interactive tool (/tools/compare?tickers=)
 * and the server-rendered pair pages (/tools/compare/aapl-vs-msft). Leads with
 * the plain verdict, then the companies, then the numbers behind it.
 */

export function CompareResults({
  companies,
  related = [],
}: {
  companies: CompareCompany[];
  related?: Array<[string, string]>;
}) {
  const { t } = useTranslation('tools');
  const verdict = useMemo(() => buildVerdict(companies, t), [companies, t]);
  const tickersKey = companies.map((c) => c.ticker).join(',');

  const { text: explainText, error: explainError, generating, run: runExplain, showButton, paywallQuota, closePaywall } = useCompareExplain(companies);

  const { open: openAIPanel, setAIContext } = useAIPanel();
  const { add: addRecentComparison } = useRecentlyCompared();
  const markPath = useMarkPath();

  // Keyed on the ticker string: `companies` is a fresh array on every render of the tool page.
  useEffect(() => {
    const tickers = tickersKey.split(',');
    setAIContext({ tickers, label: tickers.join(' vs ') });
    return () => setAIContext(null);
  }, [tickersKey, setAIContext]);
  useEffect(() => {
    if (companies.length >= 2) {
      addRecentComparison(companies.map((c) => ({ ticker: c.ticker, name: c.name, logo_url: c.logo_url })));
      markPath('compare');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tickersKey]);

  const years = historyYears(companies);

  return (
    // Bottom padding keeps the last rows clear of the floating Ask Bull button on phones.
    <article className="pb-24 sm:pb-0">
      {/* Header: names first (people know "Apple", not "AAPL"), tickers small beneath. */}
      <header className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <span className="flex shrink-0 -space-x-3" aria-hidden>
            {companies.map((c) => (
              <CompanyLogo key={c.ticker} name={c.name} ticker={c.ticker} logoUrl={c.logo_url} size={44} className="rounded-full ring-2 ring-background" />
            ))}
          </span>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-foreground text-balance sm:text-3xl">
              {companies.map((c) => c.name).join(' vs ')}
            </h1>
            <p className="mt-1 font-mono text-xs text-muted-foreground">
              {t('comparePairSubtitle', { tickers: companies.map((c) => c.ticker).join(' vs ') })}
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={() => openAIPanel()} className="shrink-0 gap-2">
          <AskBullIcon className="h-4 w-4" aria-hidden />
          {t('compareAskAiButton')}
        </Button>
      </header>

      {/* The answer. Each row names who is ahead in words, so nothing rests on color or weight alone. */}
      {verdict.length > 0 && (
        <section aria-labelledby="compare-verdict" className="rounded-xl border border-border/60 bg-card">
          <h2 id="compare-verdict" className="px-5 pt-5 text-lg font-semibold text-foreground sm:px-6">
            {t('compareVerdictHeading')}
          </h2>
          <dl className="mt-3 divide-y divide-border/60">
            {verdict.map((row) => (
              <div key={row.key} className="grid gap-x-6 gap-y-2 px-5 py-4 sm:grid-cols-[6rem_minmax(0,1fr)] sm:px-6 lg:grid-cols-[6rem_minmax(0,1fr)_minmax(0,1.1fr)] lg:items-center">
                <dt className="text-xs font-medium text-muted-foreground">{row.label}</dt>
                <dd className="text-sm font-medium text-foreground text-pretty">{row.headline}</dd>
                {/* Same columns on every row, so each company's figures line up down the card. */}
                <dd
                  className="grid gap-x-4 gap-y-3 sm:col-start-2 lg:col-start-3"
                  style={{ gridTemplateColumns: `repeat(${Math.min(row.values.length, 3)}, minmax(0, 1fr))` }}
                >
                  {row.values.map((v) => (
                    <div key={v.ticker} className="min-w-0">
                      {/* clamp-ok: a company name above its figure */}
                      <p className="truncate text-xs text-muted-foreground" title={v.name}>{v.name}</p>
                      <p className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
                        <span className={cn('font-mono text-sm tabular-nums', v.leads ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
                          {v.text}
                        </span>
                        {v.unit && <span className="text-xs text-muted-foreground">{v.unit}</span>}
                        {v.leads && (
                          <>
                            <CheckIcon className="h-3.5 w-3.5 self-center text-foreground" aria-hidden />
                            <span className="sr-only">{t('compareVerdictAhead')}</span>
                          </>
                        )}
                      </p>
                    </div>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-col gap-3 border-t border-border/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-xs text-muted-foreground">{t('compareVerdictFootnote')}</p>
            {/* Pro never sees the button: their explanation is already on its way below. */}
            {showButton && (
              <div className="flex shrink-0 items-center gap-3">
                <span className="hidden text-xs text-muted-foreground md:inline">{t('compareExplainPrompt')}</span>
                <Button size="sm" onClick={runExplain} disabled={generating} className="shrink-0 rounded-full animate-ai-pill-shine">
                  <WhyTodayIcon className={cn('mr-2 h-4 w-4', generating && 'animate-pulse')} aria-hidden />
                  {generating ? t('compareGeneratingButton') : t('compareExplainDifferencesButton')}
                </Button>
              </div>
            )}
          </div>
          {generating && !explainText && (
            <div className="space-y-2 border-t border-border/60 px-5 py-4 sm:px-6" role="status">
              <span className="sr-only">{t('compareGeneratingButton')}</span>
              {['w-full', 'w-11/12', 'w-4/5'].map((w) => <div key={w} aria-hidden className={cn('h-3.5 animate-shimmer rounded', w)} />)}
            </div>
          )}
          {explainError && !generating && (
            <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/60 px-5 py-3 text-sm text-destructive sm:px-6">
              <p>{explainError}</p>
              <button type="button" onClick={runExplain} className="rounded font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {t('compareExplainRetry')}
              </button>
            </div>
          )}
          {explainText && (
            <InkReveal>
              <div className="border-t border-border/60 px-5 py-4 text-sm leading-relaxed text-foreground sm:px-6">
                <InkBullets
                  bullets={explainText.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)}
                  bulletClassName={(i) => (i > 0 ? 'mt-3' : undefined)}
                />
              </div>
            </InkReveal>
          )}
        </section>
      )}

      {/* The companies: what each one actually does, then a way into its full page. */}
      <section aria-labelledby="compare-companies" className="mt-12">
        <h2 id="compare-companies" className="mb-4 text-lg font-semibold text-foreground">{t('compareCompaniesHeading')}</h2>
        <CompanyCards companies={companies} />
      </section>

      {/* The numbers behind it. The metric column stays pinned while the companies scroll sideways on a phone. */}
      <section aria-labelledby="compare-numbers" className="mt-12">
        <h2 id="compare-numbers" className="text-lg font-semibold text-foreground">{t('compareNumbersHeading')}</h2>
        <p className="mt-1 mb-4 text-sm text-muted-foreground">{t('compareKeyMetricsPeriodNote')}</p>
        <NumbersTable companies={companies} />
      </section>

      {/* Year by year, straight from the annual reports. */}
      {years.length > 0 && (
        <section aria-labelledby="compare-history" className="mt-12">
          <h2 id="compare-history" className="mb-4 text-lg font-semibold text-foreground">{t('compareHistoryHeading')}</h2>
          <HistoryTable companies={companies} />
        </section>
      )}

      {/* Where next: other head-to-heads with either company, and the open-ended tool. */}
      <nav aria-labelledby={related.length > 0 ? 'compare-related' : undefined} className="mt-12">
        {related.length > 0 && (
          <>
            <h2 id="compare-related" className="mb-3 text-lg font-semibold text-foreground">{t('compareRelatedHeading')}</h2>
            <ul className="flex flex-wrap gap-2">
              {related.map(([a, b]) => (
                <li key={`${a}-${b}`}>
                  <Link
                    href={`/tools/compare/${pairSlug(a, b)}`}
                    className="inline-flex min-h-11 items-center rounded-md border border-border/60 bg-card px-3 font-mono text-sm text-foreground transition-colors hover:border-border hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {t('comparePairLink', { a, b })}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
        <Link
          href="/tools/compare"
          className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded text-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t('compareOtherCompanies')}
          <ArrowRightIcon className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </nav>

      <AiPaywallDialog
        open={paywallQuota !== null}
        onOpenChange={(open) => { if (!open) closePaywall(); }}
        featureName={t('compareExplainFeatureName')}
        preview="Ask Bull"
        quota={paywallQuota ?? undefined}
      />
    </article>
  );
}
