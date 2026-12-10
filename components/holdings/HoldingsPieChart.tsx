'use client';

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { AllocationIcon } from '@/components/icons/allocation';
import { ALLOCATION_COLORS } from '@/lib/charts/allocation-colors';
import type { HoldingWithPrice } from './types';
import type { CurrencyCode } from '@/lib/currency/currency-conversion';

interface HoldingsPieChartProps {
  holdings: HoldingWithPrice[];
  currency?: CurrencyCode;
  onSectorHover?: (sector: string | null) => void;
  isLoading?: boolean;
  /** Manually entered cash in the display currency, its own allocation bucket. */
  cashValue?: number;
}

/** Allocation bucket for manually entered cash; the table's cash row highlights on it. */
export const CASH_SECTOR = 'Cash';

function shortenSector(sector: string): string {
  return sector
    .replace('Consumer Discretionary', 'Cons. Disc.')
    .replace('Consumer Staples', 'Cons. Staples')
    .replace('Communication Services', 'Comm. Services')
    .replace('Information Technology', 'Tech');
}

/** Canonical sector label for a holding — must match what the pie chart buckets use. */
export function getSectorLabel(h: Pick<HoldingWithPrice, 'asset_type' | 'sector'>): string {
  if (h.asset_type === 'crypto') return 'Crypto';
  if (h.asset_type === 'commodity') return 'Commodities';
  if (h.asset_type === 'etf') return shortenSector(h.sector ?? 'ETF');
  return shortenSector(h.sector ?? 'Other');
}

export function HoldingsPieChart({ holdings, onSectorHover, isLoading, cashValue = 0 }: HoldingsPieChartProps) {
  const { t } = useTranslation('holdings');
  const sectors = useMemo(() => {
    const totalValue = holdings.reduce((sum, h) => sum + (h.marketValue ?? 0), cashValue);
    if (totalValue === 0) return [];

    const buckets: Record<string, number> = cashValue > 0 ? { [CASH_SECTOR]: cashValue } : {};
    for (const h of holdings) {
      if (!h.marketValue) continue;
      const label = getSectorLabel(h);
      buckets[label] = (buckets[label] ?? 0) + h.marketValue;
    }

    return Object.entries(buckets)
      .map(([name, value]) => ({ name, allocation: (value / totalValue) * 100 }))
      .sort((a, b) => b.allocation - a.allocation);
  }, [holdings, cashValue]);

  if (isLoading) {
    return (
      <Card className="border-border/50 h-full">
        <CardHeader className="pb-3">
          <CardTitle role="heading" aria-level={2} className="flex items-center gap-2 text-base font-semibold">
            <AllocationIcon className="h-4 w-4 text-muted-foreground" />
            {t('holdingsPieChartTitle')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {[80, 60, 45, 35, 25].map((w, i) => (
              <div key={i}>
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2.5">
                    <Skeleton className="h-2 w-2 rounded-full" />
                    <Skeleton className="h-3.5" style={{ width: `${w}px` }} />
                  </div>
                  <Skeleton className="h-3.5 w-8" />
                </div>
                <Skeleton className="h-1.5 w-full rounded-full" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  if (sectors.length === 0) return null;

  return (
    <Card className="border-border/50 h-full">
      <CardHeader className="pb-3">
        <CardTitle role="heading" aria-level={2} className="flex items-center gap-2 text-base font-semibold">
          <AllocationIcon className="h-4 w-4 text-muted-foreground" />
          {t('holdingsPieChartTitle')}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {sectors.map((sector, i) => (
            <div
              key={sector.name}
              onMouseEnter={() => onSectorHover?.(sector.name)}
              onMouseLeave={() => onSectorHover?.(null)}
              className="cursor-default"
            >
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: ALLOCATION_COLORS[i % ALLOCATION_COLORS.length] }}
                  />
                  <span className="text-sm text-foreground/85 truncate">{sector.name === CASH_SECTOR ? t('holdingsCash') : sector.name}</span>
                </div>
                <span className="text-sm font-semibold tabular-nums text-foreground shrink-0 ml-3">
                  {sector.allocation.toFixed(1)}%
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-muted/60 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{
                    width: `${sector.allocation}%`,
                    backgroundColor: ALLOCATION_COLORS[i % ALLOCATION_COLORS.length],
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
