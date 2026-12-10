'use client';

import { useTranslation } from 'react-i18next';
import { LockIcon } from '@/components/icons/lock';
import { AskBullIcon } from '@/components/icons/ask-bull';
import Link from 'next/link';
import { Skeleton } from '@/components/ui/skeleton';
import { ClampedText } from '@/components/ui/ClampedText';
import { OvernightBadge, OvernightNotice } from '@/components/market/OvernightNotice';
import { factSentence, formatters } from '@/components/holdings/TodayInsightCard';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { useHoldingInsight } from '@/hooks/use-holding-insight';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import type { TradingSession } from '@/hooks/use-trading-session';
import type { TotalReturn } from '@/lib/holdings/total-return';
import type { CurrencyCode } from '@/lib/currency/currency-conversion';
import type { HoldingWithPrice } from '@/components/holdings/types';
import { cn } from '@/lib/utils';
import { arrow, money, positionDayChange, signedMoney, signedPct, tone } from './format';

/** Small status pill beside the page title. Only Live pulses. */
export function SessionPill({ session, overnight, live }: { session: TradingSession; overnight: boolean; live: boolean }) {
  if (overnight) return <OvernightBadge />;
  const base = 'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium';
  if (session === 'regular') {
    return (
      <span className={cn(base, 'border-border text-foreground')}>
        <span className="relative flex h-1.5 w-1.5">
          {live && <span className="absolute inset-0 rounded-full bg-emerald-500 opacity-60 animate-ping motion-reduce:hidden" />}
          <span className="relative h-1.5 w-1.5 rounded-full bg-emerald-500" />
        </span>
        {live ? 'Live' : 'Market open'}
      </span>
    );
  }
  if (session === 'pre-market') {
    return (
      <span className={cn(base, 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400')}>
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
        Pre-market
      </span>
    );
  }
  return (
    <span className={cn(base, 'border-border text-muted-foreground')}>
      <span className="h-1.5 w-1.5 rounded-full border border-muted-foreground" />
      {session === 'after-hours' ? 'After hours' : 'Market closed'}
    </span>
  );
}

interface HeadlineProps {
  holdings: HoldingWithPrice[];
  cashValue: number;
  total: TotalReturn;
  currency: CurrencyCode;
  fxRate: number;
  session: TradingSession;
  overnight: boolean;
  isLoading: boolean;
  roundNumbers: boolean;
  insightEnabled: boolean;
}

/**
 * The page's answer to "how am I doing": one sentence with today's move in
 * money, then the portfolio's worth and both comparisons, each labelled.
 */
export function Headline({ holdings, cashValue, total, currency, fxRate, session, overnight, isLoading, roundNumbers, insightEnabled }: HeadlineProps) {
  if (isLoading) {
    return (
      <div className="space-y-3" aria-hidden>
        <Skeleton className="h-9 w-80" />
        <Skeleton className="h-4 w-[28rem] max-w-full" />
      </div>
    );
  }

  let invested = 0;
  let day = 0;
  let valued = 0;
  let held = 0;
  for (const h of holdings) {
    if (h.quantity != null && h.quantity > 0) held++;
    if (h.marketValue !== undefined && h.marketValue > 0) {
      invested += h.marketValue;
      valued++;
    }
    day += positionDayChange(h) ?? 0;
  }
  const before = invested - day;
  const dayPct = before > 0 ? (day / before) * 100 : 0;
  const up = day >= 0;
  const lastSession = session === 'closed' || overnight;

  const amount = (
    <span className={cn('font-mono tabular-nums tracking-tight', tone(day))}>
      <span aria-hidden className="mr-1 text-[0.7em] align-[0.15em]">{arrow(day)}</span>
      {money(Math.abs(day), currency, roundNumbers)}
    </span>
  );

  const sentence = lastSession ? (
    <>You were {up ? 'up' : 'down'} {amount} last session.</>
  ) : (
    <>You&apos;re {up ? 'up' : 'down'} {amount} {session === 'pre-market' ? 'before the open.' : 'today.'}</>
  );

  const note =
    session === 'pre-market'
      ? 'Prices are from pre-market trading. They can still change before the market opens at 9:30 AM ET.'
      : session === 'after-hours'
        ? 'Includes after-hours trading since the 4:00 PM ET close.'
        : session === 'closed' && !overnight
          ? 'The market is closed. These are the last closing prices.'
          : null;

  return (
    <div className="space-y-2">
      <p className="text-3xl font-bold tracking-tight text-foreground sm:text-[2rem] sm:leading-tight">{sentence}</p>
      <p className="text-sm leading-relaxed text-muted-foreground">
        Your portfolio is worth{' '}
        <span className="font-mono tabular-nums text-foreground">{money(invested + cashValue, currency, roundNumbers)}</span>
        ,{' '}
        <span className={cn('font-mono tabular-nums', tone(day))}>
          {arrow(day)} {signedPct(dayPct, roundNumbers)}
        </span>{' '}
        {lastSession ? 'in the last session' : "since yesterday's close"}.{' '}
        <span className={cn('font-mono tabular-nums', tone(total.total))}>
          {arrow(total.total)} {signedMoney(total.total, currency, roundNumbers)}
        </span>{' '}
        since you started.
        {valued < held && <> {valued} of {held} holdings priced so far.</>}
      </p>
      {overnight ? <OvernightNotice className="max-w-[60ch]" /> : note && <p className="text-xs text-muted-foreground">{note}</p>}
      <InsightLine enabled={insightEnabled} currency={currency} fxRate={fxRate} />
    </div>
  );
}

/** The day's insight (lib/holdings/insights) as one line under the headline. Quiet days show nothing. */
function InsightLine({ enabled, currency, fxRate }: { enabled: boolean; currency: CurrencyCode; fxRate: number }) {
  const { t } = useTranslation('holdings');
  const locale = useIntlLocale();
  const { open } = useAIPanel();
  const { query } = useHoldingInsight(enabled);
  const card = query.data?.cards.at(-1);
  if (!card || card.kind === 'empty' || card.kind === 'quiet') return null;

  if (card.kind === 'locked') {
    return (
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-sm text-foreground">
        <LockIcon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
        {t(`insightTeaser_${card.type}`)}
        <Link href="/upgrade" className="text-sm font-medium underline underline-offset-4 hover:text-muted-foreground">
          See it with Pro
        </Link>
      </p>
    );
  }

  const sentence = factSentence(card, t, formatters(locale, currency, fxRate));
  return (
    <div className="flex max-w-[75ch] flex-wrap items-start gap-x-3 gap-y-1 pt-1">
      <ClampedText lines={2} className="min-w-0 flex-1" textClassName="text-sm leading-relaxed text-foreground">
        {sentence}
      </ClampedText>
      <button
        type="button"
        onClick={() => open({ query: t('insightAskBullQuery', { fact: sentence }) })}
        className="inline-flex min-h-8 items-center gap-1.5 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        <AskBullIcon className="h-3.5 w-3.5" aria-hidden />
        Ask Bull
      </button>
    </div>
  );
}
