'use client';

// The top of the new stock page (board A): one sentence about today's move,
// Bull's note, and four figures in a ruled line. The price chart and the
// sections under it are still the old page's until their phases.

import { useState, useSyncExternalStore, type CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { useResumeAction } from '@/components/auth/SignupGate';
import { AiPaywallDialog } from '@/components/billing/AiPaywallDialog';
import { RollingPercent } from '@/components/holdings-next/Headline';
import { Cell } from '@/components/holdings-next/Ledger';
import { textLink } from '@/components/holdings-next/UpCard';
import { OvernightNotice } from '@/components/market/OvernightNotice';
import { ClampedText } from '@/components/ui/ClampedText';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/use-auth';
import { useClock } from '@/hooks/use-clock';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { useLivePrices } from '@/hooks/use-live-prices';
import { useStockQuote } from '@/hooks/use-stock-price';
import { quoteFromSnapshot, type SnapshotResponse } from '@/hooks/use-stock-snapshot';
import { getSessionState, useIsOvernight, useTradingSession } from '@/hooks/use-trading-session';
import { useWhyTodayGate } from '@/hooks/use-why-today-gate';
import { WHY_TODAY_MIN_MOVE, whyBullets } from '@/lib/ai/why-today-shared';
import { trackEvent } from '@/lib/analytics/track';
import { addDays, todayET } from '@/lib/dates/calendar-format';
import { fmtClockDate, fmtClockTime, fmtTradingDate } from '@/lib/dates/clock';
import { direction, lightStrength } from '@/lib/holdings/day-move';
import { marketCloseMinutesET, previousTradingDay, tradingMinutesET } from '@/lib/market-data/trading-day';
import { DELAYED_QUOTE_MINUTES, isLivePriceCovered } from '@/lib/market-data/ws-coverage';
import type { ExtendedHoursQuote } from '@/lib/twelvedata/twelvedata-client';
import { cn } from '@/lib/utils';

const noSubscribe = () => () => {};

type Stats = Record<string, unknown> | null | undefined;

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};
const usd = (v: number) => v.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const isFlat = (pct: number) => Math.abs(pct) < 0.005;

/**
 * Today's move as the old price panel measures it, so the sentence, Why Today
 * and the chart below always talk about the same number: live price against
 * the previous close in the session, the pre-market price against the last
 * close before the open, the regular close after it.
 *
 * The first HTML states the move too, from the server's snapshot: waiting for
 * the browser put the headline at 8s on a slow phone (2026-12-29). That HTML
 * can come from the CDN, so until hydration it is told as of the moment the
 * quote was fetched, by weekday, never by the reader's clock.
 */
export function useStockMove(ticker: string, snapshot?: SnapshotResponse) {
  const hydrated = useSyncExternalStore(noSubscribe, () => true, () => false);
  const asOf = !hydrated && snapshot?.quoteAt ? new Date(snapshot.quoteAt) : undefined;
  const sessionNow = useTradingSession();
  const session = asOf ? getSessionState(asOf) : sessionNow;
  const live = useLivePrices([ticker]).get(ticker);
  const { data: quote, isLoading } = useStockQuote(ticker);
  const q = quote ?? (snapshot?.quote && (hydrated || asOf) ? quoteFromSnapshot(snapshot.quote, snapshot.quoteAt) : undefined);
  // Same key and request as the price panel's, so the two share one fetch.
  const { data: extData } = useQuery<{ success: boolean; data: ExtendedHoursQuote | null }>({
    queryKey: ['extended-hours', ticker],
    queryFn: async () => (await fetch(`/api/stock/${ticker}/extended-hours`)).json(),
    enabled: !!ticker,
    staleTime: 60 * 1000,
    refetchInterval: 2 * 60 * 1000,
  });
  const ext = extData?.data ?? null;
  const clock = useClock();

  const close = q?.c ?? 0;
  const prev = q?.pc ?? 0;
  const regular = session === 'regular';
  const price = regular ? (live?.price ?? close) : close;
  const pct = regular && prev > 0 ? ((price - prev) / prev) * 100 : (q?.dp ?? 0);
  // Before the open and after the close: the newest trade against the close, once one has moved it.
  const extPrice = live?.price ?? ext?.price ?? 0;
  const extPct = close > 0 && extPrice > 0 ? ((extPrice - close) / close) * 100 : 0;
  const extActive = !regular && !!ext && extPrice > 0 && !isFlat(extPct);
  const preMove = session === 'pre-market' && extActive && ext?.pre_or_post === 'pre';

  // The day the shown close is from: today once it has closed, else the trading day before.
  const today = todayET(asOf);
  const mins = tradingMinutesET(asOf);
  const closeDay = mins != null && mins >= marketCloseMinutesET(asOf) ? today : previousTradingDay(today);

  // What Why Today explains (the panel's whyMove): the pre-market move before the
  // open, the whole session with after hours once it has closed.
  const whyMove = preMove
    ? { ticker, price: extPrice, change: extPrice - close, changePct: extPct }
    : extActive && prev > 0
      ? { ticker, price: extPrice, change: extPrice - prev, changePct: ((extPrice - prev) / prev) * 100 }
      : { ticker, price, change: price - prev, changePct: pct };

  const quoteAsOf = asOf
    ? fmtClockDate(asOf, { weekday: 'long', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }, { ...clock, timeZone: 'America/New_York' })
    : !live && q?.t ? fmtClockTime(new Date(q.t * 1000), clock) : null;
  const delayed = regular && !live && !isLivePriceCovered(ticker);

  return {
    session, isLoading: isLoading && !q && !live, hasPrice: price > 0,
    price, pct: preMove ? extPct : pct, when: (regular ? 'today' : preMove ? 'open' : 'closed') as 'today' | 'open' | 'closed',
    close, closeDay, extActive, extPrice, extPct, whyMove, quoteAsOf, delayed, live: !!live,
    /** False in the server's HTML and through hydration, when "today" and "yesterday" may be another day's. */
    settled: hydrated,
  };
}

export type Move = ReturnType<typeof useStockMove>;

function useDayWord(day: string, settled: boolean) {
  const { t } = useTranslation('stock');
  const clock = useClock();
  const today = todayET();
  if (settled && day === today) return t('stockNextDayToday');
  if (settled && day === addDays(today, -1)) return t('stockNextDayYesterday');
  return t('stockNextDayOn', { weekday: fmtTradingDate(new Date(`${day}T12:00:00-05:00`), { weekday: 'long' }, clock) });
}

/** "NVIDIA closed up ▲ 1.56% on Friday." The page's h1: it names the company, for search too. */
export function StockHeadline({ name, ticker, move, delisted, calm }: { name: string; ticker: string; move: Move; delisted: boolean; calm: boolean }) {
  const { t } = useTranslation('stock');
  const overnight = useIsOvernight();
  const day = useDayWord(move.closeDay, move.settled);

  if (delisted && !move.hasPrice) {
    return (
      <section className="pb-8 pt-6 sm:pb-10 sm:pt-12">
        <h1 className="hn-headline max-w-[880px]">{t('stockDelistedTitle', { ticker })}</h1>
        <p className="mt-5 max-w-[60ch] text-base leading-[1.55] text-(--body) sm:text-lg">{t('stockDelistedBody')}</p>
      </section>
    );
  }
  if (move.isLoading || !move.hasPrice) {
    return (
      <section className="pb-8 pt-6 sm:pb-10 sm:pt-12" aria-busy>
        <h1 className="sr-only">{name}</h1>
        <div className="hn-headline max-w-[880px]"><Skeleton className="max-w-[640px] rounded-lg">&nbsp;<br className="sm:hidden" />&nbsp;</Skeleton></div>
        <div className="mt-5 text-base sm:text-lg"><Skeleton className="w-72 max-w-full">&nbsp;</Skeleton></div>
      </section>
    );
  }

  const dir = direction(move.pct);
  const strength = lightStrength(move.pct);
  const [before, after] = t(`stockNextHeadline_${move.when}_${dir}`, { name, day, pct: '|' }).split('|');
  const sub = move.session === 'regular'
    ? t('stockNextSubOpen', { price: usd(move.price) })
    : move.when === 'open'
      ? t('stockNextSubPre', { price: usd(move.extPrice), close: usd(move.close) })
      : move.session === 'after-hours' && move.extActive
        ? t(move.extPct > 0 ? 'stockNextSubAfterUp' : 'stockNextSubAfterDown', { price: usd(move.extPrice), pct: `${Math.abs(move.extPct).toFixed(2)}%` })
        : move.session === 'pre-market'
          ? t('stockNextSubPreQuiet', { price: usd(move.close) })
          : t('stockNextSubClosed', { price: usd(move.close) });

  return (
    <section className={cn('pb-8 pt-6 sm:pb-10 sm:pt-12', calm && 'hn-still')}>
      <h1 className="hn-headline max-w-[880px] text-balance">
        {before}
        {after !== undefined && (
          <span className="relative inline-block">
            {strength > 0 && (
              <span aria-hidden className={cn('hn-light', dir === 'down' && 'hn-light-down')} style={{ '--m': strength } as CSSProperties} />
            )}
            <RollingPercent pct={move.pct} digits={2} />
          </span>
        )}
        {after}
      </h1>
      <p className="mt-5 max-w-[70ch] text-pretty text-base leading-[1.55] text-(--body) sm:text-lg">
        {sub}
        {move.quoteAsOf && move.session === 'regular' && ` ${t('stockNextSubAsOf', { time: move.quoteAsOf })}`}
        {move.delayed && ` ${t('stockNextSubDelayed', { minutes: DELAYED_QUOTE_MINUTES })}`}
      </p>
      {overnight && <OvernightNotice className="mt-3 max-w-[70ch] text-sm" />}
    </section>
  );
}

/** The figures Bull's note and the ledger read, from the snapshot's statistics. */
function facts(stats: Stats, price: number) {
  const s = stats ?? {};
  const high = num(s.week52High);
  return {
    marketCap: num(s.marketCap),
    pe: num(s.peRatioTTM),
    growth: num(s.revenueGrowthTTM),
    margin: num(s.profitMargin),
    beta: num(s.beta),
    dividendYield: num(s.dividendYield),
    high,
    fromHigh: high && price > 0 ? (price / high - 1) * 100 : null,
  };
}

/** Plain sentences from the numbers, each only when its number is known. Worked out here, not written by AI. */
function useInsights(name: string, stats: Stats, price: number): string[] {
  const { t } = useTranslation('stock');
  const f = facts(stats, price);
  const pct = (v: number) => `${Math.abs(v).toFixed(v >= 10 || v <= -10 ? 0 : 1)}%`;
  const out: string[] = [];
  if (f.growth != null && f.fromHigh != null && f.growth >= 0.1 && f.fromHigh <= -20) {
    out.push(t('stockNextInsightApart', { name, growth: pct(f.growth * 100), down: pct(f.fromHigh) }));
  } else if (f.growth != null && Math.abs(f.growth) >= 0.01) {
    out.push(t(f.growth > 0 ? 'stockNextInsightGrowthUp' : 'stockNextInsightGrowthDown', { name, growth: pct(f.growth * 100) }));
  }
  if (f.margin != null && f.margin > 0) out.push(t('stockNextInsightMargin', { name, cents: Math.round(f.margin * 100) }));
  else if (f.margin != null && f.margin < 0) out.push(t('stockNextInsightLoss', { name }));
  if (f.pe != null && f.pe > 0) out.push(t('stockNextInsightPe', { pe: usd(f.pe) }));
  if (f.beta != null && f.beta >= 1.3) out.push(t('stockNextInsightJumpy', { name, beta: f.beta.toFixed(1) }));
  else if (f.beta != null && f.beta > 0 && f.beta <= 0.7) out.push(t('stockNextInsightCalm', { name, beta: f.beta.toFixed(1) }));
  if (f.dividendYield != null && f.dividendYield > 0) out.push(t('stockNextInsightDividend', { name, yield: pct(f.dividendYield * 100) }));
  return out;
}

/**
 * "Bull noticed": today's Why Today answer when someone has already paid for it
 * (never generated here), then facts worked out from the numbers. "Why did it
 * move?" asks for the answer under the same gate as before.
 */
export function StockBullNote({ ticker, name, stats, move, calm, facts: given, source }: {
  ticker: string; name: string; stats: Stats; move: Move; calm: boolean;
  /** Sentences that replace the company ones (a fund's are about what it holds), and where they come from. */
  facts?: string[];
  source?: string;
}) {
  const { t, i18n } = useTranslation('stock');
  const { isAuthenticated } = useAuth();
  const { open } = useAIPanel();
  const { requestWhyToday, paywallOpen, setPaywallOpen, paywallQuota } = useWhyTodayGate();
  const dayPct = move.whyMove.changePct;
  const bigMove = Math.abs(dayPct) >= WHY_TODAY_MIN_MOVE;
  // Signed up from Why?: ask again with the move on screen (the old panel did this).
  useResumeAction('why', (value) => {
    if (value !== ticker.toUpperCase()) return false;
    requestWhyToday(move.whyMove);
    return true;
  }, move.whyMove.price > 0);
  // The price panel's query: one cache, never generates.
  const { data: cachedWhy } = useQuery<{ why: { text: string; changePct: number } | null }>({
    queryKey: ['why-today-cached', ticker, i18n.language, Math.round(dayPct)],
    queryFn: async () => {
      const qs = new URLSearchParams({ lang: i18n.language, pct: dayPct.toFixed(2) });
      const res = await fetch(`/api/stock/${encodeURIComponent(ticker)}/why-today-cached?${qs}`);
      if (!res.ok) return { why: null };
      return res.json();
    },
    enabled: isAuthenticated && bigMove,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  const why = cachedWhy?.why?.text ?? null;
  const companyInsights = useInsights(name, stats, move.price);
  const insights = given ?? companyInsights;
  const [i, setI] = useState(0);
  const total = insights.length + (why ? 1 : 0);
  if (total === 0 && !bigMove) return null;

  const showWhy = why != null && i === 0;
  const sentence = showWhy ? null : insights[(why ? i - 1 : i) % Math.max(insights.length, 1)] ?? null;

  return (
    <section aria-labelledby="stock-bull-note" key={i} className={cn('flex max-w-[820px] items-start gap-3.5 pb-10 sm:pb-11', calm && i === 0 && 'hn-still')}>
      <span className="hn-badge" aria-hidden>
        <svg viewBox="0 0 16 16" className="h-[13px] w-[13px]" fill="currentColor">
          <path d="M8 1.5l1.6 4.2 4.4 1.3-4.4 1.3L8 12.5 6.4 8.3 2 7l4.4-1.3z" />
          <path d="M13 11l.6 1.5 1.4.5-1.4.5L13 15l-.6-1.5L11 13l1.4-.5z" opacity=".7" />
        </svg>
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="stock-bull-note" className="mt-1.5 text-xs font-medium text-muted-foreground">
          {t('stockNextBullNoticed')}
          {showWhy && <> <span aria-hidden>·</span> {t('stockNextBullWhy')}</>}
        </h2>
        {showWhy ? (
          <ClampedText lines={4} className="mt-1.5" textClassName="text-pretty font-(family-name:--font-display) text-[17px] leading-[1.45] text-foreground sm:text-xl sm:leading-[1.45]">
            {whyBullets(why).join(' ')}
          </ClampedText>
        ) : sentence ? (
          <p className="mt-1.5 text-pretty font-(family-name:--font-display) text-[17px] leading-[1.45] tracking-[-0.01em] text-foreground sm:text-xl sm:leading-[1.45]">
            <span className="sr-only" aria-live="polite">{sentence}</span>
            {sentence.split(' ').map((w, n) => (
              <span key={n} aria-hidden className="hn-word" style={{ '--delay': `${700 + n * 45}ms` } as CSSProperties}>{w} </span>
            ))}
          </p>
        ) : (
          <p className="mt-1.5 font-(family-name:--font-display) text-[17px] leading-[1.45] text-foreground sm:text-xl">{t('stockNextBullBigMove', { name })}</p>
        )}
        <div className="hn-after mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:gap-y-5" style={{ '--delay': '1200ms' } as CSSProperties}>
          {!why && bigMove && (
            <button type="button" onClick={() => requestWhyToday(move.whyMove)} className={textLink}>{t('stockNextWhyMoved')}</button>
          )}
          <button
            type="button"
            onClick={() => {
              trackEvent('stock_insight_ask_bull', { ticker, why: showWhy });
              open({ query: sentence ? t('stockNextAskQuery', { name, fact: sentence }) : t('stockNextAskWhyQuery', { name }) });
            }}
            className={textLink}
          >
            {t('stockNextAskFollowUp')}
          </button>
          {total > 1 && (
            <>
              <button type="button" onClick={() => setI((i + 1) % total)} className={textLink}>{t('stockNextAnother')}</button>
              <span className="text-xs tabular-nums text-muted-foreground">{t('stockNextCount', { n: i + 1, total })}</span>
            </>
          )}
        </div>
        <p className="hn-after mt-2 text-xs text-muted-foreground" style={{ '--delay': '1200ms' } as CSSProperties}>
          {showWhy ? t('stockNextSourceWhy') : source ?? t('stockNextSource')}
        </p>
      </div>
      <AiPaywallDialog
        open={paywallOpen}
        onOpenChange={setPaywallOpen}
        featureName="Why Today"
        preview="Why Today"
        quota={paywallQuota}
        previewContext={{ ticker, changePercent: dayPct }}
      />
    </section>
  );
}

/** What a fund's ledger shows in place of company value and sales growth: its size and its yearly fee, from SEC filings. */
export interface FundFigures { netAssets: number | null; allClasses: boolean; asOf: string; fee: number | null }

/** The four figures, as Holdings' ruled line: company value, this year, from the high, sales growth. A fund: size, fee, this year, from the high. */
export function StockLedger({ ticker, stats, price, isLoading, fund }: { ticker: string; stats: Stats; price: number; isLoading: boolean; fund?: FundFigures }) {
  const { t } = useTranslation('stock');
  const locale = useIntlLocale();
  const clock = useClock();
  const f = facts(stats, price);
  // The chart's YTD request (same key), for "This year". Its first close is the year's first trading day.
  const { data: ytd } = useQuery<{ candles: { t: number[]; c: number[] } | null }>({
    queryKey: ['stock-candles', ticker, 'YTD'],
    queryFn: async () => {
      const res = await fetch(`/api/stock/${ticker}/candles?range=YTD`);
      if (!res.ok) throw new Error(`candles ${res.status}`);
      return res.json();
    },
    enabled: !!ticker,
    staleTime: 5 * 60 * 1000,
  });
  const first = ytd?.candles?.c?.[0];
  const firstT = ytd?.candles?.t?.[0];
  const ytdPct = first && price > 0 ? (price / first - 1) * 100 : null;
  const big = (v: number) => `$${new Intl.NumberFormat(locale, { notation: 'compact', compactDisplay: 'long', maximumFractionDigits: v >= 1e12 ? 2 : 1 }).format(v)}`;
  const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '-' : ''}${Math.abs(v).toFixed(Math.abs(v) >= 100 ? 0 : 1)}%`;

  const fundCells = fund ? [
    fund.netAssets != null && fund.netAssets > 0 && (
      <Cell key="size" label={t('stockNextLedgerFundSize')} tip={t('stockNextLedgerFundSizeTip')} value={big(fund.netAssets)} isLoading={false}>
        {t(fund.allClasses ? 'stockNextLedgerFundSizeAllSub' : 'stockNextLedgerFundSizeSub', { date: fmtTradingDate(new Date(`${fund.asOf}T12:00:00-05:00`), { month: 'short', day: 'numeric' }, clock) })}
      </Cell>
    ),
    fund.fee != null && (
      <Cell key="fee" label={t('stockNextLedgerFee')} tip={t('stockNextLedgerFeeTip')} value={`${fund.fee.toLocaleString(locale, { maximumFractionDigits: 3 })}%`} isLoading={false}>
        {t('stockNextLedgerFeeSub', { cost: usd(fund.fee * 100).replace(/\.00$/, '') })}
      </Cell>
    ),
  ] : [];
  const cells = [
    ...fundCells,
    !fund && f.marketCap != null && (
      <Cell key="cap" label={t('stockNextLedgerWorth')} tip={t('stockNextLedgerWorthTip')} value={big(f.marketCap)} isLoading={isLoading}>
        {t('stockNextLedgerWorthSub')}
      </Cell>
    ),
    ytdPct != null && firstT != null && (
      <Cell key="ytd" label={t('stockNextLedgerYear')} tip={t('stockNextLedgerYearTip')} value={signed(ytdPct)} dir={direction(ytdPct, 1)} isLoading={isLoading}>
        {t('stockNextLedgerYearSub', { date: fmtTradingDate(new Date(firstT * 1000), { month: 'short', day: 'numeric' }, clock) })}
      </Cell>
    ),
    f.fromHigh != null && f.high != null && (
      <Cell key="high" label={t('stockNextLedgerHigh')} tip={t('stockNextLedgerHighTip')} value={signed(f.fromHigh)} dir={direction(f.fromHigh, 1)} isLoading={isLoading}>
        {t('stockNextLedgerHighSub', { price: usd(f.high) })}
      </Cell>
    ),
    !fund && f.growth != null && (
      <Cell key="sales" label={t('stockNextLedgerSales')} tip={t('stockNextLedgerSalesTip')} value={signed(f.growth * 100)} dir={direction(f.growth * 100, 1)} isLoading={isLoading}>
        {t('stockNextLedgerSalesSub')}
      </Cell>
    ),
  ].filter(Boolean);
  if (cells.length === 0) return null;
  return (
    <dl className={cn('grid grid-cols-2 border-y border-border', cells.length >= 3 && 'lg:grid-cols-[1.1fr_1fr_1fr_1fr]', cells.length === 3 && 'lg:grid-cols-3')}>
      {cells}
    </dl>
  );
}
