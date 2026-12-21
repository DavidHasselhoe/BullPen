'use client';

import Link from 'next/link';
import { useQueries } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { secondaryButton } from '@/components/academy-next/shared';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { ArrowRightIcon } from '@/components/icons/arrow';
import { CheckIcon } from '@/components/icons/check';
import { Skeleton } from '@/components/ui/skeleton';
import { useRecentlyCompared } from '@/hooks/use-recently-compared';
import type { CompareCompany } from '@/lib/compare/fetch-compare-company';
import { compareHref } from '@/lib/compare/popular-pairs';
import { cn } from '@/lib/utils';
import { ToolFrame } from '../parts';
import { CompareResultsNext } from './CompareResultsNext';
import { CompareSentence, MIN_COMPANIES, type Picked } from './CompareSentence';

/** Same industry, household names, clear contrasts. Each has its own page. */
const POPULAR: Picked[][] = [
  [{ ticker: 'KO', name: 'Coca-Cola' }, { ticker: 'PEP', name: 'PepsiCo' }],
  [{ ticker: 'AAPL', name: 'Apple' }, { ticker: 'MSFT', name: 'Microsoft' }],
  [{ ticker: 'V', name: 'Visa' }, { ticker: 'MA', name: 'Mastercard' }],
  [{ ticker: 'NVDA', name: 'Nvidia' }, { ticker: 'AMD', name: 'AMD' }],
  [{ ticker: 'HD', name: 'Home Depot' }, { ticker: 'LOW', name: "Lowe's" }],
];

/** /tools/compare: the picker with fewer than two companies in the address, the answer with two to five. */
export function CompareToolNext({ picked }: { picked: Picked[] }) {
  return picked.length < MIN_COMPANIES ? <Picker picked={picked} /> : <Loaded picked={picked} />;
}

function Picker({ picked }: { picked: Picked[] }) {
  const { t } = useTranslation('tools');
  const { items: recent } = useRecentlyCompared();
  return (
    <ToolFrame title={t('compareTitle')}>
      <CompareSentence companies={picked} />
      <p className="hn-headline mt-7 max-w-[880px] text-balance sm:mt-10">{t('cmpNextPickHeadline')}</p>
      <p className="mt-4 max-w-[60ch] text-pretty text-[15px] leading-[1.55] text-(--body) sm:text-base">{t('cmpNextPickSub')}</p>
      {/* A comparison to look at first: an empty picker says little about what a good one looks like. */}
      <PairList id="cmp-popular" title={t('comparePopularTitle')} pairs={POPULAR} />
      {recent.length > 0 && <PairList id="cmp-recent" title={t('compareRecentlyCompared')} pairs={recent.map((r) => r.companies)} />}
    </ToolFrame>
  );
}

function PairList({ id, title, pairs }: { id: string; title: string; pairs: Picked[][] }) {
  return (
    <section aria-labelledby={id} className="mt-10 sm:mt-14">
      <h2 id={id} className="pb-3 font-(family-name:--font-display) text-2xl font-medium tracking-[-0.015em] sm:text-[28px]">{title}</h2>
      <ul className="border-t border-border">
        {pairs.map((pair) => (
          <li key={pair.map((c) => c.ticker).join()} className="border-b border-border">
            <Link href={compareHref(pair.map((c) => c.ticker))} className="group flex min-h-16 items-center gap-3.5 rounded-lg py-3">
              <span className="flex shrink-0 -space-x-2" aria-hidden>
                {pair.map((c) => (
                  <CompanyLogo key={c.ticker} name={c.name} ticker={c.ticker} logoUrl={c.logo_url ?? null} size={30} className="rounded-full ring-2 ring-background" />
                ))}
              </span>
              <span className="min-w-0 flex-1 text-pretty text-base font-medium sm:text-[17px]">{pair.map((c) => c.name).join(' vs ')}</span>
              <ArrowRightIcon className="h-4 w-4 shrink-0 text-muted-foreground transition-[transform,color] duration-200 group-hover:translate-x-0.5 group-hover:text-foreground motion-reduce:transition-none" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Loaded({ picked }: { picked: Picked[] }) {
  const { t } = useTranslation('tools');
  // One request per company, so the wait can say which ones are in. Same keys as the old page.
  const queries = useQueries({
    queries: picked.map(({ ticker }) => ({
      queryKey: ['compare-company', ticker],
      queryFn: async (): Promise<CompareCompany | null> => {
        const res = await fetch(`/api/compare/company?ticker=${encodeURIComponent(ticker)}`);
        const json = await res.json();
        if (!json.success) throw new Error(json.error || 'Failed to fetch');
        return json.company as CompareCompany | null;
      },
      staleTime: 5 * 60_000,
    })),
  });
  const companies = queries.map((q) => q.data).filter((c): c is CompareCompany => c != null);
  const missing = picked.filter((p) => !companies.some((c) => c.ticker === p.ticker));
  const title = picked.map((p) => p.name).join(' vs ');

  if (queries.some((q) => q.isLoading)) {
    return (
      <ToolFrame title={title}>
        <CompareSentence companies={picked} />
        <div className="hn-headline mt-7 sm:mt-10" aria-hidden><Skeleton className="max-w-[12em] rounded-lg">&nbsp;<br />&nbsp;</Skeleton></div>
        <div role="status" className="mt-6">
          <p className="text-[15px] text-(--body)">{t('cmpNextReading')}</p>
          <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
            {picked.map((p, i) => (
              <li key={p.ticker} className="flex items-center gap-1.5">
                {queries[i].isLoading
                  ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-border border-t-foreground motion-reduce:animate-none" aria-hidden />
                  : <CheckIcon className="h-3.5 w-3.5 text-foreground" aria-hidden />}
                {p.name}
              </li>
            ))}
          </ul>
          <p className="mt-2.5 text-xs text-muted-foreground">{t('cmpNextReadingWait')}</p>
        </div>
        <Skeleton className="mt-9 h-[420px] w-full rounded-[20px] sm:mt-11" />
      </ToolFrame>
    );
  }

  if (companies.length < MIN_COMPANIES) {
    // Busy means try again shortly; plan_restricted means our data provider has no history for it.
    const code = (queries.find((q) => q.error)?.error as Error | undefined)?.message;
    const message =
      code === 'rate_limited' ? t('compareErrorRateLimited')
      : code === 'plan_restricted' ? t('compareErrorPlanRestricted')
      : t('cmpNextMissing', { names: missing.map((p) => p.name).join(', ') });
    return (
      <ToolFrame title={title}>
        <CompareSentence companies={picked} />
        <div role="alert" className="mt-7 sm:mt-10">
          <p className="hn-headline max-w-[880px] text-balance">{t('cmpNextFailed')}</p>
          <p className="mt-4 max-w-[60ch] text-[15px] text-(--body) sm:text-base">{message}</p>
        </div>
        <button type="button" onClick={() => queries.forEach((q) => void q.refetch())} className={cn(secondaryButton, 'mt-5')}>{t('tryAgainButton')}</button>
      </ToolFrame>
    );
  }

  return <CompareResultsNext companies={companies} missing={missing} />;
}
