'use client';

import { useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { useSignupGate } from '@/components/auth/SignupGate';
import { Button } from '@/components/ui/button';
import { ClampedText } from '@/components/ui/ClampedText';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/use-auth';
import { useChartPrefs, type ChartRange } from '@/hooks/use-chart-prefs';
import { useClock } from '@/hooks/use-clock';
import { useEarningsHistory } from '@/hooks/use-earnings-history';
import { useHoldingPurchases, useHoldingSales, useHoldings } from '@/hooks/use-holdings';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { useSize } from '@/hooks/use-size';
import { useStockQuote } from '@/hooks/use-stock-price';
import { WHY_TODAY_MIN_MOVE, whyBullets } from '@/lib/ai/why-today-shared';
import { etDayKey, lastTradingDays } from '@/lib/charts/intraday-axis';
import { fmtClockDate, fmtClockTime, fmtTradingDate } from '@/lib/dates/clock';
import { statementLabel, type FiscalTag } from '@/lib/finance/fiscal-label';
import { direction } from '@/lib/holdings/day-move';
import { buildTransactionMarkers } from '@/lib/holdings/transaction-markers';
import { cn } from '@/lib/utils';
import { glyph, toneClass } from '@/components/holdings-next/format';
import { FullChart } from './FullChart';
import type { Move } from './StockOpening';

const RANGES: ChartRange[] = ['1D', '1W', '1M', '6M', 'YTD', '1Y', '5Y', 'MAX'];
const RANGE_BUTTON: Partial<Record<ChartRange, string>> = { '1W': '5D', MAX: 'ALL' };
const INTRADAY = new Set<ChartRange>(['1D', '1W', '1M']);
/** Ranges drawn from one bar a day: a bar's move is a day's move, so these carry the numbered markers. */
const DAILY = new Set<ChartRange>(['6M', 'YTD', '1Y']);
/** At most this many numbered days, the biggest moves in the range. */
const MARKERS = 6;
/** A day under this is no story, whatever else the range did. */
const MARKER_MIN_MOVE = 3;
/** Room above and below the line, so its stroke, end dot and markers are never cut. */
const PAD = 16;

interface Candles { t: number[]; c: number[]; session?: Array<'pre' | 'regular' | 'post'> }
interface Pt { time: number; price: number; session?: 'pre' | 'regular' | 'post' }

/** Same key and response as the old panel's and the ledger's, so they share one fetch. */
function useCandles(ticker: string, range: ChartRange, enabled: boolean) {
  return useQuery<{ success: boolean; candles: Candles | null }>({
    queryKey: ['stock-candles', ticker, range],
    queryFn: async () => {
      const res = await fetch(`/api/stock/${encodeURIComponent(ticker)}/candles?range=${range}`);
      if (!res.ok) throw new Error(`candles ${res.status}`);
      return res.json();
    },
    enabled: enabled && !!ticker,
    staleTime: range === '1D' ? 60 * 1000 : 5 * 60 * 1000,
    refetchInterval: range === '1D' ? 60 * 1000 : false,
    retry: false,
  });
}

const usd = (v: number, digits = 2) => v.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: digits, maximumFractionDigits: digits });
const pctText = (v: number) => `${Math.abs(v).toFixed(1)}%`;

/** About three gridlines on round numbers. */
function niceTicks(min: number, max: number): number[] {
  const raw = (max - min) / 3 || 1;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max; v += step) out.push(v);
  return out;
}

/** Index of the last point at or before `time`, -1 if none. */
function at(times: number[], time: number): number {
  let lo = 0, hi = times.length - 1, hit = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= time) { hit = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return hit;
}

/** The page's one big picture: the price over time, or the business behind it. */
export function StockStage({ ticker, name, move, calm, fund = false, second, price, label }: {
  ticker: string; name: string; move: Move; calm: boolean;
  /** How a price reads: dollars to the cent by default; a currency pair or a tiny coin needs more digits. */
  price?: (v: number, digits?: number) => string;
  /** What the signup line calls it, when the ticker is a slug (XAU-USD reads XAU/USD). */
  label?: string;
  /** An ETF: no earnings marks, and no business view unless `second` replaces it. */
  fund?: boolean;
  /** The second view in place of the business one (the ETF page's "What's inside"). */
  second?: { label: string; render: (toggle: React.ReactNode) => React.ReactNode };
}) {
  const { t } = useTranslation('stock');
  const [view, setView] = useState<'price' | 'business'>('price');
  const [fullOpen, setFullOpen] = useState(false);
  const [range, setRange] = useState<ChartRange>();
  const { prefs } = useChartPrefs();
  const shownRange = range ?? (RANGES.includes(prefs.defaultRange as ChartRange) ? (prefs.defaultRange as ChartRange) : '1D');
  const { isAuthenticated } = useAuth();
  const openSignupGate = useSignupGate();

  const toggle = fund && !second ? null : <ViewToggle view={view} setView={setView} second={second?.label} />;
  return (
    <section aria-label={t('stockNextStageAria', { name })} className="hn-stage relative px-4 pb-5 pt-5 sm:px-6 sm:pb-6 sm:pt-6">
      {view === 'price'
        ? <PriceView ticker={ticker} name={name} move={move} calm={calm} fund={fund} usd={price ?? usd} range={shownRange} setRange={setRange} openFull={() => setFullOpen(true)} toggle={toggle} />
        : second ? second.render(toggle) : <BusinessView ticker={ticker} name={name} toggle={toggle} />}
      {/* The signup hook is what a guest can't get, never the price itself. */}
      {!isAuthenticated && (
        <p className="mt-4 text-xs text-muted-foreground">
          {t('stockPricePanelGuestPitch', { ticker: label ?? ticker })}{' '}
          <button
            type="button"
            onClick={() => openSignupGate({ source: 'stock_price', context: t('stockPricePanelGuestContext', { ticker: label ?? ticker }) })}
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
            {t('stockPricePanelGuestCta')}
          </button>
        </p>
      )}
      <FullChart ticker={ticker} range={shownRange} open={fullOpen} onOpenChange={setFullOpen} />
    </section>
  );
}

function ViewToggle({ view, setView, second }: { view: 'price' | 'business'; setView: (v: 'price' | 'business') => void; second?: string }) {
  const { t } = useTranslation('stock');
  return (
    <div role="group" aria-label={t('stockNextStageView')} className="relative inline-grid shrink-0 grid-cols-2 rounded-full bg-secondary p-[3px]">
      <span aria-hidden className="hn-thumb" style={{ transform: `translateX(${view === 'business' ? 100 : 0}%)` }} />
      {(['price', 'business'] as const).map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === view}
          onClick={() => setView(v)}
          className={cn('hn-hit z-[1] inline-flex h-8 items-center justify-center whitespace-nowrap rounded-full px-4 text-[13px] font-medium transition-colors duration-300', v === view ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}
        >
          {v === 'price' ? t('stockNextViewPrice') : second ?? t('stockNextViewBusiness')}
        </button>
      ))}
    </div>
  );
}

export function StageTitle({ title, sub, toggle }: { title: string | null; sub: string | null; toggle: React.ReactNode }) {
  return (
    <div className="flex flex-col-reverse gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        {title ? <h2 className="text-balance font-(family-name:--font-display) text-2xl font-medium leading-[1.1] tracking-[-0.025em] text-foreground sm:text-[30px] dark:font-semibold">{title}</h2> : <Skeleton className="h-8 w-64 rounded-md" />}
        <p className="mt-1.5 min-h-5 text-sm text-muted-foreground">{sub}</p>
      </div>
      {toggle}
    </div>
  );
}

// ─── The price ────────────────────────────────────────────────────────────────

function PriceView({ ticker, name, move, calm, fund, usd, range, setRange, openFull, toggle }: {
  ticker: string; name: string; move: Move; calm: boolean; fund: boolean; usd: (v: number, digits?: number) => string; range: ChartRange;
  setRange: (r: ChartRange) => void; openFull: () => void; toggle: React.ReactNode;
}) {
  const { t, i18n } = useTranslation('stock');
  const clock = useClock();
  const { isAuthenticated } = useAuth();
  const { open: openAI } = useAIPanel();
  const { prefs } = useChartPrefs();
  const [compare, setCompare] = useState(false);
  const [ranged, setRanged] = useState(false);
  const [hoverAt, setHoverAt] = useState<number | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [plotRef, { w, h }] = useSize();
  const { data: quote } = useStockQuote(ticker);

  const candles = useCandles(ticker, range, true);
  // The S&P 500 over the same days: the sentence under the title, and the dashed line when asked.
  const spy = useCandles('SPY', range, true);

  const points = useMemo<Pt[]>(() => {
    const c = candles.data?.candles;
    if (!c?.t?.length) return [];
    const all = c.t.map((time, i) => ({ time, price: c.c[i], session: c.session?.[i] }));
    const pts = range === '1W' ? lastTradingDays(all, 5) : all;
    // The line ends at the price the headline states, not at the last fetched bar.
    const now = move.price;
    const last = pts[pts.length - 1];
    // In the session the newest bar is today's: one bar further on is now. Outside it
    // the bars and the quote both describe the last session, so they stand as they are.
    if (INTRADAY.has(range) && move.session === 'regular' && move.live && now > 0 && last && pts.length > 1) {
      pts.push({ time: last.time + (last.time - pts[pts.length - 2].time), price: now, session: 'regular' });
    }
    return pts;
  }, [candles.data, range, move.live, move.price, move.session]);

  const n = points.length;
  const times = useMemo(() => points.map((p) => p.time), [points]);
  // Today is measured from the last close, as the headline: before the open the bars are
  // today's pre-market and the last close is the quote's own; otherwise its previous close.
  // Every other range from its first bar.
  const prevClose = (move.session === 'pre-market' ? quote?.c : quote?.pc) ?? 0;
  const base = range === '1D' && prevClose > 0 ? prevClose : points[0]?.price ?? 0;
  const last = points[n - 1];
  const rangePct = last && base > 0 ? (last.price / base - 1) * 100 : 0;
  const dir = direction(rangePct, 1);

  const spyLine = useMemo(() => {
    const s = spy.data?.candles;
    if (!s?.t?.length || !n) return null;
    const j0 = Math.max(at(s.t, points[0].time), 0);
    const start = s.c[j0];
    const values = points.map((p) => { const j = at(s.t, p.time); return j < 0 ? undefined : (s.c[j] / start - 1) * 100; });
    return { values, pct: values[n - 1] ?? null };
  }, [spy.data, points, n]);

  // Numbered days: the biggest daily moves in the range.
  const markers = useMemo(() => {
    if (!DAILY.has(range) || n < 3) return [];
    const moves = points.slice(1).map((p, k) => ({ i: k + 1, pct: (p.price / points[k].price - 1) * 100 }))
      .filter((m) => Math.abs(m.pct) >= Math.max(MARKER_MIN_MOVE, WHY_TODAY_MIN_MOVE));
    return moves.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct)).slice(0, MARKERS).sort((a, b) => a.i - b.i);
  }, [points, n, range]);

  const { data: storyData } = useQuery<{ stories: Record<string, { text: string; changePct: number }> }>({
    queryKey: ['move-stories', ticker, i18n.language],
    queryFn: async () => {
      const res = await fetch(`/api/stock/${encodeURIComponent(ticker)}/move-stories?lang=${i18n.language}`);
      if (!res.ok) throw new Error(`stories ${res.status}`);
      return res.json();
    },
    enabled: isAuthenticated && markers.length > 0,
    staleTime: 30 * 60 * 1000,
    retry: false,
  });

  const { data: earnings } = useEarningsHistory(ticker, !fund);
  const reportDays = useMemo(() => new Set((earnings ?? []).map((e) => e.date)), [earnings]);
  const earningsMarks = useMemo(() => {
    if (!prefs.showEarnings || range === '1D' || !n) return [];
    const first = etDayKey(points[0].time);
    const lastDay = etDayKey(points[n - 1].time);
    return [...reportDays].filter((d) => d >= first && d <= lastDay)
      .map((d) => ({ day: d, i: Math.max(at(times, Math.floor(Date.parse(`${d}T21:00:00Z`) / 1000)), 0) }));
  }, [prefs.showEarnings, range, reportDays, points, times, n]);

  const { data: holdings } = useHoldings({ includeClosed: true });
  const { data: sales } = useHoldingSales();
  const { data: purchases } = useHoldingPurchases();
  const trades = useMemo(() => {
    if (!prefs.showTransactions || !n) return [];
    const mine = (s: string) => s.toUpperCase() === ticker.toUpperCase();
    const holding = holdings?.find((x) => mine(x.symbol));
    return buildTransactionMarkers(holding, (sales ?? []).filter((s) => mine(s.symbol)), (purchases ?? []).filter((p) => mine(p.symbol)))
      .filter((m) => m.tsSeconds >= times[0] && m.tsSeconds <= times[n - 1] + 86_400)
      .map((m) => ({ ...m, i: Math.max(at(times, m.tsSeconds), 0) }));
  }, [prefs.showTransactions, holdings, sales, purchases, ticker, times, n]);

  // Scale: the line, the comparison and (today) yesterday's close all in view.
  const scale = useMemo(() => {
    const values = points.map((p) => p.price);
    if (compare && spyLine) spyLine.values.forEach((v) => v !== undefined && values.push(points[0].price * (1 + v / 100)));
    if (range === '1D' && prevClose > 0) values.push(prevClose);
    trades.forEach((m) => values.push(m.price));
    const lo = Math.min(...values), hi = Math.max(...values);
    const padV = (hi - lo) * 0.06 || hi * 0.01 || 1;
    const min = lo - padV, max = hi + padV;
    return { min, max, x: (i: number) => (n > 1 ? (i / (n - 1)) * w : 0), y: (v: number) => PAD + (1 - (v - min) / (max - min || 1)) * (h - 2 * PAD) };
  }, [points, compare, spyLine, range, prevClose, trades, n, w, h]);
  const ticks = useMemo(() => (n ? niceTicks(scale.min, scale.max) : []), [scale, n]);

  const pathOf = (value: (i: number) => number | undefined, keep: (i: number) => boolean = () => true) => {
    let d = '', pen = false;
    for (let i = 0; i < n; i++) {
      const v = value(i);
      if (v === undefined || !keep(i)) { pen = false; continue; }
      d += `${pen ? 'L' : 'M'}${scale.x(i).toFixed(1)} ${scale.y(v).toFixed(1)}`;
      pen = true;
    }
    return d;
  };
  // Before and after hours drawn faint beside a regular session; a chart of only one is just the line.
  const hasSessions = points.some((p) => p.session && p.session !== 'regular') && points.some((p) => p.session === 'regular');
  const line = pathOf((i) => points[i].price, (i) => !hasSessions || points[i].session === 'regular' || points[i].session === undefined
    || (i > 0 && points[i - 1].session === 'regular'));
  const dimLine = hasSessions ? pathOf((i) => points[i].price) : '';
  const benchLine = compare && spyLine ? pathOf((i) => { const v = spyLine.values[i]; return v === undefined ? undefined : points[0].price * (1 + v / 100); }) : '';

  const hover = hoverAt !== null && n > 0 ? Math.min(hoverAt, n - 1) : null;
  const read = hover === null ? null : points[hover];
  const year = range === '1Y' || range === '5Y' || range === 'MAX';
  const moment = (p: Pt, long: boolean) => {
    const date = new Date(p.time * 1000);
    if (INTRADAY.has(range)) {
      const day = fmtClockDate(date, { weekday: 'short', month: 'short', day: 'numeric' }, clock);
      return range === '1D' ? fmtClockTime(date, clock) : long ? `${day}, ${fmtClockTime(date, clock)}` : fmtClockDate(date, { month: 'short', day: 'numeric' }, clock);
    }
    return fmtTradingDate(date, { month: 'short', day: 'numeric', ...((year || long) && { year: 'numeric' }) }, clock);
  };
  const changeFrom = (p: Pt) => (base > 0 ? (p.price / base - 1) * 100 : 0);

  const scrub = (e: PointerEvent<HTMLDivElement>) => {
    if (n < 2) return;
    const box = e.currentTarget.getBoundingClientRect();
    setHoverAt(Math.round(Math.min(Math.max((e.clientX - box.left) / box.width, 0), 1) * (n - 1)));
  };
  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? Math.max(1, Math.round(n / 10)) : 1;
    const from = hover ?? n - 1;
    const to = { ArrowLeft: from - step, ArrowRight: from + step, Home: 0, End: n - 1 }[e.key];
    if (to === undefined || n < 2) return;
    e.preventDefault();
    setHoverAt(Math.min(Math.max(to, 0), n - 1));
  };

  const pending = candles.isPending;
  const ready = !pending && !candles.isError && n > 1;
  const period = range === 'MAX' && n ? t('stockNextPeriod_MAX', { year: fmtTradingDate(new Date(points[0].time * 1000), { year: 'numeric' }, clock) }) : range === '1D' && move.session === 'pre-market' ? t('stockNextPeriod_1DPre') : range === '1D' && (move.session === 'closed' || move.session === 'overnight') ? t('stockNextPeriod_1DLast') : t(`stockNextPeriod_${range}`);
  const title = ready ? t(`stockNextStage_${dir}`, { pct: pctText(rangePct), period }) : pending ? null : t('stockNextStageNoChart', { name });
  const spyPct = spyLine?.pct;
  const sub = ready && spyPct != null
    ? t(compare ? (spyPct >= 0 ? 'stockNextStageSpLineUp' : 'stockNextStageSpLineDown') : (spyPct >= 0 ? 'stockNextStageSpUp' : 'stockNextStageSpDown'), { pct: pctText(spyPct) })
    : null;

  const pick = picked !== null ? markers[picked] : undefined;
  const pickDay = pick ? etDayKey(points[pick.i].time) : '';
  const story = pick ? storyData?.stories?.[pickDay] : undefined;
  const pickDate = pick ? fmtTradingDate(new Date(points[pick.i].time * 1000), { month: 'long', day: 'numeric', year: 'numeric' }, clock) : '';
  const stroke = { up: 'var(--gain)', down: 'var(--loss)', flat: 'var(--muted-foreground)' }[dir];

  return (
    <>
      <StageTitle title={title} sub={sub} toggle={toggle} />

      <div className="mt-4 flex min-h-6 items-center text-[13px] text-muted-foreground">
        {ready && (read ? (
          <p className="tabular-nums">
            <span className="font-semibold text-foreground">{moment(read, true)}</span>{' '}
            <span className="text-foreground">{usd(read.price)}</span>{' '}
            <span className={toneClass(direction(changeFrom(read), 2))}><span aria-hidden>{glyph(direction(changeFrom(read), 2))}</span> {pctText(changeFrom(read))}</span>
            {read.session && read.session !== 'regular' && <span> · {t(read.session === 'pre' ? 'stockNextPre' : 'stockNextAfter')}</span>}
          </p>
        ) : (
          <p>
            <span className="pointer-coarse:hidden">{t(markers.length ? 'stockNextChartHintMarkers' : 'stockNextChartHint')}</span>
            <span className="hidden pointer-coarse:inline">{t(markers.length ? 'stockNextChartHintMarkersTouch' : 'stockNextChartHintTouch')}</span>
          </p>
        ))}
      </div>

      <div className="relative mt-2 sm:mr-14">
        <div ref={plotRef} className="relative h-[240px] sm:h-[300px]">
          {pending && <Skeleton className="absolute inset-0 rounded-xl" />}
          {!pending && candles.isError && (
            <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center text-sm text-(--body)">
              {t('stockNextChartFailed')}
              <Button variant="outline" size="sm" onClick={() => candles.refetch()}>{t('stockNextRetry')}</Button>
            </div>
          )}
          {!pending && !candles.isError && n < 2 && (
            <p className="absolute inset-0 flex items-center justify-center text-center text-sm text-muted-foreground">{t('stockNextChartEmpty')}</p>
          )}
          {ready && w > 0 && (
            <>
              {ticks.map((v) => (
                <div key={v} aria-hidden className="absolute inset-x-0 border-t border-border" style={{ top: scale.y(v) }}>
                  <span className="absolute left-full top-[-9px] hidden whitespace-nowrap pl-2.5 text-xs leading-[18px] tabular-nums text-muted-foreground sm:block">{usd(v, v >= 100 ? 0 : 2)}</span>
                </div>
              ))}
              <div
                role="slider"
                tabIndex={0}
                aria-label={t('stockNextChartAria', { name, period })}
                aria-valuemin={0}
                aria-valuemax={n - 1}
                aria-valuenow={hover ?? n - 1}
                aria-valuetext={`${moment(read ?? last!, true)}, ${usd((read ?? last!).price)}`}
                onPointerDown={scrub}
                onPointerMove={scrub}
                onPointerLeave={() => setHoverAt(null)}
                onPointerCancel={() => setHoverAt(null)}
                onKeyDown={onKey}
                onBlur={() => setHoverAt(null)}
                className={cn('absolute inset-0 cursor-crosshair touch-pan-y select-none rounded-lg transition-opacity duration-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring')}
              >
                <svg aria-hidden width={w} height={h} className={cn('absolute inset-0 overflow-visible', calm && !ranged && 'hn-still')}>
                  {range === '1D' && prevClose > 0 && (
                    <line x1="0" x2={w} y1={scale.y(prevClose)} y2={scale.y(prevClose)} stroke="var(--muted-foreground)" strokeOpacity="0.6" strokeDasharray="2 4" />
                  )}
                  {benchLine && <path className="hn-bench" d={benchLine} fill="none" stroke="var(--muted-foreground)" strokeWidth="1.5" strokeDasharray="3 5" strokeLinejoin="round" />}
                  {dimLine && <path d={dimLine} fill="none" stroke="var(--muted-foreground)" strokeOpacity="0.55" strokeWidth="1.75" strokeLinejoin="round" />}
                  <path key={`line-${range}`} className="hn-line" d={line} pathLength="1" fill="none" stroke={stroke} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
                  {earningsMarks.map((m) => (
                    <g key={m.day}>
                      <line x1={scale.x(m.i)} x2={scale.x(m.i)} y1={h - 10} y2={h} stroke="var(--muted-foreground)" strokeWidth="1.5" />
                      <text x={scale.x(m.i)} y={h - 14} textAnchor="middle" fontSize="10" fontWeight="600" fill="var(--muted-foreground)">E</text>
                    </g>
                  ))}
                  {trades.map((m, k) => (
                    <g key={k}>
                      <circle cx={scale.x(m.i)} cy={scale.y(m.price)} r="7" fill="var(--card)" stroke={m.kind === 'buy' ? 'var(--gain)' : 'var(--loss)'} strokeWidth="1.75" />
                      <text x={scale.x(m.i)} y={scale.y(m.price) + 3.5} textAnchor="middle" fontSize="9" fontWeight="700" fill={m.kind === 'buy' ? 'var(--gain)' : 'var(--loss)'}>{t(m.kind === 'buy' ? 'stockNextTradeBuy' : 'stockNextTradeSell')}</text>
                    </g>
                  ))}
                  {read ? (
                    <>
                      <line x1={scale.x(hover!)} x2={scale.x(hover!)} y1="0" y2={h} stroke="var(--muted-foreground)" strokeOpacity="0.5" />
                      <circle cx={scale.x(hover!)} cy={scale.y(read.price)} r="6" fill={stroke} stroke="var(--card)" strokeWidth="3" />
                    </>
                  ) : (
                    <g key={range} className="hn-end">
                      {move.live && <circle className="hn-pulse" cx={scale.x(n - 1)} cy={scale.y(last!.price)} r="4" fill={stroke} />}
                      <circle cx={scale.x(n - 1)} cy={scale.y(last!.price)} r="5.5" fill={stroke} stroke="var(--card)" strokeWidth="3" />
                    </g>
                  )}
                </svg>
              </div>
              {/* Numbered big days, above the scrubber so a tap lands on them. */}
              {markers.map((m, k) => {
                const day = fmtTradingDate(new Date(points[m.i].time * 1000), { month: 'short', day: 'numeric' }, clock);
                const d = direction(m.pct, 1);
                return (
                  <button
                    key={m.i}
                    type="button"
                    aria-pressed={picked === k}
                    aria-label={t(`stockNextMarkerAria_${d}`, { day, pct: pctText(m.pct) })}
                    onClick={() => setPicked(picked === k ? null : k)}
                    className="group absolute z-[2] -m-[22px] grid size-11 place-items-center"
                    style={{ left: scale.x(m.i), top: scale.y(points[m.i].price) + (m.pct >= 0 ? -16 : 16) }}
                  >
                    <span className={cn('grid size-[24px] place-items-center rounded-full border-[1.5px] text-[12px] font-semibold tabular-nums transition-[background-color,color,transform] duration-200 motion-reduce:transition-none',
                      picked === k ? 'scale-125 border-foreground bg-foreground text-background' : 'border-muted-foreground bg-card text-foreground group-hover:border-foreground')}>
                      {k + 1}
                    </span>
                  </button>
                );
              })}
            </>
          )}
        </div>
      </div>

      <div className="mt-2 flex min-h-4 justify-between text-[11px] tabular-nums text-muted-foreground sm:mr-14">
        {ready && <><span>{moment(points[0], false)}</span><span>{moment(last!, false)}</span></>}
      </div>

      {pick && (
        <div aria-live="polite" className="mt-5 grid gap-4 border-t border-border pt-5 sm:grid-cols-[200px_1fr_auto] sm:gap-8">
          <div className="tabular-nums">
            <p className={cn('font-(family-name:--font-display) text-4xl font-medium tracking-[-0.03em] dark:font-semibold', toneClass(direction(pick.pct, 1)))}><span aria-hidden className="text-[0.6em] align-[0.16em]">{glyph(direction(pick.pct, 1))}</span> {pctText(pick.pct)}</p>
            <p className="mt-1.5 text-sm text-muted-foreground">{t('stockNextMarkerClosed', { date: pickDate, price: usd(points[pick.i].price) })}</p>
          </div>
          <div className="min-w-0 text-[15px] leading-relaxed text-(--body)">
            {story ? (
              <ClampedText lines={4}>{whyBullets(story.text).join(' ')}</ClampedText>
            ) : (
              <p>{t(reportDays.has(pickDay) ? 'stockNextMarkerResults' : 'stockNextMarkerNoStory')}</p>
            )}
            <button
              type="button"
              onClick={() => openAI({ query: t('stockNextMarkerAsk', { name, ticker, date: pickDate, pct: `${pick.pct >= 0 ? '+' : '-'}${pctText(pick.pct)}` }) })}
              className="mt-3 text-sm font-medium text-foreground underline underline-offset-4 decoration-border hover:decoration-foreground"
            >
              {t(story ? 'stockNextAskFollowUp' : 'stockNextMarkerAskBull')}
            </button>
            {story && <p className="mt-2 text-xs text-muted-foreground">{t('stockNextMarkerSource')}</p>}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="icon" className="rounded-full" aria-label={t('stockNextMarkerPrev')} disabled={picked === 0} onClick={() => setPicked((p) => Math.max((p ?? 0) - 1, 0))}>
              <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5.5L8.5 12l6.5 6.5" /></svg>
            </Button>
            <Button variant="outline" size="icon" className="rounded-full" aria-label={t('stockNextMarkerNext')} disabled={picked === markers.length - 1} onClick={() => setPicked((p) => Math.min((p ?? 0) + 1, markers.length - 1))}>
              <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5.5l6.5 6.5L9 18.5" /></svg>
            </Button>
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div role="group" aria-label={t('stockNextChartRange')} className="flex flex-wrap gap-1">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={r === range}
              onClick={() => { if (r !== range) { setRanged(true); setPicked(null); setHoverAt(null); } setRange(r); }}
              className={cn('hn-hit h-7 rounded-full px-2.5 text-xs font-medium tabular-nums transition-colors sm:px-3', r === range ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}
            >
              {RANGE_BUTTON[r] ?? r}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!ready}
            aria-pressed={compare}
            onClick={() => setCompare((v) => !v)}
            className={cn('hn-hit inline-flex h-7 items-center gap-2 rounded-full border border-border px-3 text-xs font-medium transition-colors disabled:opacity-50', compare ? 'bg-muted text-foreground' : 'text-(--body) hover:border-muted-foreground')}
          >
            <span aria-hidden className="w-3.5 border-t-[1.5px] border-dashed border-muted-foreground" />
            {t(compare ? 'stockNextCompareHide' : 'stockNextCompare')}
          </button>
          <button
            type="button"
            onClick={openFull}
            className="hn-hit inline-flex h-7 items-center gap-2 rounded-full border border-border px-3 text-xs font-medium text-(--body) transition-colors hover:border-muted-foreground"
          >
            <svg aria-hidden viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" /></svg>
            {t('stockNextFullChart')}
          </button>
        </div>
      </div>
      {compare && ready && spy.isError && <p role="alert" className="mt-2 text-xs text-destructive">{t('stockNextCompareFailed')}</p>}

      {range === '1D' && quote && (quote.o > 0 || quote.h > 0) && (
        <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-1 border-t border-border pt-3 text-xs tabular-nums text-muted-foreground">
          {([['stockPricePanelOpenLabel', quote.o], ['stockPricePanelHighLabel', quote.h], ['stockPricePanelLowLabel', quote.l], ['stockPricePanelPrevCloseLabel', quote.pc]] as const)
            .filter(([, v]) => v > 0)
            .map(([k, v]) => <div key={k} className="flex gap-1.5"><dt>{t(k)}</dt><dd className="text-foreground">{usd(v)}</dd></div>)}
        </dl>
      )}
    </>
  );
}

// ─── The business ─────────────────────────────────────────────────────────────

interface IncomeRow { fiscal_date: string; fiscal?: FiscalTag | null; revenue?: number | null }

function BusinessView({ ticker, name, toggle }: { ticker: string; name: string; toggle: React.ReactNode }) {
  const { t } = useTranslation('stock');
  const locale = useIntlLocale();
  // Same key and request as the Financials section's first tab, so they share one fetch.
  const { data, isPending, isError, refetch } = useQuery<{ success: boolean; data?: unknown; currency?: string }>({
    queryKey: ['stock-financials', ticker, 'income', 'quarterly'],
    queryFn: async () => {
      const res = await fetch(`/api/stock/${ticker}/financials?type=income&period=quarterly`);
      if (!res.ok) throw new Error(`financials ${res.status}`);
      return res.json();
    },
    staleTime: 15 * 60 * 1000,
  });

  const inUsd = !data?.currency || data.currency === 'USD';
  const rows = data?.success && inUsd && Array.isArray(data.data)
    ? (data.data as IncomeRow[]).filter((r) => typeof r.revenue === 'number' && r.revenue > 0).slice(0, 5).reverse()
    : [];
  const latest = rows[rows.length - 1]?.revenue ?? 0;
  // Across the bars shown: four quarters apart is a year.
  const span = rows.length - 1;
  const growth = span > 0 && rows[0].revenue ? (latest / rows[0].revenue - 1) * 100 : null;
  const max = Math.max(...rows.map((r) => r.revenue ?? 0), 1);
  const money = (v: number) => `$${new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(v)}`;

  const title = isPending ? null
    : !rows.length ? t('stockNextBizNone', { name })
    : growth == null ? t('stockNextBizTitle')
    : t(`stockNextBiz${growth >= 0 ? 'Up' : 'Down'}${span === 4 ? '' : 'Quarters'}`, { pct: Math.abs(growth) >= 100 ? `${Math.round(Math.abs(growth))}%` : pctText(growth), count: span });

  return (
    <>
      <StageTitle title={title} sub={rows.length ? t('stockNextBizSub') : null} toggle={toggle} />
      <div className="mt-6 h-[300px] sm:h-[340px]">
        {isPending && <Skeleton className="h-full rounded-xl" />}
        {isError && (
          <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 text-sm text-(--body)">
            {t('stockNextBizFailed')}
            <Button variant="outline" size="sm" onClick={() => refetch()}>{t('stockNextRetry')}</Button>
          </div>
        )}
        {rows.length > 0 && (
          <div className="flex h-full flex-col">
            <ol className="grid flex-1 items-end border-b border-border" style={{ gridTemplateColumns: `repeat(${rows.length}, minmax(0, 1fr))` }}>
              {rows.map((r, i) => (
                <li key={r.fiscal_date} className="flex h-full flex-col items-center justify-end">
                  <span className={cn('pb-2 text-sm font-medium tabular-nums', i === rows.length - 1 ? 'text-foreground' : 'text-(--body)')}>{money(r.revenue!)}</span>
                  <span
                    aria-hidden
                    className={cn('w-6 origin-bottom rounded-t-[4px] sm:w-8', i === rows.length - 1 ? 'bg-foreground' : 'bg-muted-foreground/60')}
                    style={{ height: `${((r.revenue ?? 0) / max) * 80}%` }}
                  />
                  <span className="sr-only">{statementLabel(t, r, false)}</span>
                </li>
              ))}
            </ol>
            <div aria-hidden className="grid pt-2.5 text-center text-xs tabular-nums text-muted-foreground" style={{ gridTemplateColumns: `repeat(${rows.length}, minmax(0, 1fr))` }}>
              {rows.map((r) => <span key={r.fiscal_date}>{statementLabel(t, r, false)}</span>)}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
