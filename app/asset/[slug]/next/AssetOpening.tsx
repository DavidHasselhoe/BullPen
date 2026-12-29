'use client';

// The top of the new asset page (crypto, currencies, commodities): the stock
// page's opening with what these really have. No company figures exist for
// them, so the ledger and Bull's facts come from prices alone.

import { useSyncExternalStore, type CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/components/auth/AuthProvider';
import { RollingPercent } from '@/components/holdings-next/Headline';
import { Cell } from '@/components/holdings-next/Ledger';
import { commodityMarketStatus, useCommodityData } from '@/components/asset/CommodityInsights';
import { Skeleton } from '@/components/ui/skeleton';
import { useClock } from '@/hooks/use-clock';
import { useExchangeRates } from '@/hooks/use-exchange-rates';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { useLivePrices } from '@/hooks/use-live-prices';
import { useStockQuote } from '@/hooks/use-stock-price';
import type { AssetType, Commodity } from '@/lib/assets/asset-type';
import { convertCurrency, formatCurrency, type CurrencyCode } from '@/lib/currency/currency-conversion';
import { todayET } from '@/lib/dates/calendar-format';
import { fmtClockTime, fmtTradingDate } from '@/lib/dates/clock';
import { direction, lightStrength } from '@/lib/holdings/day-move';
import { previousTradingDay } from '@/lib/market-data/trading-day';
import { cn } from '@/lib/utils';
import type { Move } from '../../../stock/[ticker]/next/StockOpening';

export type Status = 'open' | 'break' | 'weekend';
export type Fmt = (v: number, digits?: number) => string;

const everyMinute = (onChange: () => void) => {
  const id = setInterval(onChange, 60_000);
  return () => clearInterval(id);
};

/** Open, the commodity desk's daily break, or the weekend. Crypto never closes; currencies have no break. */
export function useMarketStatus(type: AssetType): Status {
  const status = useSyncExternalStore(everyMinute, () => commodityMarketStatus(), () => 'open' as const);
  if (type === 'crypto') return 'open';
  if (type === 'forex' && status === 'break') return 'open';
  return status;
}

/** The currency a pair is priced in: USD/JPY in yen, everything else we list in dollars. */
export function quoteCurrency(symbol: string): string {
  const q = symbol.split('/')[1];
  return q && /^[A-Z]{3}$/.test(q) ? q : 'USD';
}

/** Enough digits to see a move: a currency to four places, a one-cent coin to six. Axis labels pass 0. */
export function priceFormatter(type: AssetType, currency: string): Fmt {
  return (v, digits) => {
    const d = digits === 0 ? 0 : type === 'forex' ? (v >= 20 ? 2 : 4) : v >= 1 ? 2 : v >= 0.01 ? 4 : 6;
    try {
      return v.toLocaleString('en-US', { style: 'currency', currency, minimumFractionDigits: d, maximumFractionDigits: d });
    } catch {
      return `${v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })} ${currency}`;
    }
  };
}

/**
 * Today's move in the shape the stock page's parts read. These trade around
 * the clock, so there is no pre-market or after hours: the live price against
 * the previous daily close (TwelveData closes crypto and currency days at
 * midnight UTC), or over a weekend, Friday's close.
 */
export function useAssetMove(ticker: string, status: Status): Move {
  const live = useLivePrices([ticker]).get(ticker);
  const { data: q, isLoading } = useStockQuote(ticker);
  const clock = useClock();
  const open = status !== 'weekend';
  const prev = q?.pc ?? 0;
  const price = live?.price ?? q?.c ?? 0;
  const pct = prev > 0 && price > 0 ? ((price - prev) / prev) * 100 : (q?.dp ?? 0);
  const today = todayET();
  // Saturday and Sunday read Friday's close; Friday evening is still Friday.
  const closeDay = open || new Date(`${today}T12:00:00Z`).getUTCDay() === 5 ? today : previousTradingDay(today);
  return {
    session: open ? 'regular' : 'closed',
    isLoading: isLoading && !q && !live,
    hasPrice: price > 0,
    price, pct,
    when: open ? 'today' : 'closed',
    close: q?.c ?? 0,
    closeDay,
    extActive: false, extPrice: 0, extPct: 0,
    whyMove: { ticker, price, change: price - prev, changePct: pct },
    quoteAsOf: !live && q?.t ? fmtClockTime(new Date(q.t * 1000), clock) : null,
    delayed: false,
    live: !!live,
    settled: true,
  };
}

/** "Gold closed up ▲ 0.84% on Friday." The headline sentences are the stock page's; the line under them is about these markets. */
export function AssetHeadline({ name, symbol, type, commodity, status, move, calm, fmt }: {
  name: string; symbol: string; type: AssetType; commodity?: Commodity; status: Status; move: Move; calm: boolean; fmt: Fmt;
}) {
  const { t } = useTranslation('stock');
  const clock = useClock();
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
  const day = move.closeDay === todayET()
    ? t('stockNextDayToday')
    : t('stockNextDayOn', { weekday: fmtTradingDate(new Date(`${move.closeDay}T12:00:00-05:00`), { weekday: 'long' }, clock) });
  const [before, after] = t(`stockNextHeadline_${move.when}_${dir}`, { name, day, pct: '|' }).split('|');
  const price = fmt(move.price);
  const [base] = symbol.split('/');
  const sub = [
    type === 'crypto' ? t('assetNextSubCrypto', { name, price })
      : type === 'forex' ? t('assetNextSubForex', { base, price })
        : t(commodity?.group === 'oil' ? 'assetNextSubBarrel' : 'assetNextSubOunce', { price }),
    type === 'commodity' ? t(status === 'open' ? 'assetNextOpen' : status === 'break' ? 'commodityStatusBreak' : 'commodityStatusWeekend')
      : type === 'forex' && status === 'weekend' ? t('assetNextForexWeekend') : null,
    move.quoteAsOf && status !== 'weekend' ? t('stockNextSubAsOf', { time: move.quoteAsOf }) : null,
  ].filter(Boolean).join(' ');

  return (
    <section className={cn('pb-8 pt-6 sm:pb-10 sm:pt-12', calm && 'hn-still')}>
      <h1 className="hn-headline max-w-[880px] text-balance">
        {before}
        {after !== undefined && (
          <span className="relative inline-block">
            {strength > 0 && <span aria-hidden className={cn('hn-light', dir === 'down' && 'hn-light-down')} style={{ '--m': strength } as CSSProperties} />}
            <RollingPercent pct={move.pct} digits={2} />
          </span>
        )}
        {after}
      </h1>
      <p className="mt-5 max-w-[70ch] text-pretty text-base leading-[1.55] text-(--body) sm:text-lg">{sub}</p>
    </section>
  );
}

interface Candles { candles: { t: number[]; c: number[] } | null }
/** The chart's own requests (same keys), so the ledger and the facts cost nothing extra. */
export function useCandles(ticker: string, range: 'YTD' | '1Y' | 'MAX', enabled = true) {
  return useQuery<Candles>({
    queryKey: ['stock-candles', ticker, range],
    queryFn: async () => {
      const res = await fetch(`/api/stock/${encodeURIComponent(ticker)}/candles?range=${range}`);
      if (!res.ok) throw new Error(`candles ${res.status}`);
      return res.json();
    },
    enabled: enabled && !!ticker,
    staleTime: 5 * 60 * 1000,
  });
}

/** Figures worked out from price history: this year (and the S&P 500's), and the past year's highest and lowest close. */
export function usePriceFigures(ticker: string, price: number) {
  const { data: ytd } = useCandles(ticker, 'YTD');
  const { data: spy } = useCandles('SPY', 'YTD');
  const { data: year } = useCandles(ticker, '1Y');
  const first = ytd?.candles?.c?.[0];
  const spyC = spy?.candles?.c;
  const closes = year?.candles?.c ?? [];
  const high = closes.length > 20 ? Math.max(...closes, price) : null;
  const low = closes.length > 20 ? Math.min(...closes, price) : null;
  return {
    ytd: first && price > 0 ? (price / first - 1) * 100 : null,
    ytdFrom: ytd?.candles?.t?.[0] ?? null,
    spYtd: spyC && spyC.length > 1 ? (spyC[spyC.length - 1] / spyC[0] - 1) * 100 : null,
    high,
    low,
    fromHigh: high && price > 0 ? (price / high - 1) * 100 : null,
    loading: !ytd && !year,
  };
}

/** Dollar amounts in the reader's own currency, as the old "in context" card did. */
export function useLocalMoney() {
  const { user } = useAuth();
  const locale = useIntlLocale();
  const pref = (user?.settings as Record<string, unknown> | undefined)?.default_currency as string | undefined;
  const currency: CurrencyCode = !pref || pref === 'exchange' ? 'USD' : (pref as CurrencyCode);
  const { data: rates } = useExchangeRates('USD', currency !== 'USD');
  // Until rates arrive, dollars rather than a wrong conversion.
  const fx: CurrencyCode = currency !== 'USD' && rates ? currency : 'USD';
  return { currency: fx, format: (usd: number) => formatCurrency(fx === 'USD' ? usd : convertCurrency(usd, 'USD', fx, rates ?? null), fx, locale) };
}

const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '-' : ''}${Math.abs(v).toFixed(Math.abs(v) >= 100 ? 0 : 1)}%`;

/** Four figures in Holdings' ruled line, each only when it is real for this kind of asset. */
export function AssetLedger({ ticker, commodity, move, fmt }: { ticker: string; commodity?: Commodity; move: Move; fmt: Fmt }) {
  const { t } = useTranslation('stock');
  const clock = useClock();
  const local = useLocalMoney();
  const f = usePriceFigures(ticker, move.price);
  const { data: c } = useCommodityData(ticker, !!commodity);
  const { data: q } = useStockQuote(ticker);
  const price = move.price;
  const loading = f.loading;

  const swing = q && q.h > 0 && q.l > 0 && q.h > q.l ? ((q.h - q.l) / q.l) * 100 : null;
  const ratioCell = commodity && (commodity.id === 'xau' || commodity.id === 'xag') && c?.ratio != null;
  const cells = [
    f.ytd != null && f.ytdFrom != null && (
      <Cell key="ytd" label={t('stockNextLedgerYear')} tip={t('assetNextLedgerYearTip')} value={signed(f.ytd)} dir={direction(f.ytd, 1)} isLoading={loading}>
        {t('stockNextLedgerYearSub', { date: fmtTradingDate(new Date(f.ytdFrom * 1000), { month: 'short', day: 'numeric' }, clock) })}
      </Cell>
    ),
    f.fromHigh != null && f.high != null && (
      <Cell key="high" label={t('stockNextLedgerHigh')} tip={t('assetNextLedgerHighTip')} value={signed(f.fromHigh)} dir={direction(f.fromHigh, 1)} isLoading={loading}>
        {t('stockNextLedgerHighSub', { price: fmt(f.high) })}
      </Cell>
    ),
    commodity && price > 0 && (commodity.unit.per === 'gram' ? (
      <Cell key="unit" label={t('assetNextLedgerGram')} tip={t('assetNextLedgerGramTip')} value={local.format(price / commodity.unit.size)} isLoading={false}>
        {t('assetNextLedgerKilo', { price: local.format((price / commodity.unit.size) * 1000) })}
      </Cell>
    ) : (
      <Cell key="unit" label={t('assetNextLedgerLitre')} tip={t('assetNextLedgerLitreTip')} value={local.format(price / commodity.unit.size)} isLoading={false}>
        {t('assetNextLedgerBarrel')}
      </Cell>
    )),
    !commodity && swing != null && (
      <Cell key="swing" label={t('assetNextLedgerSwing')} tip={t('assetNextLedgerSwingTip')} value={`${swing.toFixed(swing >= 10 ? 1 : 2)}%`} isLoading={false}>
        {t('assetNextLedgerSwingSub', { low: fmt(q!.l), high: fmt(q!.h) })}
      </Cell>
    ),
    ratioCell && (
      <Cell key="ratio" label={t('assetNextLedgerRatio')} tip={t('assetNextLedgerRatioTip')} value={t('assetNextLedgerRatioValue', { ratio: c!.ratio!.toFixed(0) })} isLoading={false}>
        {c?.history?.ratioAvg10y != null ? t('assetNextLedgerRatioSub', { avg: c.history.ratioAvg10y.toFixed(0) }) : t('commodityRatioLabel')}
      </Cell>
    ),
    commodity?.group === 'oil' && c?.spread != null && (
      <Cell key="spread" label={t('commoditySpreadLabel')} tip={t('assetNextLedgerSpreadTip')} value={fmt(Math.abs(c.spread))} isLoading={false}>
        {t(c.spread >= 0 ? 'assetNextLedgerSpreadAbove' : 'assetNextLedgerSpreadBelow')}
      </Cell>
    ),
    // Crypto and currencies priced in dollars, for someone who counts in another currency.
    !commodity && quoteCurrency(ticker.replace('-', '/')) === 'USD' && local.currency !== 'USD' && price > 0 && (
      <Cell key="local" label={t('assetNextLedgerLocal')} tip={t('assetNextLedgerLocalTip')} value={local.format(price)} isLoading={false}>
        {t('assetNextLedgerLocalSub', { currency: local.currency })}
      </Cell>
    ),
  ].filter(Boolean);
  if (cells.length === 0) return null;
  return (
    <dl className={cn('grid grid-cols-2 border-y border-border', cells.length >= 4 && 'lg:grid-cols-4', cells.length === 3 && 'lg:grid-cols-3')}>
      {cells}
    </dl>
  );
}

/** What Bull notices about an asset: from prices only, never written by AI. */
export function useAssetFacts(ticker: string, name: string, type: AssetType, commodity: Commodity | undefined, price: number, fmt: Fmt): string[] {
  const { t } = useTranslation('stock');
  const f = usePriceFigures(ticker, price);
  const { data: c } = useCommodityData(ticker, !!commodity);
  const out: string[] = [];
  // A currency pair against the S&P 500 says nothing: say what one unit buys since January.
  if (type === 'forex' && f.ytd != null && Math.abs(f.ytd) >= 0.5) {
    const [base, quote] = ticker.split('-');
    out.push(t(f.ytd > 0 ? 'assetNextFactForexUp' : 'assetNextFactForexDown', { base, quote, pct: `${Math.abs(f.ytd).toFixed(1)}%` }));
  } else if (type !== 'forex' && f.ytd != null && f.spYtd != null && Math.abs(f.ytd - f.spYtd) >= 1) {
    out.push(t(f.ytd > f.spYtd ? 'assetNextFactYearAhead' : 'assetNextFactYearBehind', { name, pct: signed(f.ytd), sp: signed(f.spYtd) }));
  }
  if (f.fromHigh != null && f.high != null) {
    out.push(f.fromHigh >= -2 ? t('assetNextFactNearHigh', { name }) : t('assetNextFactFromHigh', { name, pct: `${Math.abs(f.fromHigh).toFixed(0)}%`, high: fmt(f.high) }));
  }
  const long = (c?.history?.returns ?? []).filter((r) => r.asset != null && r.sp500 != null).at(-1);
  if (long && long.years > 1) out.push(t('assetNextFactLong', { name, count: long.years, pct: signed(long.asset!), sp: signed(long.sp500!) }));
  if (commodity && (commodity.id === 'xau' || commodity.id === 'xag') && c?.ratio != null && c.history?.ratioAvg10y != null) {
    out.push(t('commodityRatioInsight', { ratio: c.ratio.toFixed(0), avg: c.history.ratioAvg10y.toFixed(0) }));
  }
  if (commodity?.group === 'oil' && c?.spread != null) {
    out.push(t(c.spread >= 0 ? 'commoditySpreadAbove' : 'commoditySpreadBelow', { amount: fmt(Math.abs(c.spread)) }));
  }
  return out;
}
