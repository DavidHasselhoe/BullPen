'use client';

import { useTranslation } from 'react-i18next';
import { ProIcon } from '@/components/icons/pro';
import { NotificationsIcon } from '@/components/icons/notifications';
import { BillingIcon } from '@/components/icons/billing';
import { cn } from '@/lib/utils';
import { PRICING } from '@/lib/billing/entitlements';

/**
 * What happens when, laid out before the trial starts: Pro today, a reminder
 * email before the trial ends, the first charge on the last day. Showing the
 * reminder up front is the honest version of a trial, and it converts: a
 * timeline like this raised trial starts 23% and cut cancellations at Blinkist.
 *
 * The reminder lands 3 days before the trial ends (Stripe's trial_will_end,
 * see app/api/billing/webhook), so the day is computed, not written in.
 *
 * `marketing` sets the text in the marketing ramp (DESIGN.md Two-Registers
 * Rule) for /get-started/trial; /upgrade keeps the product size.
 */
export function TrialTimeline({ annual, className, marketing = false, days = PRICING.trialDays }: { annual: boolean; className?: string; marketing?: boolean; days?: number }) {
  const { t } = useTranslation('billing');
  const charge = annual ? PRICING.proAnnualPerMonth * 12 : PRICING.proMonthly;
  const reminderDay = days - 3;
  const steps = [
    { id: 'today', icon: ProIcon, when: t('trialTimelineToday'), what: t('trialTimelineTodayDesc') },
    { id: 'reminder', icon: NotificationsIcon, when: t('trialTimelineDay', { day: reminderDay }), what: t('trialTimelineReminderDesc') },
    {
      id: 'charge',
      icon: BillingIcon,
      when: t('trialTimelineDay', { day: days }),
      what: annual ? t('trialTimelineChargeAnnual', { price: charge }) : t('trialTimelineChargeMonthly', { price: charge }),
    },
  ];

  return (
    <ol className={cn('relative space-y-3', className)}>
      {steps.map(({ id, icon: Icon, when, what }, i) => (
        <li key={id} className="relative flex gap-3">
          {/* Connector between the steps */}
          {i < steps.length - 1 && <span aria-hidden className="absolute left-[11px] top-6 h-[calc(100%-4px)] w-px bg-border" />}
          <span className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full border bg-background">
            <Icon className="h-3 w-3 text-foreground" aria-hidden />
          </span>
          <div className="min-w-0 pt-0.5">
            <p className={cn(marketing ? 'text-[15px]' : 'text-xs', 'font-semibold text-foreground')}>{when}</p>
            <p className={cn(marketing ? 'text-[15px]' : 'text-xs', 'leading-snug text-muted-foreground')}>{what}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
