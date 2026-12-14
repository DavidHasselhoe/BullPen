'use client';

import { Suspense, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { HoldingWithPrice } from '@/components/holdings/types';
import type { CurrencyCode } from '@/lib/currency/currency-conversion';
import type { DailyPerformanceDay } from '@/lib/holdings/daily-performance';
import { DividendsCard } from './DividendsCard';
import { HealthCard } from './HealthCard';
import { MixCard } from './MixCard';
import { RiskCard } from './RiskCard';
import { ThisWeekCard } from './ThisWeekCard';

interface Props {
  holdings: HoldingWithPrice[];
  currency: CurrencyCode;
  fxRate: number;
  cashValue: number;
  roundNumbers: boolean;
  isLoading: boolean;
  liveToday: DailyPerformanceDay | null;
}

/** "Your portfolio, up close": five calm cards, each with one plain sentence, the details on a click. */
export function UpClose({ holdings, currency, fxRate, cashValue, roundNumbers, isLoading, liveToday }: Props) {
  const { t } = useTranslation('holdings');
  const symbols = useMemo(() => holdings.map((h) => h.symbol), [holdings]);

  return (
    <section aria-labelledby="up-close-title">
      <h2 id="up-close-title" className="font-(family-name:--font-display) text-2xl font-medium leading-[1.1] tracking-[-0.025em] sm:text-[30px] dark:font-semibold">{t('nextUpTitle')}</h2>
      <p className="mt-1.5 text-pretty text-sm text-muted-foreground">{t('nextUpSub')}</p>
      {/* Dividends and Health can have nothing to show. Then the card left alone on its row takes the whole row. */}
      <div className="mt-4 grid gap-3 sm:mt-5 sm:gap-4 lg:grid-cols-2 lg:[&>:nth-last-child(2):nth-child(odd)]:col-span-full">
        <ThisWeekCard holdings={holdings} currency={currency} fxRate={fxRate} roundNumbers={roundNumbers} isLoading={isLoading} liveToday={liveToday} />
        <DividendsCard symbols={symbols} />
        <HealthCard holdings={holdings} isLoading={isLoading} />
        <MixCard holdings={holdings} cashValue={cashValue} isLoading={isLoading} />
        {/* It reads ?riskAnalysisId= from the address. */}
        <Suspense fallback={<div className="hn-card h-40 lg:col-span-full" />}>
          <RiskCard holdings={holdings} currency={currency} isLoading={isLoading} />
        </Suspense>
      </div>
    </section>
  );
}
