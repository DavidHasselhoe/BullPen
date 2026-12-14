'use client';

import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ProBadge } from '@/components/billing/ProBadge';
import { PortfolioRiskAnalysis, type RiskView } from '@/components/holdings/PortfolioRiskAnalysis';
import { AnalysisHistory } from '@/components/holdings/risk-analysis/AnalysisHistory';
import { levelTier } from '@/components/holdings/risk-analysis/colors';
import type { HoldingWithPrice } from '@/components/holdings/types';
import { Skeleton } from '@/components/ui/skeleton';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { cn } from '@/lib/utils';
import { outlineButton, solidButton } from './PositionRow';
import { textLink, UpCard } from './UpCard';

const TONE = { risk: 'text-(--loss-text)', caution: 'text-(--neutral-text)', info: 'text-foreground', neutral: 'text-foreground' };

/**
 * The latest check as a dated summary, never as if it described today's
 * holdings. PortfolioRiskAnalysis still does the work (running, resuming,
 * restoring, the paywall); this only draws it.
 */
export function RiskCard({ holdings, currency, isLoading }: { holdings: HoldingWithPrice[]; currency: string; isLoading: boolean }) {
  return <PortfolioRiskAnalysis holdings={holdings} currency={currency}>{(view) => <Risk holdings={holdings} isLoading={isLoading} {...view} />}</PortfolioRiskAnalysis>;
}

function Risk({ holdings, isLoading, state, history, historyLoading, historyFailed, deleteFailed, errorMessage, progress, result, analyze, restore, remove, close }: RiskView & { holdings: HoldingWithPrice[]; isLoading: boolean }) {
  const { t } = useTranslation('holdings');
  const locale = useIntlLocale();
  const pastId = useId();
  const [pastOpen, setPastOpen] = useState(false);
  const [opening, setOpening] = useState(false);
  const [openFailed, setOpenFailed] = useState(false);

  const openSaved = async (id: string) => {
    setOpening(true);
    setOpenFailed(!(await restore(id).catch(() => false)));
    setOpening(false);
  };

  const latest = history[0];
  const run = (label: string) => (
    // Without amounts in the reader's currency, a check would score the wrong weights.
    <button type="button" onClick={analyze} disabled={isLoading} className={cn(solidButton, 'hn-ai disabled:opacity-50 max-sm:flex-1')}>{t(label)}</button>
  );
  const title = t('nextRiskTitle');
  const alerts = (
    <>
      {openFailed && <p role="alert" className="mt-3 text-[13px] text-destructive">{t('nextRiskOpenFailed')}</p>}
      {deleteFailed && <p role="alert" className="mt-3 text-[13px] text-destructive">{t('nextRiskDeleteFailed')}</p>}
    </>
  );

  if (state === 'loading') {
    return <UpCard title={title} beside={<ProBadge />} className="lg:col-span-full">{progress}</UpCard>;
  }
  if (state === 'loaded') {
    return (
      <UpCard
        title={title}
        beside={<ProBadge />}
        className="lg:col-span-full"
        action={<button type="button" onClick={close} className={textLink}>{t('nextRiskClose')}</button>}
      >
        <div className="mt-5">{result}</div>
        {alerts}
        <div className="mt-5 flex">{run('nextRiskRunNew')}</div>
      </UpCard>
    );
  }

  return (
    <UpCard title={title} beside={<ProBadge />} className="lg:col-span-full">
      <div className="mt-2.5 flex flex-wrap items-center gap-x-7 gap-y-4">
        <div className="min-w-0 flex-1 basis-80">
          {state === 'error' ? (
            <p role="alert" className="text-sm text-destructive">{errorMessage || t('riskAnalysisGenericError')}</p>
          ) : historyLoading ? (
            <div aria-busy className="space-y-2"><Skeleton className="h-9 w-56 max-w-full" /><Skeleton className="h-4 w-80 max-w-full" /></div>
          ) : latest ? (
            <>
              <p className="flex flex-wrap items-baseline gap-x-3">
                <span className={cn('font-mono text-[34px] font-semibold leading-tight tracking-[-0.03em] tabular-nums', TONE[levelTier(latest.riskLevel)])}>{latest.overallRiskScore}</span>
                <span className="text-[15px] font-semibold">{t(`nextRiskLevel_${latest.riskLevel.replace(/ /g, '')}`, { defaultValue: latest.riskLevel })}</span>
                <span className="text-[13px] text-muted-foreground">
                  {t('nextRiskLast', { date: new Date(latest.createdAt).toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' }) })}
                </span>
              </p>
              <p className="mt-1 text-[13px] text-(--body)">
                {latest.holdingsCount != null && latest.holdingsCount !== holdings.length
                  ? t('nextRiskChanged', { then: latest.holdingsCount, now: holdings.length })
                  : t('nextRiskScale')}
              </p>
            </>
          ) : (
            <>
              <p className="text-sm text-(--body)"><TopThree holdings={holdings} />{t('nextRiskFirst')}</p>
              {historyFailed && <p role="alert" className="mt-2 text-[13px] text-destructive">{t('nextRiskHistoryFailed')}</p>}
            </>
          )}
        </div>
        {!historyLoading && (
          <div className="flex gap-2 max-sm:w-full">
            {latest && state !== 'error' && (
              <button type="button" onClick={() => openSaved(latest.id)} disabled={opening} className={cn(outlineButton, 'disabled:opacity-50 max-sm:flex-1')}>{t('riskLatestView')}</button>
            )}
            {run(state === 'error' ? 'riskAnalysisTryAgain' : latest ? 'nextRiskRunNew' : 'nextRiskRun')}
          </div>
        )}
      </div>
      {alerts}

      {history.length > 0 && (
        <>
          <button type="button" aria-expanded={pastOpen} aria-controls={pastId} onClick={() => setPastOpen(!pastOpen)} className={`${textLink} mt-3`}>
            {t('nextRiskPast')} (<span className="tabular-nums">{history.length}</span>)
          </button>
          <div id={pastId} hidden={!pastOpen} className="hn-pop mt-3">
            <AnalysisHistory items={history} onRestore={openSaved} onDelete={remove} />
          </div>
        </>
      )}
    </UpCard>
  );
}

/** Before the first check, the one risk the page can already see: how much rides on the three biggest. */
function TopThree({ holdings }: { holdings: HoldingWithPrice[] }) {
  const { t } = useTranslation('holdings');
  const values = holdings.flatMap((h) => h.marketValue ?? []).sort((a, b) => b - a);
  if (values.length < 5) return null;
  const sum = (v: number[]) => v.reduce((s, x) => s + x, 0);
  return <>{t('nextRiskTopThree', { pct: Math.round((sum(values.slice(0, 3)) / sum(values)) * 100) })} </>;
}
