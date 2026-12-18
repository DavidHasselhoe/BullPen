'use client';

// Phase 2 of the asset page: "Today, next to it" (direction C's tiles: the
// other metals, the big coins or the major currency pairs) and "{name}, up
// close" (its year, the long run against the S&P 500, and for commodities the
// releases that move them). Every number is a price; a card with nothing true
// to say is not drawn.

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { CSSProperties } from 'react';
import { EVENT_KINDS, useCommodityData } from '@/components/asset/CommodityInsights';
import { glyph, toneClass } from '@/components/holdings-next/format';
import { UpCard } from '@/components/holdings-next/UpCard';
import { RangeBar } from '@/components/viz/RangeBar';
import { COMMODITIES, CRYPTO_MAJORS, symbolToSlug, type AssetType, type Commodity } from '@/lib/assets/asset-type';
import { addDays, todayET } from '@/lib/dates/calendar-format';
import { fmtTradingDate } from '@/lib/dates/clock';
import { direction } from '@/lib/holdings/day-move';
import { boxTint } from '@/lib/holdings/map-boxes';
import type { EconomicKind } from '@/lib/market-data/economic-kinds';
import { cn } from '@/lib/utils';
import type { MajorQuote } from '@/app/api/asset/majors/route';
import type { Move } from '../../../stock/[ticker]/next/StockOpening';
import { usePriceFigures, useCandles, type Fmt } from './AssetOpening';

const YEAR_S = 365.25 * 24 * 60 * 60;

/** Percent change from the last close at or before `years` ago to the latest close (the commodity route's rule). */
function returnOver(t: number[], c: number[], years: number): number | null {
  if (t.length < 2) return null;
  const target = t[t.length - 1] - years * YEAR_S;
  if (t[0] > target + 14 * 24 * 60 * 60) return null; // the series starts after the window
  let i = 0;
  while (i + 1 < t.length && t[i + 1] <= target) i++;
  return c[i] > 0 ? ((c[c.length - 1] - c[i]) / c[i]) * 100 : null;
}

const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '-' : ''}${Math.abs(v).toFixed(0)}%`;

// ─── Today, next to it ───────────────────────────────────────────────────────

interface Tile { ticker: string; label: string; pct: number }

function useMajors(kind: 'crypto' | 'forex', enabled: boolean) {
  return useQuery<MajorQuote[]>({
    queryKey: ['asset-majors', kind],
    queryFn: async () => {
      const res = await fetch(`/api/asset/majors?kind=${kind}`);
      const json = await res.json();
      return json.success ? (json.quotes as MajorQuote[]) : [];
    },
    enabled,
    staleTime: 60 * 1000,
    refetchInterval: 2 * 60 * 1000,
  });
}

/** Gold beside silver, platinum and palladium; Bitcoin beside the big coins; EUR/USD beside the other majors. */
export function AssetNextTo({ ticker, symbol, name, type, commodity, move }: {
  ticker: string; symbol: string; name: string; type: AssetType; commodity?: Commodity; move: Move;
}) {
  const { t } = useTranslation('stock');
  const kind = type === 'crypto' || type === 'forex' ? type : null;
  const { data: majors } = useMajors(kind ?? 'crypto', !!kind);
  const { data: c } = useCommodityData(ticker, !!commodity);

  const others: Tile[] = commodity
    ? (c?.peers ?? []).flatMap((q) => {
        const meta = COMMODITIES.find((m) => m.ticker === q.ticker);
        return meta ? [{ ticker: q.ticker, label: t(`commodityName_${meta.id}`), pct: q.changePct }] : [];
      })
    : (majors ?? []).filter((q) => q.ticker !== symbol).map((q) => ({
        ticker: q.ticker,
        label: type === 'crypto' ? CRYPTO_MAJORS.find((m) => m.ticker === q.ticker)?.name ?? q.ticker : q.ticker,
        pct: q.changePct,
      }));
  if (others.length === 0 || !move.hasPrice) return null;
  // This page's own tile reads the headline's move, so the two never disagree.
  const tiles = [{ ticker: symbol, label: name, pct: move.pct }, ...others];
  const noun = commodity ? t(`commodityNoun_${commodity.id}`) : name;

  return (
    <section aria-labelledby="asset-next-to-title" className="mt-10 sm:mt-12">
      <h2 id="asset-next-to-title" className="font-(family-name:--font-display) text-2xl font-medium leading-[1.1] tracking-[-0.025em] sm:text-[30px] dark:font-semibold">
        {t(move.when === 'today' ? 'assetNextNextToTitle' : 'assetNextNextToTitleClosed', { name: noun })}
      </h2>
      <ul className="mt-4 grid grid-cols-2 gap-2.5 sm:mt-5 sm:grid-cols-[repeat(auto-fit,minmax(132px,1fr))] sm:gap-3">
        {tiles.map((tile, i) => {
          const d = direction(tile.pct);
          const self = i === 0;
          const style = { '--tint': d === 'flat' ? 'transparent' : d === 'up' ? 'var(--gain)' : 'var(--loss)', '--mix': `${d === 'flat' ? 0 : boxTint(tile.pct)}%` } as CSSProperties;
          const body = (
            <>
              <span className="block truncate text-sm font-semibold text-foreground" title={tile.label}>{/* clamp-ok: a coin, metal or pair name in a small tile */}{tile.label}</span>
              <span className={cn('mt-3 block font-mono text-[15px] font-semibold tabular-nums', `hn-box-${d}`)}>
                {glyph(d)} {Math.abs(tile.pct).toFixed(2)}%
              </span>
            </>
          );
          return (
            <li key={tile.ticker}>
              {self ? (
                // This page: ringed like the map's picked box.
                <div aria-current="page" className="hn-box hn-box-on min-h-[84px] p-3.5" style={style}>{body}</div>
              ) : (
                <Link href={`/asset/${symbolToSlug(tile.ticker)}`} className="hn-box min-h-[84px] p-3.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" style={style}>
                  {body}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ─── Up close ────────────────────────────────────────────────────────────────

/** "{name}, up close": its year, the long run, and what's coming. */
export function AssetUpClose({ ticker, name, type, commodity, move, fmt }: {
  ticker: string; name: string; type: AssetType; commodity?: Commodity; move: Move; fmt: Fmt;
}) {
  const { t } = useTranslation('stock');
  const cards = [
    <YearCard key="year" ticker={ticker} price={move.price} fmt={fmt} />,
    <LongRunCard key="long" ticker={ticker} name={name} type={type} commodity={commodity} />,
    commodity && <ComingUpCard key="events" commodity={commodity} />,
  ].filter(Boolean);
  return (
    <section aria-labelledby="asset-up-close-title" className="mt-10 sm:mt-12">
      <h2 id="asset-up-close-title" className="font-(family-name:--font-display) text-2xl font-medium leading-[1.1] tracking-[-0.025em] sm:text-[30px] dark:font-semibold">
        {t('stockNextUpTitle', { name })}
      </h2>
      {/* A card with nothing to say renders nothing; auto-fit lets the ones left share the row. */}
      <div className="mt-4 grid gap-3 sm:mt-5 sm:grid-cols-[repeat(auto-fit,minmax(300px,1fr))] sm:gap-4">{cards}</div>
    </section>
  );
}

/** Where today's price sits in the year, from the same closes as the ledger's "from its 1-year high". */
function YearCard({ ticker, price, fmt }: { ticker: string; price: number; fmt: Fmt }) {
  const { t } = useTranslation('stock');
  const f = usePriceFigures(ticker, price);
  if (f.high == null || f.low == null || f.high <= f.low || price <= 0) return null;
  const below = Math.round(((f.high - price) / f.high) * 100);
  const above = Math.round(((price - f.low) / f.low) * 100);
  const sub = below < 1 ? t('assetNextUpYearAtHigh', { above }) : above < 1 ? t('assetNextUpYearAtLow', { below }) : t('assetNextUpYearSub', { below, above });
  return (
    <UpCard title={t('assetNextUpYearTitle')}>
      <p className="mt-1.5 text-sm text-(--body)">{sub}</p>
      <RangeBar
        className="mt-6"
        low={f.low}
        high={f.high}
        current={price}
        format={fmt}
        hideCurrentLabel
        srLabel={t('assetNextUpYearSr', { low: fmt(f.low), high: fmt(f.high), price: fmt(price) })}
      />
    </UpCard>
  );
}

type LongRow = { years: number; asset: number; sp: number | null };

/** 1, 5 and 10 years against the S&P 500: the commodity route's weekly history, or the chart's ALL range for the rest. */
function useLongRun(ticker: string, type: AssetType, commodity?: Commodity): LongRow[] {
  const { data: c } = useCommodityData(ticker, !!commodity);
  const { data: own } = useCandles(ticker, 'MAX', !commodity);
  const { data: spy } = useCandles('SPY', 'MAX', !commodity && type !== 'forex');
  if (commodity) return (c?.history?.returns ?? []).flatMap((r) => (r.asset != null ? [{ years: r.years, asset: r.asset, sp: r.sp500 }] : []));
  const o = own?.candles;
  const s = spy?.candles;
  if (!o) return [];
  return [1, 5, 10].flatMap((years) => {
    const asset = returnOver(o.t, o.c, years);
    if (asset == null) return [];
    // A currency pair against the S&P 500 says nothing, so it has no second column.
    return [{ years, asset, sp: type === 'forex' || !s ? null : returnOver(s.t, s.c, years) }];
  });
}

function LongRunCard({ ticker, name, type, commodity }: { ticker: string; name: string; type: AssetType; commodity?: Commodity }) {
  const { t } = useTranslation('stock');
  const rows = useLongRun(ticker, type, commodity);
  if (rows.length === 0) return null;
  const vs = rows.some((r) => r.sp != null);
  const both = rows.filter((r) => r.sp != null);
  const period = (years: number) => t('commodityReturnsPeriod', { count: years });
  const [base, quote] = ticker.split('-');
  let sub: string | null = type === 'forex' ? t('assetNextUpLongFxSub', { base, quote }) : null;
  if (both.length > 0) {
    const ahead = both.map((r) => r.asset > r.sp!);
    const first = both[0];
    const last = both[both.length - 1];
    if (ahead.every(Boolean)) sub = t('assetNextUpLongAllAhead');
    else if (ahead.every((a) => !a)) sub = t('assetNextUpLongAllBehind');
    else if (ahead[0] && !ahead[ahead.length - 1]) sub = t('assetNextUpLongAheadBehind', { short: period(first.years), long: period(last.years) });
    else if (!ahead[0] && ahead[ahead.length - 1]) sub = t('assetNextUpLongBehindAhead', { short: period(first.years), long: period(last.years) });
  }
  const cell = (v: number) => {
    const d = direction(v, 0);
    return <td className={cn('py-2.5 text-right font-mono tabular-nums', toneClass(d))}>{signed(v)}</td>;
  };
  return (
    <UpCard title={vs ? t('assetNextUpLongTitle', { name }) : t('assetNextUpLongTitleFx', { name })}>
      {sub && <p className="mt-1.5 text-sm text-(--body)">{sub}</p>}
      <table className="mt-3 w-full text-sm">
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th className="py-1.5 text-left font-normal"><span className="sr-only">{t('assetNextUpLongPeriod')}</span></th>
            <th className="py-1.5 text-right font-medium text-foreground">{name}</th>
            {vs && <th className="py-1.5 text-right font-normal">{t('commodityReturnsSp500')}</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((r) => (
            <tr key={r.years}>
              <td className="py-2.5 text-(--body)">{period(r.years)}</td>
              {cell(r.asset)}
              {vs && (r.sp == null ? <td /> : cell(r.sp))}
            </tr>
          ))}
        </tbody>
      </table>
      {vs && <p className="mt-3 text-xs text-muted-foreground">{t('commodityReturnsNote')}</p>}
    </UpCard>
  );
}

interface EconomicEventLite { id: string; kind: EconomicKind; date: string }

/** The releases that tend to move a commodity, from the economic calendar, and the weekly oil report. */
function ComingUpCard({ commodity }: { commodity: Commodity }) {
  const { t } = useTranslation('stock');
  const { t: tTools } = useTranslation('tools');
  const from = todayET();
  // Same request and key as the old About card.
  const { data: events } = useQuery<EconomicEventLite[]>({
    queryKey: ['economic-events', from, 'commodity'],
    queryFn: async () => {
      const res = await fetch(`/api/calendar/economic?from=${from}&to=${addDays(from, 45)}`);
      const json = await res.json();
      return json.success ? (json.data as EconomicEventLite[]) : [];
    },
    staleTime: 60 * 60 * 1000,
  });
  const kinds = EVENT_KINDS[commodity.group];
  const upcoming = (events ?? []).filter((e) => kinds.includes(e.kind)).slice(0, 3);
  if (upcoming.length === 0 && commodity.group !== 'oil') return null;
  const day = (date: string) => fmtTradingDate(new Date(`${date}T12:00:00Z`), { weekday: 'short', month: 'short', day: 'numeric' });
  return (
    <UpCard title={t('commodityEventsTitle')}>
      <p className="mt-1.5 text-sm text-(--body)">{t('assetNextUpEventsSub', { name: t(`commodityNoun_${commodity.id}`) })}</p>
      <ul className="mt-3 divide-y divide-border text-sm">
        {commodity.group === 'oil' && (
          <li className="flex items-baseline justify-between gap-4 py-2.5">
            <span className="text-foreground">{t('commodityEventEia')}</span>
            <span className="shrink-0 text-muted-foreground">{t('commodityEventEiaWhen')}</span>
          </li>
        )}
        {upcoming.map((e) => (
          <li key={e.id} className="flex items-baseline justify-between gap-4 py-2.5">
            <span className="text-foreground">{tTools(`economicName_${e.kind}`)}</span>
            <span className="shrink-0 tabular-nums text-muted-foreground">{day(e.date)}</span>
          </li>
        ))}
      </ul>
    </UpCard>
  );
}
