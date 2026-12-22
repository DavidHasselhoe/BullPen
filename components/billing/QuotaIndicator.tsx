'use client';

import { AskBullIcon } from '@/components/icons/ask-bull';
import { useTranslation } from 'react-i18next';
import { useQuota } from '@/hooks/use-quota';
import { cn } from '@/lib/utils';
import { QUOTAS, type QuotaFeature } from '@/lib/billing/quotas';

import { fmtClockTime, fmtClockDate, type Clock } from '@/lib/dates/clock';
import { useClock } from '@/hooks/use-clock';
interface Props {
  feature: QuotaFeature;
  /** Singular/plural label for the unit, e.g. "build"/"builds". */
  unit: { singular: string; plural: string };
  className?: string;
}

function formatResetDate(iso: string, period: 'day' | 'month', clock: Clock): string {
  const d = new Date(iso);
  if (period === 'day') return fmtClockTime(d, clock);
  return fmtClockDate(d, { month: 'short', day: 'numeric' }, clock);
}

/** Pro sees its soft-cap counter only from this share of the cap on. */
const PRO_SHOW_FROM = 0.8;

/**
 * Small pill that shows "2 / 3 builds this month · resets Mar 1" for free users.
 * Pro sees it only near a soft cap (proCap); returns null for unlimited and while loading.
 */
export function QuotaIndicator({ feature, unit, className }: Props) {
  const clock = useClock();
  const { t } = useTranslation('billing');
  const { data } = useQuota(feature);

  if (!data) return null;
  // Pro/admin → unlimited; don't show the pill
  if (data.limit === 'unlimited') return null;
  // A cap far above normal use: a meter from the first message reads as rationing what they paid for.
  // Pro is read from the server's own limit (its proCap), so there is no free-style flash while the user loads.
  const isProCap = data.limit === QUOTAS[feature].proCap;
  if (isProCap && data.used < data.limit * PRO_SHOW_FROM) return null;

  const { used, limit, period, resetsAt } = data;
  const remaining = Math.max(0, (limit as number) - used);
  const atLimit = remaining === 0;
  const noun = remaining === 1 ? unit.singular : unit.plural;
  const periodLabel = period === 'day' ? t('quotaPeriodToday') : t('quotaPeriodMonth');

  return (
    <div
      className={cn(
        'quota-pill inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px]',
        atLimit
          ? 'quota-full border-amber-500/40 bg-amber-500/10 text-amber-300'
          : 'border-border/60 bg-muted/20 text-muted-foreground',
        className,
      )}
      role="status"
      aria-live="polite"
    >
      <AskBullIcon className="h-3 w-3 shrink-0 opacity-70" aria-hidden />
      <span className="font-semibold tabular-nums">
        {t('quotaUsedOfLimit', { used, limit })}
      </span>
      <span>
        {noun} {periodLabel}
      </span>
      <span className="opacity-50">·</span>
      <span className="opacity-70">{t('quotaResetsAt', { date: formatResetDate(resetsAt, period, clock) })}</span>
    </div>
  );
}
