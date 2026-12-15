'use client';

import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ShareSheet } from '@/components/holdings/ShareSheet';
import { Skeleton } from '@/components/ui/skeleton';
import type { CurrencyCode } from '@/lib/currency/currency-conversion';
import { direction, type DayMove, type Direction } from '@/lib/holdings/day-move';
import type { TotalReturn } from '@/lib/holdings/total-return';
import { cn } from '@/lib/utils';
import { glyph, money, signedMoney, signedPct, toneClass } from './format';
import { Info } from './UpCard';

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
        lines={total.realized !== 0 ? 2 : 1}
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

export function Cell({ label, tip, value, dir = 'flat', action, isLoading, lines = 1, className, children }: {
  label: string;
  tip: string;
  value: string;
  dir?: Direction;
  action?: ReactNode;
  isLoading: boolean;
  /** How many lines sit under the figure, so loading takes the same room. */
  lines?: 1 | 2;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn('hn-cell', className)}>
      {/* One height for all four labels, so the share button doesn't push its figure down. */}
      <dt className="flex h-7 items-center gap-1.5 text-xs text-muted-foreground">
        {label}
        <Info label={label}>{tip}</Info>
        {action && <span className="hn-share ml-auto flex">{action}</span>}
      </dt>
      <dd>
        {isLoading ? (
          <>
            <div className="hn-figure mt-1" style={{ '--n': 1 } as CSSProperties}><Skeleton className="w-28 max-w-full sm:w-36">&nbsp;</Skeleton></div>
            <div className="mt-1 text-xs"><Skeleton className="w-24">&nbsp;{lines === 2 && <><br />&nbsp;</>}</Skeleton></div>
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
