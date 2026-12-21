'use client';

// The Deep Dive's front page (direction A from the Tools board, 2026-12-21):
// one sentence to finish, then the reports you already have.

import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { secondaryButton } from '@/components/academy-next/shared';
import type { SavedDivePreview } from '@/app/api/ai/deep-dive/route';
import { QuotaIndicator } from '@/components/billing/QuotaIndicator';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { STANCE_STYLE } from '@/components/deep-dive/VerdictBar';
import { useSavedDives } from '@/components/deep-dive/useSavedDives';
import { ClampedText } from '@/components/ui/ClampedText';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/use-auth';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { displayCompanyName } from '@/lib/market-data/company-name';
import { cn } from '@/lib/utils';
import { RowDelete, ToolFrame, sectionTitle } from '../parts';
import { AskSentence, reportHref } from './AskSentence';

const POPULAR = [
  { ticker: 'NVDA', name: 'NVIDIA' },
  { ticker: 'AAPL', name: 'Apple' },
  { ticker: 'MSFT', name: 'Microsoft' },
  { ticker: 'TSLA', name: 'Tesla' },
  { ticker: 'AMZN', name: 'Amazon' },
  { ticker: 'GOOGL', name: 'Alphabet' },
];

export function DeepDiveListNext() {
  const { t } = useTranslation('tools');
  return (
    <ToolFrame title={t('deepDiveTitle')}>
      <AskSentence />
      <p className="hn-headline mt-7 max-w-[880px] text-balance sm:mt-10">{t('ddNextHeadline')}</p>
      <p className="mt-4 max-w-[62ch] text-pretty text-[15px] leading-[1.55] text-(--body) sm:text-base">{t('ddNextSub')}</p>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <span className="mr-1 text-[13px] text-muted-foreground">{t('deepDivePopularLabel')}</span>
        {POPULAR.map((c) => (
          <Link
            key={c.ticker}
            href={reportHref(c.ticker)}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card pl-2 pr-3.5 text-sm font-medium transition-colors hover:border-muted-foreground"
          >
            <CompanyLogo size={24} ticker={c.ticker} name={c.name} className="shrink-0" />
            {c.name}
          </Link>
        ))}
      </div>
      <div className="mt-5"><QuotaIndicator feature="deep_dive" unit={{ singular: 'deep dive', plural: 'deep dives' }} /></div>

      <Saved />
    </ToolFrame>
  );
}

function Saved() {
  const { t } = useTranslation('tools');
  const { isAuthenticated } = useAuth();
  const { dives, isLoading, failed, refetch, remove, removeFailedId } = useSavedDives({ enabled: isAuthenticated });
  if (!isAuthenticated) return null;

  return (
    <section aria-labelledby="dd-saved" className="mt-10 sm:mt-14">
      <h2 id="dd-saved" className={sectionTitle}>{t('deepDiveYourDives')}</h2>
      {isLoading ? (
        <div className="space-y-3 border-t border-border pt-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}</div>
      ) : failed ? (
        <div role="alert" className="border-t border-border pt-4">
          <p className="text-[15px] text-(--body)">{t('ddNextListFailed')}</p>
          <button type="button" onClick={() => void refetch()} className={cn(secondaryButton, 'mt-3')}>{t('tryAgainButton')}</button>
        </div>
      ) : dives.length === 0 ? (
        <p className="border-t border-border pt-4 text-[15px] text-(--body)">{t('ddNextListEmpty')}</p>
      ) : (
        <ul className="border-t border-border">
          {dives.map((d) => <Row key={d.id} dive={d} failed={removeFailedId === d.id} onDelete={() => remove(d.id)} />)}
        </ul>
      )}
    </section>
  );
}

function Row({ dive: d, failed, onDelete }: { dive: SavedDivePreview; failed: boolean; onDelete: () => void }) {
  const { t } = useTranslation('tools');
  const locale = useIntlLocale();
  const name = displayCompanyName(d.companyName ?? d.symbol, d.symbol);
  return (
    // The company's link covers the whole row; Show more and the bin sit above it.
    <li className="group relative flex items-start gap-3.5 border-b border-border py-4 sm:gap-4">
      <CompanyLogo size={36} ticker={d.symbol} name={name} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2.5 text-[13px] text-muted-foreground">
          <Link href={`/tools/deep-dive/${d.symbol}`} className="text-base font-medium text-foreground underline-offset-4 after:absolute after:inset-0 group-hover:underline sm:text-[17px]">{name}</Link>
          <span>
            {d.stance && <>{t(STANCE_STYLE[d.stance].key)}{', '}</>}
            <time dateTime={d.createdAt}>{new Date(d.createdAt).toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' })}</time>
          </span>
        </p>
        {d.headline && <ClampedText className="mt-1 text-[15px] leading-[1.5] text-(--body)" toggleClassName="relative z-10">{d.headline}</ClampedText>}
        {failed && <p role="alert" className="mt-1.5 text-[13px] text-destructive">{t('deepDiveDeleteFailed')}</p>}
      </div>
      <div className="relative z-10 shrink-0"><RowDelete label={t('deepDiveDeleteAriaLabel', { symbol: d.symbol })} onDelete={onDelete} /></div>
    </li>
  );
}
