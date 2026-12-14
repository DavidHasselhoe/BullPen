'use client';

import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ShareSheet } from '@/components/holdings/ShareSheet';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import type { CurrencyCode } from '@/lib/currency/currency-conversion';
import { direction, type DayMove, type Direction } from '@/lib/holdings/day-move';
import type { TotalReturn } from '@/lib/holdings/total-return';
import { cn } from '@/lib/utils';
import { glyph, money, signedMoney, signedPct, toneClass } from './format';

interface Props {
  move: DayMove;
  total: TotalReturn;
  /** Null when the reader doesn't track cash. */
  cashValue: number | null;
  currency: CurrencyCode;
  roundNumbers: boolean;
  lastSession: boolean;
  isLoading: boolean;
}

/** The four figures as one ruled line: worth, today, total gain, what it cost. */
export function Ledger({ move, total, cashValue, currency, roundNumbers, lastSession, isLoading }: Props) {
  const { t } = useTranslation('holdings');
  const digits = roundNumbers ? 0 : 2;
  const gainDir = direction(total.total, digits);

  return (
    <dl className="mt-[22px] grid grid-cols-2 border-y border-border sm:mt-[30px] lg:grid-cols-4">
      <Cell
        label={t('nextLedgerWorth')}
        tip={t(cashValue != null ? 'nextLedgerWorthTipCash' : 'nextLedgerWorthTip')}
        value={money(move.invested + (cashValue ?? 0), currency, roundNumbers)}
        isLoading={isLoading}
      >
        {move.valued < move.held
          ? t('portfolioDashboardPricedOf', { count: move.valued, total: move.held })
          : t(cashValue != null ? 'nextLedgerHoldingsCash' : 'nextLedgerHoldings', { count: move.held })}
        {currency !== 'USD' && t('nextLedgerShownIn', { currency })}
      </Cell>
      <Cell
        label={t(lastSession ? 'nextLedgerLast' : 'nextLedgerToday')}
        tip={t(lastSession ? 'nextLedgerLastTip' : 'nextLedgerTodayTip')}
        value={signedMoney(move.day, currency, roundNumbers)}
        dir={direction(move.day, digits)}
        action={<ShareSheet disabled={isLoading || move.day === 0} />}
        isLoading={isLoading}
      >
        <span className={cn('tabular-nums', toneClass(direction(move.pct, roundNumbers ? 1 : 2)))}>{signedPct(move.pct, roundNumbers)}</span>
      </Cell>
      <Cell
        label={t('nextLedgerGain')}
        tip={t('nextLedgerGainTip')}
        value={signedMoney(total.total, currency, roundNumbers)}
        dir={gainDir}
        isLoading={isLoading}
      >
        <span className={cn('tabular-nums', toneClass(gainDir))}>{signedPct(total.pct, roundNumbers)}</span> {t('nextLedgerSinceStart')}
        {total.realized !== 0 && (
          <span className="block">{t('portfolioDashboardFromSales', { amount: signedMoney(total.realized, currency, roundNumbers) })}</span>
        )}
      </Cell>
      <Cell label={t('nextLedgerPaid')} tip={t('nextLedgerPaidTip')} value={money(total.invested, currency, roundNumbers)} isLoading={isLoading}>
        {t('nextLedgerPaidSub')}
      </Cell>
    </dl>
  );
}

function Cell({ label, tip, value, dir = 'flat', action, isLoading, children }: {
  label: string;
  tip: string;
  value: string;
  dir?: Direction;
  action?: ReactNode;
  isLoading: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation('holdings');
  return (
    <div className="hn-cell">
      {/* One height for all four labels, so the share button doesn't push its figure down. */}
      <dt className="flex h-7 items-center gap-1.5 text-xs text-muted-foreground">
        {label}
        {/* A popover, not the hover-only TermTooltip: this has to open on a tap too. */}
        <Popover>
          <PopoverTrigger
            aria-label={t('nextLedgerWhatIs', { label })}
            className="hn-hit flex h-4 w-4 shrink-0 cursor-help items-center justify-center rounded-full border border-border text-[10px] font-semibold leading-none transition-colors hover:border-muted-foreground hover:text-foreground"
          >
            ?
          </PopoverTrigger>
          <PopoverContent side="top" align="start" className="w-60 p-3 text-xs leading-relaxed">{tip}</PopoverContent>
        </Popover>
        {action && <span className="hn-share ml-auto flex">{action}</span>}
      </dt>
      <dd>
        {isLoading ? (
          <>
            <Skeleton className="mt-1.5 h-[26px] w-28 max-w-full sm:h-[34px] sm:w-36" />
            <Skeleton className="mt-1.5 h-3.5 w-24" />
          </>
        ) : (
          <>
            <span className={cn('hn-figure mt-1 block', toneClass(dir))} style={{ '--n': value.length + (dir === 'flat' ? 0 : 1.5) } as CSSProperties}>
              {dir !== 'flat' && <span aria-hidden className="mr-1.5 align-[0.16em] text-[0.55em]">{glyph(dir)}</span>}
              {value}
            </span>
            <span className="mt-1 block text-xs text-muted-foreground">{children}</span>
          </>
        )}
      </dd>
    </div>
  );
}
