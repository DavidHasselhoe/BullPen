'use client';

import { Moon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useClock } from '@/hooks/use-clock';
import { fmtClockTime } from '@/lib/dates/clock';
import { etWallToUnix } from '@/lib/market-data/trading-day';
import { cn } from '@/lib/utils';

/**
 * The overnight session (9 PM to 4 AM New York, since 2026-12-06) named where
 * a page says which session it is. BullPen has no overnight prices, so every
 * badge comes with the notice: without it "Overnight" next to a price that has
 * not moved since 8 PM reads as a frozen feed.
 */
export function OvernightBadge({ className }: { className?: string }) {
  const { t } = useTranslation('common');
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-blue-500/20 bg-blue-500/10 px-2.5 py-1 text-xs font-semibold text-blue-700 dark:text-blue-400',
        className,
      )}
    >
      <Moon className="h-3 w-3" aria-hidden />
      {t('overnightBadge')}
    </span>
  );
}

/** 4:00 AM New York on the morning this overnight session ends, in the reader's clock. */
function preMarketOpen(now = new Date()): Date {
  const et = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' }));
  if (et.getHours() >= 4) et.setDate(et.getDate() + 1);
  return new Date(etWallToUnix(et.getFullYear(), et.getMonth() + 1, et.getDate(), 4, 0) * 1000);
}

export function OvernightNotice({ className }: { className?: string }) {
  const { t } = useTranslation('common');
  const clock = useClock();
  return (
    <p className={cn('flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground', className)}>
      <Moon className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
      <span>{t('overnightNotice', { time: fmtClockTime(preMarketOpen(), clock) })}</span>
    </p>
  );
}
