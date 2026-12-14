'use client';

import { useMemo, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { CashIcon } from '@/components/icons/cash';
import { Skeleton } from '@/components/ui/skeleton';
import { useSize } from '@/hooks/use-size';
import type { HoldingWithPrice } from '@/components/holdings/types';
import type { CurrencyCode } from '@/lib/currency/currency-conversion';
import { direction } from '@/lib/holdings/day-move';
import { boxTint, mapBoxes, type MapItem } from '@/lib/holdings/map-boxes';
import { isOpenPosition } from '@/lib/holdings/open-position';
import { cn } from '@/lib/utils';
import { glyph, holdingName, money, signedMoney, signedPct, toneClass } from './format';

/** Font size, and the smallest box area it suits. */
const PCT_SIZES = [[26, 60_000], [19, 25_000], [15, 0], [12, 0]] as const;

/** Every holding as a box: size is its share of the money, colour is what it did today. */
export function TodayMap({ holdings, cashValue, currency, roundNumbers, lastSession, isLoading, active, still }: {
  holdings: HoldingWithPrice[];
  cashValue: number;
  currency: CurrencyCode;
  roundNumbers: boolean;
  lastSession: boolean;
  isLoading: boolean;
  active: boolean;
  /** A later visit of the day that opens on the map: the boxes are simply there. */
  still: boolean;
}) {
  const { t } = useTranslation('holdings');
  const [ref, { w, h }] = useSize();
  const [hovered, setHovered] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const period = lastSession ? 'last' : 'today';

  const boxes = useMemo(() => mapBoxes(holdings, cashValue, w, h), [holdings, cashValue, w, h]);
  const unpriced = holdings.filter((x) => isOpenPosition(x) && !((x.marketValue ?? 0) > 0));

  const name = (i: MapItem<HoldingWithPrice>) =>
    i.kind === 'holding' ? holdingName(i.holding) : i.kind === 'cash' ? t('nextMapCash') : t('nextMapRest', { count: i.count });
  const pctDigits = roundNumbers ? 1 : 2;
  const focus = boxes.find((b) => b.item.id === (hovered ?? picked))?.item;
  const dir = direction(focus?.pct ?? 0, pctDigits);

  return (
    <>
      <div className="flex min-h-10 items-center text-[13px] text-muted-foreground sm:pr-72">
        {!isLoading && boxes.length > 0 && (focus ? (
          <p>
            <span className="font-semibold text-foreground">{name(focus)}</span>{' '}
            {focus.kind === 'cash' ? (
              <><span className="font-medium tabular-nums text-foreground">{money(focus.value, currency, roundNumbers)}</span> {t('nextMapCashReady')}</>
            ) : (
              <>
                {focus.pct !== undefined && (
                  <span className={cn('font-medium tabular-nums', toneClass(dir))}>
                    {glyph(dir)} {signedPct(focus.pct, roundNumbers)}{focus.change !== undefined && ` · ${signedMoney(focus.change, currency, roundNumbers)}`}
                  </span>
                )}{' '}
                {t(focus.pct === undefined ? 'nextMapWorthOnly' : `nextMapWorth_${period}`, { value: money(focus.value, currency, roundNumbers) })}
              </>
            )}
          </p>
        ) : (
          <p><span className="pointer-coarse:hidden">{t(`nextMapHint_${period}`)}</span><span className="hidden pointer-coarse:inline">{t(`nextMapHintTouch_${period}`)}</span></p>
        ))}
      </div>

      <div ref={ref} className={cn('relative -mx-[3px] mt-3.5 min-h-[302px] flex-1 sm:min-h-[330px]', active && 'hn-boxes', still && 'hn-still')}>
        {isLoading && <Skeleton className="absolute inset-0 rounded-xl" />}
        {!isLoading && w > 0 && boxes.length === 0 && (
          <p role="alert" className="absolute inset-0 flex items-center justify-center text-center text-sm text-(--body)">{t('nextPricesFailed')}</p>
        )}
        {!isLoading && boxes.map(({ item, x, y, w: bw, h: bh }, i) => {
          const tight = Math.min(bw, bh) < 70 || bw < 90;
          // A sliver still has room for its logo, and its ticker when it lies down.
          const sliver = Math.min(bw, bh) < 38;
          const logo = tight ? Math.min(22, Math.min(bw, bh) - (sliver ? 10 : 16)) : bw > 150 && bh > 110 ? 32 : bw > 130 ? 26 : 22;
          const d = direction(item.pct ?? 0, pctDigits);
          const label = item.kind === 'holding' ? item.holding.symbol : name(item);
          // A ticker shows whole or not at all: the logo and the readout name the box either way.
          const showLabel = (bh > 50 || sliver) && bw > 36 + logo + label.length * 9.3;
          // The largest size the percentage fits at, smaller in small boxes. None fits: the readout still has it.
          const pct = item.pct === undefined ? '' : `${glyph(d)} ${signedPct(item.pct, roundNumbers)}`;
          const area = bw * bh;
          const pctSize = bh > 58 && PCT_SIZES.find(([size, from]) => area > from && pct.length * size * 0.58 < bw - (tight ? 16 : 30))?.[0];
          const worth = money(item.value, currency, roundNumbers);
          const said = item.kind === 'cash'
            ? `${name(item)}, ${worth}`
            : `${name(item)}, ${item.pct === undefined ? t('nextMapWorthOnly', { value: worth }) : `${signedPct(item.pct, roundNumbers)} ${t(`nextMapWorth_${period}`, { value: worth })}`}`;
          return (
            <div key={item.id} className="absolute p-[3px]" style={{ left: x, top: y, width: bw, height: bh }}>
              <button
                type="button"
                aria-label={said}
                aria-pressed={picked === item.id}
                onPointerEnter={(e) => e.pointerType === 'mouse' && setHovered(item.id)}
                onPointerLeave={() => setHovered(null)}
                onFocus={(e) => e.currentTarget.matches(':focus-visible') && setHovered(item.id)}
                onBlur={() => setHovered(null)}
                onClick={() => setPicked((p) => (p === item.id ? null : item.id))}
                className={cn('hn-box', sliver ? cn('items-center justify-center', bh < bw ? 'px-1.5' : 'py-1.5') : tight ? 'p-[5px]' : 'p-2.5 sm:p-3', focus?.id === item.id && 'hn-box-on')}
                style={{
                  '--delay': `${i * 35}ms`,
                  '--tint': d === 'flat' ? 'transparent' : d === 'up' ? 'var(--gain)' : 'var(--loss)',
                  '--mix': `${d === 'flat' ? 0 : boxTint(item.pct ?? 0)}%`,
                } as CSSProperties}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  {logo >= 14 && (item.kind === 'holding' ? (
                    <CompanyLogo name={holdingName(item.holding)} ticker={item.holding.symbol} logoUrl={item.holding.logoUrl} size={logo} decorative />
                  ) : (
                    <span className="flex shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-(--body)" style={{ width: logo, height: logo }}>
                      {item.kind === 'cash' ? <CashIcon className="h-[55%] w-[55%]" aria-hidden /> : `+${item.count}`}
                    </span>
                  ))}
                  {showLabel && <span className="whitespace-nowrap text-sm font-semibold text-foreground">{label}</span>}
                </span>
                {bh > 58 && (
                  <span className="block">
                    {pct && pctSize && (
                      <span className={cn('block whitespace-nowrap font-semibold tracking-tight tabular-nums', `hn-box-${d}`)} style={{ fontSize: pctSize }}>
                        {pct}
                      </span>
                    )}
                    {bw > 110 && (bh > 110 || item.kind === 'cash') && <span className="mt-0.5 block text-xs tabular-nums text-(--body)">{worth}</span>}
                  </span>
                )}
              </button>
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-[18px] gap-y-1 text-xs text-muted-foreground">
        <span>{t('nextMapSize')}</span>
        <span>
          <span className="whitespace-nowrap"><span aria-hidden className="text-(--gain-text)">▲</span> {t(`nextMapGreen_${period}`)}</span>{' '}
          <span className="whitespace-nowrap"><span aria-hidden className="text-(--loss-text)">▼</span> {t(`nextMapRed_${period}`)}</span>
        </span>
        {!isLoading && boxes.length > 0 && unpriced.length > 0 && <span>{t('nextMapMissing', { symbols: unpriced.map((x) => x.symbol).join(', ') })}</span>}
      </div>
    </>
  );
}
