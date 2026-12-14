'use client';

import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { WhyTodayIcon } from '@/components/icons/why-today';
import { RefreshIcon } from '@/components/icons/refresh';
import { LockIcon } from '@/components/icons/lock';
import { AskBullIcon } from '@/components/icons/ask-bull';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ClampedText } from '@/components/ui/ClampedText';
import { UpgradeCTA } from '@/components/billing/UpgradeCTA';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { useHoldingInsight } from '@/hooks/use-holding-insight';
import { trackEvent } from '@/lib/analytics/track';
import { fmtClockTime } from '@/lib/dates/clock';
import { PRO_DAILY_INSIGHTS } from '@/lib/holdings/insights/gate';
import type { InsightCard } from '@/lib/holdings/insights/types';
import type { CurrencyCode } from '@/lib/currency/currency-conversion';

type Fmt = ReturnType<typeof formatters>;

export function formatters(locale: string, currency: CurrencyCode, fxRate: number) {
  const pct = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' });
  const pctPlain = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
  const money = (usd: number, dp: 0 | 2) =>
    new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: dp, minimumFractionDigits: dp }).format(usd * fxRate);
  const day = (d: string, opts: Intl.DateTimeFormatOptions) =>
    new Date(`${d}T12:00:00Z`).toLocaleDateString(locale, { ...opts, timeZone: 'UTC' });
  return {
    pct: (n: number) => pct.format(n / 100),
    pctPlain: (n: number) => pctPlain.format(n / 100),
    money,
    signedMoney: (usd: number) => `${usd > 0 ? '+' : ''}${money(usd, 0)}`,
    date: (d: string) => day(d, { month: 'short', day: 'numeric' }),
    dateYear: (d: string) => day(d, { month: 'short', day: 'numeric', year: 'numeric' }),
    weekday: (d: string) => day(d, { weekday: 'long', month: 'short', day: 'numeric' }),
    month: (m: string) => day(`${m}-15`, { month: 'long', year: 'numeric' }),
    time: (iso: string) => fmtClockTime(new Date(iso)),
  };
}

type FactCard = Extract<InsightCard, { kind: 'fact' }>;

/**
 * The fact as one sentence in the reader's language. Numbers come from the server; this only words them.
 * A price-based fact opens with its time: the live figures beside it move on, the stored card doesn't.
 */
export function factSentence(card: FactCard, t: TFunction, f: Fmt): string {
  const fact = wordFact(card, t, f);
  return card.asOf ? t('insightAsOf', { time: f.time(card.asOf), fact }) : fact;
}

function wordFact(card: FactCard, t: TFunction, f: Fmt): string {
  const n = card.numbers as Record<string, string | number | null>;
  const num = (k: string) => Number(n[k]);
  const str = (k: string) => String(n[k] ?? '');
  switch (card.type) {
    case 'day_attribution':
      return t('insight_day_attribution', { symbol: str('symbol'), share: num('share'), portfolioPct: f.pct(num('portfolioPct')), symbolPct: f.pct(num('symbolPct')) });
    case 'twin_bet':
      return t('insight_twin_bet', { a: str('a'), b: str('b'), pct: num('pct'), days: num('days'), date: f.dateYear(str('since')) });
    case 'hidden_concentration':
      return t('insight_hidden_concentration', { pct: num('pct'), sector: str('sector'), count: num('count') });
    case 'earnings_soon': {
      const head = t(num('estimated') ? 'insight_earnings_soon_estimated' : 'insight_earnings_soon', { symbol: str('symbol'), date: f.weekday(str('date')) });
      return n.avgMove == null ? head : `${head} ${t('insight_earnings_soon_moves', { reports: num('reports'), avgMove: f.pctPlain(num('avgMove')) })}`;
    }
    case 'earnings_streak':
      return t(num('atLeast') ? 'insight_earnings_streak_all' : 'insight_earnings_streak', { symbol: str('symbol'), count: num('quarters') });
    case 'red_day_context':
      return t('insight_red_day_context', { symbol: str('symbol'), todayPct: f.pctPlain(Math.abs(num('todayPct'))), years: num('years'), count: num('count'), higher: num('higher') });
    case 'dividend_income':
      return t(num('nextProjected') ? 'insight_dividend_income_projected' : 'insight_dividend_income', {
        total: f.money(num('totalUsd'), 0), symbol: str('nextSymbol'), amount: f.money(num('nextUsd'), 2), date: f.date(str('nextDate')),
      });
    case 'congress_trade':
      return t(str('side') === 'buy' ? 'insight_congress_trade_buy' : 'insight_congress_trade_sell', {
        member: str('member'), symbol: str('symbol'), amount: str('amountRange'), date: f.date(str('tradeDate')),
      });
    case 'fund_moved':
      return t(`insight_fund_moved_${str('status')}`, { fund: str('fund'), symbol: str('symbol'), pct: num('pct'), date: f.date(str('period')) });
    case 'health_change':
      return t(num('sinceBought') ? 'insight_health_change' : 'insight_health_change_since', { symbol: str('symbol'), from: str('from'), to: str('to'), date: f.date(str('since')) });
    case 'milestone':
      if (str('kind') === 'multiple') return t('insight_milestone_multiple', { symbol: str('symbol'), multiple: num('multiple'), gain: f.pct(num('gainPct')) });
      return n.gainPct == null
        ? t('insight_milestone_anniversary_nogain', { symbol: str('symbol'), count: num('years') })
        : t('insight_milestone_anniversary', { symbol: str('symbol'), count: num('years'), gain: f.pct(num('gainPct')) });
    case 'vs_index':
      return t(num('counted') < num('total') ? 'insight_vs_index_partial' : 'insight_vs_index', {
        month: f.month(str('month')), pct: f.pct(num('pct')), spyPct: f.pct(num('spyPct')), counted: num('counted'), total: num('total'),
      });
    case 'biggest_winner':
      return t('insight_biggest_winner', { symbol: str('symbol'), gain: f.signedMoney(num('gainUsd')), pct: f.pct(num('gainPct')) });
  }
}

/**
 * "Today on your stocks": one true fact about the reader's own holdings, top of
 * Holdings. Mounted whenever there are holdings; `enabled` only starts the fetch
 * (after the page's quotes), so the card holds its place as a skeleton meanwhile
 * instead of pushing the stats down when it arrives.
 */
export function TodayInsightCard({ enabled, currency, fxRate }: { enabled: boolean; currency: CurrencyCode; fxRate: number }) {
  const { t } = useTranslation('holdings');
  const locale = useIntlLocale();
  const { open } = useAIPanel();
  const { query, another, canAnother } = useHoldingInsight(enabled);
  const data = query.data;
  const card = data?.cards.at(-1);
  const f = formatters(locale, currency, fxRate);
  const sentence = card?.kind === 'fact' ? factSentence(card, t, f) : null;

  // One view event per card shown, keyed so a re-render doesn't count again.
  const tracked = useRef<string | null>(null);
  useEffect(() => {
    if (!card || card.kind === 'empty') return;
    const id = `${card.kind}:${'type' in card ? card.type : ''}:${data?.shownToday ?? 0}`;
    if (tracked.current === id) return;
    tracked.current = id;
    trackEvent('holdings_insight_viewed', { type: 'type' in card ? card.type : card.kind, locked: card.kind === 'locked', pro: data?.pro ?? false });
  }, [card, data?.shownToday, data?.pro]);

  if (card?.kind === 'empty') return null;

  const header = (
    <CardHeader className="flex items-center justify-between gap-3">
      <CardTitle id="today-insight-title" role="heading" aria-level={2} className="flex items-center gap-2 text-base font-semibold">
        <WhyTodayIcon className="h-4 w-4 text-muted-foreground" aria-hidden />
        {t('insightTitle')}
      </CardTitle>
      {data?.pro && (data.shownToday ?? 0) > 1 && (
        <span className="font-mono text-xs tabular-nums text-muted-foreground">{t('insightCount', { n: data.shownToday, max: PRO_DAILY_INSIGHTS })}</span>
      )}
    </CardHeader>
  );

  let body: React.ReactNode;
  if (query.isLoading || !card) {
    body = query.isError ? (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
        {t('insightError')}
        <Button variant="outline" size="sm" onClick={() => query.refetch()}>
          <RefreshIcon className="h-3.5 w-3.5" aria-hidden />
          {t('insightRetry')}
        </Button>
      </div>
    ) : (
      <div className="max-w-[70ch] space-y-2" aria-hidden>
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="mt-3 h-8 w-28" />
      </div>
    );
  } else if (card.kind === 'locked') {
    body = (
      <div className="space-y-3">
        <p className="flex items-center gap-2 text-sm font-medium text-foreground">
          <LockIcon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
          {t(`insightTeaser_${card.type}`)}
        </p>
        <p className="max-w-[70ch] text-sm text-muted-foreground">{t('insightLockedBody')}</p>
        <UpgradeCTA label={t('insightLockedCta')} variant="outline" />
      </div>
    );
  } else if (card.kind === 'quiet') {
    body = (
      <p className="max-w-[70ch] text-sm text-foreground">
        {card.next ? t('insightQuietNext', { symbol: card.next.symbol, date: f.weekday(card.next.date) }) : t('insightQuiet')}
      </p>
    );
  } else {
    body = (
      <div className="space-y-3">
        <ClampedText lines={3} className="max-w-[70ch]" textClassName="text-sm leading-relaxed text-foreground">{sentence}</ClampedText>
        {data?.exhausted && <p className="text-xs text-muted-foreground">{t('insightExhausted')}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              trackEvent('holdings_insight_ask_bull', { type: card.type });
              open({ query: t('insightAskBullQuery', { fact: sentence }) });
            }}
          >
            <AskBullIcon className="h-3.5 w-3.5" aria-hidden />
            {t('insightAskBull')}
          </Button>
          {canAnother && (
            <Button
              variant="ghost"
              size="sm"
              disabled={another.isPending}
              onClick={() => {
                trackEvent('holdings_insight_next', { type: card.type, shownToday: data?.shownToday ?? 0 });
                another.mutate();
              }}
            >
              <RefreshIcon className={another.isPending ? 'h-3.5 w-3.5 animate-spin motion-reduce:animate-none' : 'h-3.5 w-3.5'} aria-hidden />
              {t('insightAnother')}
            </Button>
          )}
        </div>
        {another.isError && <p role="alert" className="text-xs text-destructive">{t('insightAnotherError')}</p>}
      </div>
    );
  }

  return (
    <Card aria-labelledby="today-insight-title" aria-busy={!card && !query.isError} className="gap-3 py-5">
      {header}
      <CardContent className="space-y-3">
        <div aria-live="polite">{body}</div>
        {card?.kind === 'fact' && <p className="text-xs text-muted-foreground">{t('insightNotAdvice')}</p>}
      </CardContent>
    </Card>
  );
}
