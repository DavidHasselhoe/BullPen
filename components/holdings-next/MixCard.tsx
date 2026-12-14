'use client';

import { useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { CASH_SECTOR } from '@/components/holdings/HoldingsPieChart';
import type { HoldingWithPrice } from '@/components/holdings/types';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { holdingName } from './format';
import { Info, UpCard } from './UpCard';

interface Bucket { key: string; pct: number; holdings: { symbol: string; name: string; pct: number }[] }

/** HoldingsPieChart's buckets, without its abbreviations ("Cons. Disc."): the names have room here. */
const bucketOf = (h: HoldingWithPrice) =>
  h.asset_type === 'crypto' ? 'Crypto' : h.asset_type === 'commodity' ? 'Commodities' : h.sector ?? (h.asset_type === 'etf' ? 'ETF' : 'Other');

/** From ink down to a pale grey. The list is in the same order, so a shade never has to be matched by eye. */
const shade = (i: number, n: number) => `color-mix(in oklab, var(--foreground) ${Math.round(100 - (n > 1 ? i / (n - 1) : 0) * 86)}%, var(--card))`;

/** Where the money sits, as one bar. A name opens the holdings behind it. */
export function MixCard({ holdings, cashValue, isLoading }: { holdings: HoldingWithPrice[]; cashValue: number; isLoading: boolean }) {
  const { t } = useTranslation('holdings');
  const [lit, setLit] = useState<string | null>(null);

  const buckets = useMemo((): Bucket[] => {
    const priced = holdings.filter((h) => h.marketValue);
    const total = priced.reduce((s, h) => s + h.marketValue!, cashValue);
    const map = new Map<string, Bucket>(cashValue > 0 ? [[CASH_SECTOR, { key: CASH_SECTOR, pct: (cashValue / total) * 100, holdings: [] }]] : []);
    for (const h of priced) {
      const key = bucketOf(h);
      const b = map.get(key) ?? { key, pct: 0, holdings: [] };
      const pct = (h.marketValue! / total) * 100;
      map.set(key, { key, pct: b.pct + pct, holdings: [...b.holdings, { symbol: h.symbol, name: holdingName(h), pct }] });
    }
    return [...map.values()].sort((a, b) => b.pct - a.pct).map((b) => ({ ...b, holdings: b.holdings.sort((x, y) => y.pct - x.pct) }));
  }, [holdings, cashValue]);

  const title = t('nextMixTitle');
  if (isLoading) {
    return (
      <UpCard title={title}>
        <div aria-busy>
          <Skeleton className="mt-3 h-4 w-64 max-w-full" />
          <Skeleton className="mt-4 h-2.5 w-full rounded-full" />
          <div className="mt-4 grid grid-cols-2 gap-x-5 gap-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-4 w-full" />)}</div>
        </div>
      </UpCard>
    );
  }
  if (buckets.length === 0) return null;

  const nameOf = (key: string) => t(`nextSector_${key.replace(/ /g, '')}`, { defaultValue: key });
  const top = buckets[0];
  return (
    <UpCard title={title} beside={<Info label={title}>{t('nextMixTip')}</Info>}>
      <p className="mt-2.5 text-sm text-(--body)">
        <Trans
          t={t}
          i18nKey={buckets.length === 1 ? 'nextMixAll' : top.pct > 50 ? 'nextMixMost' : 'nextMixBiggest'}
          values={{ name: nameOf(top.key), pct: `${top.pct.toFixed(1)}%` }}
          components={{ b: <span className="font-semibold text-foreground" /> }}
        />
      </p>

      {/* The list below says the same in words. */}
      <div aria-hidden className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-[5px]">
        {buckets.map((b, i) => (
          <span
            key={b.key}
            className={cn('min-w-[2px] transition-opacity', lit && lit !== b.key && 'opacity-25')}
            style={{ flexGrow: b.pct, flexBasis: 0, backgroundColor: shade(i, buckets.length) }}
          />
        ))}
      </div>

      <ul className="mt-3.5 grid grid-cols-2 gap-x-5 max-[400px]:grid-cols-1">
        {buckets.map((b, i) => {
          const row = (
            <>
              <span aria-hidden className="h-2 w-2 shrink-0 rounded-[2px] ring-1 ring-inset ring-border" style={{ backgroundColor: shade(i, buckets.length) }} />
              <span className="min-w-0 flex-1 text-left text-(--body) decoration-muted-foreground/50 underline-offset-[3px] group-hover:underline">{nameOf(b.key)}</span>{' '}
              <span className="font-mono tabular-nums">{b.pct.toFixed(1)}%</span>
            </>
          );
          const line = 'flex w-full items-center gap-2 py-1 text-[13px] pointer-coarse:py-2.5 max-sm:py-2.5';
          return (
            <li key={b.key} onMouseEnter={() => setLit(b.key)} onMouseLeave={() => setLit(null)}>
              {b.holdings.length === 0 ? (
                <span className={line}>{row}</span>
              ) : (
                <Popover>
                  <PopoverTrigger className={cn(line, 'group')}>{row}</PopoverTrigger>
                  <PopoverContent align="start" collisionPadding={16} className="max-h-(--radix-popover-content-available-height) w-64 overflow-y-auto p-3 text-xs">
                    <p className="text-muted-foreground">{t('nextMixYours', { name: nameOf(b.key) })}</p>
                    <ul className="mt-2 space-y-1.5">
                      {b.holdings.map((h) => (
                        <li key={h.symbol} className="flex justify-between gap-3">
                          <span className="min-w-0">{h.name}</span>{' '}
                          <span className="font-mono tabular-nums text-muted-foreground">{h.pct.toFixed(1)}%</span>
                        </li>
                      ))}
                    </ul>
                  </PopoverContent>
                </Popover>
              )}
            </li>
          );
        })}
      </ul>
    </UpCard>
  );
}
