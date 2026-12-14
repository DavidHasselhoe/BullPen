'use client';

import { useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useClock } from '@/hooks/use-clock';
import { useHoldingSales } from '@/hooks/use-holdings';
import { useLivePrices } from '@/hooks/use-live-prices';
import { useSize } from '@/hooks/use-size';
import { useThrottle } from '@/hooks/use-throttle';
import { useTradingSession } from '@/hooks/use-trading-session';
import type { HoldingWithPrice } from '@/components/holdings/types';
import type { CurrencyCode, ExchangeRates } from '@/lib/currency/currency-conversion';
import { fmtClockDate, fmtClockTime, fmtTradingDate } from '@/lib/dates/clock';
import { direction } from '@/lib/holdings/day-move';
import { fetchHoldingQuotes } from '@/lib/holdings/holding-quotes';
import {
  RANGES, availableRanges, lineHoldings, performanceLine, thin, withBenchmark,
  type Closes, type LinePoint, type Range,
} from '@/lib/holdings/performance-line';
import type { TotalReturn } from '@/lib/holdings/total-return';
import { cn } from '@/lib/utils';
import { glyph, signedMoney, signedPct, toneClass } from './format';

const SPY = ['SPY'];
const NONE: string[] = [];

/** Room above and below the line, so its stroke and end dot are never cut. */
const PAD = 12;

async function fetchCloses(symbol: string, range: string): Promise<Closes | null> {
  const res = await fetch(`/api/stock/${encodeURIComponent(symbol)}/candles?range=${range}`);
  if (!res.ok) throw new Error(`candles ${res.status}`);
  return ((await res.json()).candles ?? null) as Closes | null;
}

export function GainChart({ holdings, currency, fxRate, rates, isLoading: holdingsLoading, liveTotal, live, roundNumbers, active, calm }: {
  holdings: HoldingWithPrice[];
  currency: CurrencyCode;
  fxRate: number;
  rates: ExchangeRates | null;
  isLoading: boolean;
  liveTotal: TotalReturn;
  live: boolean;
  roundNumbers: boolean;
  /** False while the map is showing: price history is only fetched once someone looks at it. */
  active: boolean;
  /** A later visit of the day: the first line is simply there. Picking a range still draws its own. */
  calm: boolean;
}) {
  const { t } = useTranslation('holdings');
  const clock = useClock();
  const { data: sales } = useHoldingSales();
  const [range, setRange] = useState<Range>('1W');
  const [ranged, setRanged] = useState(false);
  const [compare, setCompare] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  const [openedAt] = useState(() => Math.floor(Date.now() / 1000));
  const [plotRef, { w, h }] = useSize();

  const rows = useMemo(() => lineHoldings(holdings, sales ?? []), [holdings, sales]);
  const symbols = useMemo(() => [...new Set(rows.map((r) => r.symbol))].sort(), [rows]);
  const ranges = useMemo(() => (rows.length ? availableRanges(rows, openedAt) : []), [rows, openedAt]);

  const history = useQuery({
    queryKey: ['holdings-closes', symbols, range],
    queryFn: async () => {
      const results = await Promise.allSettled(symbols.map((s) => fetchCloses(s, RANGES[range].api)));
      if (results.every((r) => r.status === 'rejected')) throw new Error('no_price_history');
      const closes = Object.fromEntries(symbols.map((s, i) => {
        const r = results[i];
        return [s, r.status === 'fulfilled' ? r.value : null];
      }));
      return { range, closes };
    },
    enabled: active && symbols.length > 0,
    staleTime: 5 * 60 * 1000,
    retry: false,
    // The old line stays, dimmed, until the next range is in.
    placeholderData: keepPreviousData,
  });
  const benchmark = useQuery({
    queryKey: ['spy-closes', RANGES[range].api],
    queryFn: () => fetchCloses('SPY', RANGES[range].api),
    enabled: active && compare,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  // The S&P 500's price now, from the same two sources as the holdings' own.
  const extended = useTradingSession() !== 'regular';
  const spyQuote = useQuery({
    queryKey: ['spy-quote', extended],
    queryFn: () => fetchHoldingQuotes(SPY, [], extended),
    enabled: active && compare,
    staleTime: 60 * 1000,
    retry: false,
  });
  const spyLive = useThrottle(useLivePrices(active && compare ? SPY : NONE), 3000);
  const spyNow = spyLive.get('SPY')?.price ?? spyQuote.data?.SPY?.price;

  // Everything drawn and labelled follows the range the data is for, not the button just pressed.
  const shown = history.data?.range ?? range;
  const closes = history.data?.closes;
  const switching = history.isPlaceholderData;
  const spy = compare && !switching ? benchmark.data : undefined;
  const points = useMemo(() => {
    if (!closes) return [];
    const line = performanceLine({ range: shown, holdings: rows, sales: sales ?? [], closes, rates, fxRate, liveTotal, now: openedAt });
    return thin(withBenchmark(line, spy, spyNow), Math.max(60, Math.round(w / 5)));
  }, [closes, shown, rows, sales, rates, fxRate, liveTotal, openedAt, spy, spyNow, w]);
  const missing = closes ? symbols.filter((s) => !closes[s]?.t.length) : [];

  const n = points.length;
  const last = points[n - 1] as LinePoint | undefined;
  const hover = at !== null && n > 0 ? Math.min(at, n - 1) : null;
  const read = hover === null ? null : points[hover];

  // Zero is always in view: it is where the range started, and what up and down are measured from.
  const scale = useMemo(() => {
    const values = points.flatMap((p) => (p.spy === undefined ? [p.pct] : [p.pct, p.spy]));
    const min = Math.min(0, ...values);
    const max = Math.max(0, ...values);
    return { x: (i: number) => (n > 1 ? (i / (n - 1)) * w : 0), y: (v: number) => PAD + (1 - (v - min) / (max - min || 1)) * (h - 2 * PAD) };
  }, [points, n, w, h]);
  const path = (value: (p: LinePoint) => number | undefined) =>
    points.map((p, i) => [i, value(p)] as const).filter((e): e is readonly [number, number] => e[1] !== undefined)
      .map(([i, v], k) => `${k ? 'L' : 'M'}${scale.x(i).toFixed(1)} ${scale.y(v).toFixed(1)}`).join('');
  const line = path((p) => p.pct);

  const digits = roundNumbers ? 0 : 2;
  const dir = direction(last?.pl ?? 0, digits);
  const stroke = { up: 'var(--gain)', down: 'var(--loss)', flat: 'var(--muted-foreground)' }[dir];
  const amount = (p: LinePoint) => {
    const d = direction(p.pl, digits);
    return <span className={cn('font-medium tabular-nums', toneClass(d))}><span aria-hidden>{glyph(d)}</span> {signedMoney(p.pl, currency, roundNumbers)} ({signedPct(p.pct, roundNumbers)})</span>;
  };

  const moment = (p: LinePoint, long: boolean) => {
    if (p === last) return t('nextChartNow');
    const date = new Date(p.time * 1000);
    const { bar } = RANGES[shown];
    const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', ...(bar !== 'intraday' && { year: 'numeric' }) };
    if (bar === 'intraday') {
      return long ? `${fmtClockDate(date, { weekday: 'short', ...opts }, clock)}, ${fmtClockTime(date, clock)}` : fmtClockDate(date, opts, clock);
    }
    const day = fmtTradingDate(date, opts, clock);
    return long && bar === 'week' ? t('nextChartWeekOf', { date: day }) : day;
  };

  const scrub = (e: PointerEvent<HTMLDivElement>) => {
    if (n < 2) return;
    const box = e.currentTarget.getBoundingClientRect();
    setAt(Math.round(Math.min(Math.max((e.clientX - box.left) / box.width, 0), 1) * (n - 1)));
  };
  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? Math.max(1, Math.round(n / 10)) : 1;
    const from = hover ?? n - 1;
    const to = { ArrowLeft: from - step, ArrowRight: from + step, Home: 0, End: n - 1 }[e.key];
    if (to === undefined || n < 2) return;
    e.preventDefault();
    setAt(Math.min(Math.max(to, 0), n - 1));
  };

  const pending = holdingsLoading || (history.isPending && symbols.length > 0);
  const ahead = last?.spy !== undefined ? last.pct - last.spy : undefined;
  const aheadDir = ahead === undefined ? 'flat' : direction(ahead, 1);
  const ready = !pending && !history.isError && n > 1;

  return (
    <>
      <div className="flex min-h-10 items-center text-[13px] text-muted-foreground sm:pr-72">
        {ready && (read ? (
          <p>
            <span className="font-semibold text-foreground">{moment(read, true)}</span> {amount(read)}
            {read.spy !== undefined && <> · {t('portfolioChartSp500')} <span className="tabular-nums text-(--body)">{signedPct(read.spy, roundNumbers)}</span></>}
          </p>
        ) : (
          <p><span className="pointer-coarse:hidden">{t('nextChartHint')}</span><span className="hidden pointer-coarse:inline">{t('nextChartHintTouch')}</span></p>
        ))}
      </div>

      <div ref={plotRef} className="relative mt-3.5 h-[240px] sm:h-[308px]">
        {pending && <Skeleton className="absolute inset-0 rounded-xl" />}
        {!pending && history.isError && (
          <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center text-sm text-(--body)">
            {t('nextChartFailed')}
            <Button variant="outline" size="sm" onClick={() => history.refetch()}>{t('nextRetry')}</Button>
          </div>
        )}
        {!pending && !history.isError && n < 2 && (
          <p className="absolute inset-0 flex items-center justify-center text-center text-sm text-muted-foreground">{t('nextChartEmpty')}</p>
        )}
        {ready && w > 0 && (
          <div
            role="slider"
            tabIndex={0}
            aria-label={t('nextChartAria', { period: t(`nextRange_${shown}`) })}
            aria-valuemin={0}
            aria-valuemax={n - 1}
            aria-valuenow={hover ?? n - 1}
            aria-valuetext={`${moment(read ?? last!, true)}, ${signedMoney((read ?? last!).pl, currency, roundNumbers)}, ${signedPct((read ?? last!).pct, roundNumbers)}`}
            onPointerDown={scrub}
            onPointerMove={scrub}
            onPointerLeave={() => setAt(null)}
            onPointerCancel={() => setAt(null)}
            onKeyDown={onKey}
            onBlur={() => setAt(null)}
            className={cn('absolute inset-0 cursor-crosshair touch-pan-y select-none rounded-lg transition-opacity duration-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring', switching && 'opacity-40')}
          >
            {/* While a picked range loads, the old line must not start drawing again. */}
            <svg aria-hidden width={w} height={h} className={cn('absolute inset-0 overflow-visible', calm && (!ranged || shown !== range) && 'hn-still')}>
              <defs>
                <linearGradient id="hn-area" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="var(--foreground)" stopOpacity="0.06" />
                  <stop offset="1" stopColor="var(--foreground)" stopOpacity="0" />
                </linearGradient>
              </defs>
              <line x1="0" x2={w} y1={scale.y(0)} y2={scale.y(0)} stroke="var(--border)" />
              <path key={`area-${shown}`} className="hn-area" d={`${line}L${w} ${h}L0 ${h}Z`} fill="url(#hn-area)" />
              {last?.spy !== undefined && (
                <path className="hn-bench" d={path((p) => p.spy)} fill="none" stroke="var(--muted-foreground)" strokeWidth="1.5" strokeDasharray="3 5" strokeLinejoin="round" />
              )}
              <path key={`line-${shown}`} className="hn-line" d={line} pathLength="1" fill="none" stroke={stroke} strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />
              {read ? (
                <>
                  <line x1={scale.x(hover!)} x2={scale.x(hover!)} y1="0" y2={h} stroke="var(--muted-foreground)" strokeOpacity="0.5" />
                  {read.spy !== undefined && <circle cx={scale.x(hover!)} cy={scale.y(read.spy)} r="4" fill="var(--muted-foreground)" stroke="var(--card)" strokeWidth="2" />}
                  <circle cx={scale.x(hover!)} cy={scale.y(read.pct)} r="6.5" fill={stroke} stroke="var(--card)" strokeWidth="3" />
                </>
              ) : (
                <g key={shown} className="hn-end">
                  {live && <circle className="hn-pulse" cx={scale.x(n - 1)} cy={scale.y(last!.pct)} r="4" fill={stroke} />}
                  <circle cx={scale.x(n - 1)} cy={scale.y(last!.pct)} r="5.5" fill={stroke} stroke="var(--card)" strokeWidth="3" />
                </g>
              )}
            </svg>
          </div>
        )}
      </div>

      <div className="mt-2 flex min-h-4 justify-between text-[11px] tabular-nums text-muted-foreground">
        {ready && <><span>{moment(points[0], false)}</span><span>{t('nextChartNow')}</span></>}
      </div>

      <div className="mt-3 flex flex-col gap-2.5 text-[13px] text-muted-foreground lg:flex-row lg:items-center lg:justify-between lg:gap-x-6">
        <p className="min-h-5">{pending && <span className="block h-4 w-44 animate-shimmer rounded-md" />}{ready && <>{amount(last!)} {t(`nextRange_${shown}`)}</>}</p>
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5 lg:justify-end">
          {(ready || pending) && (
            <button
              type="button"
              disabled={pending}
              aria-pressed={compare}
              onClick={() => setCompare((v) => !v)}
              className={cn('hn-hit inline-flex h-7 items-center gap-2 rounded-full border border-border px-3 text-xs font-medium transition-colors disabled:opacity-50', compare ? 'bg-muted text-foreground' : 'text-(--body) hover:border-muted-foreground')}
            >
              <span aria-hidden className="w-3.5 border-t-[1.5px] border-dashed border-muted-foreground" />
              {t(compare ? 'nextCompareHide' : 'nextCompare')}
            </button>
          )}
          {compare && ready && (
            benchmark.isError || (benchmark.isSuccess && !switching && ahead === undefined) ? (
              <span role="alert" className="text-destructive">{t('nextCompareFailed')}</span>
            ) : ahead !== undefined && (
              <span>
                {t('portfolioChartSp500')} <span className="tabular-nums text-(--body)">{signedPct(last!.spy!, roundNumbers)}</span>
                {' · '}{t(`nextCompare_${aheadDir}`, { points: Math.abs(ahead).toFixed(1) })}
              </span>
            )
          )}
          {holdingsLoading && ranges.length === 0 && <Skeleton className="h-7 w-44 rounded-full" />}
          {ranges.length > 0 && (
            <div role="group" aria-label={t('nextChartRange')} className="flex flex-wrap gap-1">
              {ranges.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={r === range}
                  onClick={() => { if (r !== range) setRanged(true); setRange(r); setAt(null); }}
                  className={cn('hn-hit h-7 rounded-full px-3 text-xs font-medium tabular-nums transition-colors', r === range ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}
                >
                  {r === 'MAX' ? t('nextRangeAll') : r}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {missing.length > 0 && ready && (
        <p className="mt-2 text-xs text-muted-foreground">{t('nextChartMissing', { symbols: missing.join(', ') })}</p>
      )}
    </>
  );
}
