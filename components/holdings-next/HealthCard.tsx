'use client';

import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { TickerHealth } from '@/app/api/holdings/health-summary/route';
import { HealthBloom } from '@/components/finance/HealthBloom';
import { GRADE_THRESHOLDS } from '@/components/holdings/PortfolioHealthCard';
import type { HoldingWithPrice } from '@/components/holdings/types';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { getGlossaryEntry } from '@/lib/finance/glossary';
import { healthCategoryLabel, type CategoryScore } from '@/lib/finance/health-score';
import { computePortfolioHealth, getCategoryContributors } from '@/lib/finance/portfolio-health';
import { Info, textLink, UpCard } from './UpCard';

const ratio = (c: CategoryScore) => (c.max > 0 ? c.score / c.max : 0);
/** The same cut-offs as health-colors.ts, in this page's own greens and reds. */
const band = (r: number) => (r >= 0.7 ? 'var(--gain)' : r >= 0.45 ? 'var(--neutral)' : 'var(--loss)');

/** The five checks in one line. Names open a sentence, so no language has to lowercase them. */
export function healthSummary(categories: CategoryScore[], name: (c: CategoryScore) => string, t: TFunction<'holdings'>): string {
  const known = categories.filter((c) => c.dataAvailable !== false).sort((a, b) => ratio(a) - ratio(b));
  const weak = known.filter((c) => ratio(c) < 0.7);
  if (known.length < 2) return '';
  if (weak.length === 0) return t('nextHealthAllStrong');
  if (weak.length === 1) return t('nextHealthOneWeak', { name: name(weak[0]) });
  return t('nextHealthMixed', { best: name(known[known.length - 1]), worst: name(known[0]) });
}

export function HealthCard({ holdings, isLoading }: { holdings: HoldingWithPrice[]; isLoading: boolean }) {
  const { t } = useTranslation('holdings');
  const [open, setOpen] = useState(false);
  const listId = useId();
  const symbols = holdings.map((h) => h.symbol);

  const { data, isPending, isError, refetch, isFetching } = useQuery({
    queryKey: ['portfolio-health', symbols],
    queryFn: async (): Promise<{ success: boolean; data: Record<string, TickerHealth> }> => {
      const res = await fetch('/api/holdings/health-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbols }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? 'failed');
      return json;
    },
    enabled: symbols.length > 0,
    staleTime: 60 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const title = t('nextHealthTitle');
  if (isError) {
    return (
      <UpCard title={title}>
        <p role="alert" className="mt-2.5 text-sm text-(--body)">
          {t('nextHealthFailed')}{' '}
          <button type="button" onClick={() => refetch()} disabled={isFetching} className={textLink}>{t('insightRetry')}</button>
        </p>
      </UpCard>
    );
  }
  if (isLoading || isPending) {
    return (
      <UpCard title={title}>
        <div className="mt-3.5 flex items-center gap-5" aria-busy>
          <Skeleton className="h-24 w-24 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2.5"><Skeleton className="h-7 w-48 max-w-full" /><Skeleton className="h-4 w-full max-w-72" /></div>
        </div>
      </UpCard>
    );
  }

  const bySymbol = new Map(Object.entries(data.data));
  const positions = holdings.map((h) => ({ symbol: h.symbol, marketValue: h.marketValue }));
  const health = computePortfolioHealth(positions, bySymbol);
  // Crypto, most funds and small companies have no score. With nothing scored there is nothing to say.
  if (!health) return null;

  const name = (c: CategoryScore) => t(`nextHealthCat_${c.name.replace(/ /g, '')}`, { defaultValue: healthCategoryLabel(c.name) });
  const coverage =
    health.unscored.length === 0
      ? `${t('portfolioHealthCoverage', { covered: health.coveredCount, total: health.totalCount })}.`
      : t('portfolioHealthCoverageValue', {
          pct: health.coveredValuePct,
          symbols:
            health.unscored.slice(0, 3).join(', ') +
            (health.unscored.length > 3 ? ` ${t('portfolioHealthUnscoredMore', { count: health.unscored.length - 3 })}` : ''),
        });

  return (
    // The risk result links here ("See breakdown").
    <UpCard
      id="portfolio-health"
      title={title}
      beside={
        <Info label={title} className="max-h-(--radix-popover-content-available-height) w-72 space-y-2 overflow-y-auto">
          <p>{t('portfolioHealthExplainIntro')}</p>
          <p>{t('portfolioHealthExplainUnscored')}</p>
          <dl className="grid grid-cols-[auto_auto_1fr] gap-x-3 gap-y-1 border-t border-border pt-2">
            {GRADE_THRESHOLDS.map(({ grade, min, max, labelKey }) => (
              <div key={grade} className="col-span-3 grid grid-cols-subgrid">
                <dt className="font-semibold">{grade}</dt>
                <dd className="tabular-nums text-muted-foreground">{t('nextHealthRange', { min, max })}</dd>
                <dd className="text-muted-foreground">{t(labelKey)}</dd>
              </div>
            ))}
          </dl>
        </Info>
      }
    >
      <div className="mt-3.5 flex items-center gap-4 sm:gap-5">
        {/* Everything in the picture is in the words beside it. */}
        <span aria-hidden className="shrink-0">
          <HealthBloom score={health.score} grade={health.grade} categories={health.categories} size={96} color={band} scoreOnly className="font-mono" />
        </span>
        <div className="min-w-0">
          <p className="font-(family-name:--font-display) text-xl font-medium leading-tight tracking-[-0.02em] tabular-nums lining-nums sm:text-[26px] dark:font-semibold">
            {t('nextHealthScore', { score: health.score, grade: health.grade })}
          </p>
          <p className="mt-1 text-sm text-(--body)">{healthSummary(health.categories, name, t)} {coverage}</p>
        </div>
      </div>

      <button type="button" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)} className={`${textLink} mt-3`}>
        {t(open ? 'nextHealthHide' : 'nextHealthShow')}
      </button>
      <ul id={listId} hidden={!open} className="hn-pop mt-2">
        {health.categories.map((c) => {
          const known = c.dataAvailable !== false;
          const contributors = getCategoryContributors(c.name, positions, bySymbol);
          return (
            <li key={c.name}>
              <Popover>
                <PopoverTrigger className="group w-full py-1.5 text-left">
                  <span className="flex items-baseline justify-between gap-3 text-[13px] text-(--body)">
                    <span className="decoration-muted-foreground/50 underline-offset-[3px] group-hover:underline">{name(c)}</span>{' '}
                    <span className="font-mono tabular-nums">{known ? `${c.score}/${c.max}` : t('nextHealthNoData')}</span>
                  </span>
                  <span aria-hidden className="mt-1.5 block h-[3px] overflow-hidden rounded-full bg-border">
                    {known && <span className="block h-full rounded-full" style={{ width: `${ratio(c) * 100}%`, backgroundColor: band(ratio(c)) }} />}
                  </span>
                </PopoverTrigger>
                <PopoverContent align="start" collisionPadding={16} className="max-h-(--radix-popover-content-available-height) w-72 space-y-2.5 overflow-y-auto p-3 text-xs leading-relaxed">
                  <p>{getGlossaryEntry(healthCategoryLabel(c.name))?.description}</p>
                  {contributors.length === 0 ? (
                    <p className="text-muted-foreground">{t('portfolioHealthDrillInEmpty')}</p>
                  ) : (
                    <ul className="space-y-1 border-t border-border pt-2">
                      {contributors.map((x) => (
                        <li key={x.symbol} className="flex justify-between">
                          <span className="font-mono">{x.symbol}</span>{' '}
                          <span className="font-mono tabular-nums text-muted-foreground">{x.score}/{x.max}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </PopoverContent>
              </Popover>
            </li>
          );
        })}
      </ul>
    </UpCard>
  );
}
