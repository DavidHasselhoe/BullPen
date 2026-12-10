'use client';

import { memo, useState, useCallback, useMemo, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useReducedMotion } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyState } from '@/components/ui/EmptyState';
import { ControlSelect } from '@/components/ui/ControlSelect';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { StockMark } from '@/components/company/StockMark';
import { PriceUpIcon } from '@/components/icons/price-up';
import { PriceDownIcon } from '@/components/icons/price-down';
import { LeaderboardIcon } from '@/components/icons/leaderboard';
import { HeatmapIcon } from '@/components/icons/heatmap';
import { ErrorIcon } from '@/components/icons/error';
import { SearchIcon } from '@/components/icons/search';
import { CloseIcon } from '@/components/icons/close';
import { ToolPage, ToolHeader } from '@/components/tools/ToolHeader';
import { useHeatmapStream } from '@/hooks/use-heatmap-stream';
import { useHoldings } from '@/hooks/use-holdings';
import { useAuth } from '@/components/auth/AuthProvider';
import { cn } from '@/lib/utils';
import { slugToAssetPath } from '@/lib/assets/asset-type';
import { todayET } from '@/lib/dates/calendar-format';
import {
  squarify,
  heatFill,
  colorScore,
  pctFromHigh,
  NOT_RATED_FILL,
  MOVE_SCALE,
  type ColorBy,
  type Timeframe,
  type Rect,
} from '@/lib/heatmap/layout';
import type { HeatmapResponse, HeatmapStock } from '@/app/api/tools/heatmap/route';
import type { Session } from '@/app/api/market/heatmap/stream/route';

import { fmtClockTime } from '@/lib/dates/clock';
import { useClock } from '@/hooks/use-clock';
import { useIsOvernight } from '@/hooks/use-trading-session';
import { OvernightBadge, OvernightNotice } from '@/components/market/OvernightNotice';

type HeatmapMode = 'sp500' | 'my-stocks';

/** A snapshot stock with the live stream's numbers merged over it. */
interface LiveStock extends HeatmapStock {
  volume?: number;
  /** The move over the chosen timeframe (today's change for 1D); null when there is no base close. */
  move: number | null;
}

const TIMEFRAMES: Timeframe[] = ['1D', '1W', '1M', 'YTD'];

function moveOver(tf: Timeframe, s: HeatmapStock): number | null {
  if (tf === '1D') return s.change;
  const base = s.closes?.[tf];
  return base && base > 0 && s.price > 0 ? (s.price / base - 1) * 100 : null;
}

// ─── Formatting ─────────────────────────────────────────────────────────────

const MINUS = '−';

function fmtSignedPct(v: number, digits = 2): string {
  const s = Math.abs(v).toFixed(digits);
  if (Number(s) === 0) return `${(0).toFixed(digits)}%`;
  return `${v > 0 ? '+' : MINUS}${s}%`;
}

function fmtUsd(v: number): string {
  return `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtSignedUsd(v: number): string {
  return `${v >= 0 ? '+' : MINUS}${fmtUsd(Math.abs(v))}`;
}

function fmtVolume(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(0)}K`;
  return v.toString();
}

/** Date-only value: noon UTC so no time zone shifts the day. */
function fmtDay(d: string, lang: string, weekday = true): string {
  return new Date(`${d}T12:00:00Z`).toLocaleDateString(lang, {
    weekday: weekday ? 'short' : undefined,
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

/** The API only sends dates up to 7 days out; a cached board can hold one already past. */
function reportsSoon(s: HeatmapStock, today: string): boolean {
  return !!s.earningsDate && s.earningsDate >= today;
}

/** The value a tile prints for the chosen Color by metric. '' when there is none. */
function tileValue(mode: ColorBy, s: LiveStock, t: TFunction): string {
  switch (mode) {
    case 'today':
      return s.move == null ? '' : fmtSignedPct(s.move);
    case 'high': {
      const d = pctFromHigh(s);
      if (d == null) return '';
      if (d > -0.5) return t('heatmapAtHigh', 'At high');
      return `${MINUS}${Math.abs(d).toFixed(Math.abs(d) < 10 ? 1 : 0)}%`;
    }
    case 'health':
      return s.healthScore == null ? '' : String(Math.round(s.healthScore));
    case 'yield':
      return `${((s.dividendYield ?? 0) * 100).toFixed(1)}%`;
    case 'pe':
      return s.pe == null || s.pe <= 0 ? '' : s.pe.toFixed(0);
  }
}

/** One plain sentence about the chosen metric, for the tooltip and the phone card. */
function metricSentence(mode: ColorBy, s: LiveStock, t: TFunction, tf: Timeframe): string | null {
  switch (mode) {
    case 'today': {
      if (tf === '1D') return null;
      if (s.move == null) return t('heatmapNoBaseClose', 'No closing price on file for the start of this period');
      const pct = fmtSignedPct(s.move);
      if (tf === '1W') return t('heatmapMove1W', 'Past week: {{pct}}', { pct });
      if (tf === '1M') return t('heatmapMove1M', 'Past month: {{pct}}', { pct });
      return t('heatmapMoveYTD', 'Year to date: {{pct}}', { pct });
    }
    case 'high': {
      const d = pctFromHigh(s);
      if (d == null) return t('heatmapNoHighData', 'No 52-week high on file');
      if (d > -0.5) return t('heatmapNearHigh', 'At its 52-week high');
      return t('heatmapBelowHigh', '{{pct}}% below its 52-week high', {
        pct: Math.abs(d).toFixed(1),
      });
    }
    case 'health':
      return s.healthScore == null
        ? t('heatmapHealthNotRated', 'Health Score: not rated')
        : t('heatmapHealthValue', 'Health Score: {{score}} of 100', {
            score: Math.round(s.healthScore),
          });
    case 'yield':
      return (s.dividendYield ?? 0) > 0
        ? t('heatmapYieldValue', 'Dividend yield: {{pct}}%', {
            pct: ((s.dividendYield ?? 0) * 100).toFixed(2),
          })
        : t('heatmapNoDividend', 'Pays no dividend');
    case 'pe':
      return s.pe == null || s.pe <= 0
        ? t('heatmapNoPe', 'No P/E: losing money, or no data')
        : t('heatmapPeValue', 'P/E ratio: {{pe}}', { pe: s.pe.toFixed(1) });
  }
}

// ─── Session badge ────────────────────────────────────────────────────────────

function sessionLabel(session: Session, t: TFunction): string | null {
  if (session === 'pre') return t('heatmapPreMarket', 'Pre-Market');
  if (session === 'post') return t('heatmapPostMarket', 'After-Hours');
  return null;
}

function SessionBadge({ session, connected, overnight }: { session: Session; connected: boolean; overnight: boolean }) {
  const { t } = useTranslation('tools');

  if (!connected) {
    return (
      <div className="flex items-center gap-1.5 rounded-full border border-border bg-background/80 px-2.5 py-1 text-xs font-medium text-muted-foreground">
        <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
        {t('heatmapReconnecting', 'Reconnecting')}
      </div>
    );
  }

  if (session === 'regular') {
    return (
      <div className="flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
        {t('heatmapLive', 'Live')}
      </div>
    );
  }
  if (session === 'pre' || session === 'post') {
    return (
      <div className="flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-500">
        <span className="h-2 w-2 rounded-full bg-amber-500" />
        {sessionLabel(session, t)}
      </div>
    );
  }
  // The stream has no overnight prices and calls it closed; the clock knows better.
  if (overnight) return <OvernightBadge />;
  return (
    <div className="flex items-center gap-1.5 rounded-full border border-border bg-background/80 px-2.5 py-1 text-xs font-medium text-muted-foreground">
      <span className="h-2 w-2 rounded-full bg-muted-foreground/40" />
      {t('heatmapMarketClosed', 'Not live')}
    </div>
  );
}

// ─── Tile ─────────────────────────────────────────────────────────────────────

type MarkKind = 'owned' | 'earnings';

/** Width of a StockMark with its label. 11px semibold runs ~6.2px a character, CJK the full 11. */
function markWidth(label: string): number {
  return [...label].reduce((w, c) => w + (c > '\u2e80' ? 11 : 6.2), 30);
}

/** Largest font (px) at which `text` fits in `width`, or 0 below 10px: dropped beats clipped. */
function fitFont(text: string, width: number, max: number, charEm: number): number {
  const size = Math.min(max, Math.floor((width - 6) / (Math.max(1, text.length) * charEm)));
  return size >= 10 ? size : 0;
}

// Every prop is a primitive so memo skips the ~500 tiles a price tick didn't touch.
const Tile = memo(function Tile({
  ticker,
  name,
  logoUrl,
  x,
  y,
  w,
  h,
  fill,
  value,
  dimmed,
  highlighted,
  owned,
  earnings,
}: {
  ticker: string;
  name: string;
  logoUrl: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  value: string;
  dimmed: boolean;
  highlighted: boolean;
  /** The words for each mark, or '' when the stock doesn't have it. */
  owned: string;
  earnings: string;
}) {
  // Big tile: logo, ticker and value. Medium: logo and value. Small: logo only.
  const big = w >= 64 && h >= 60;
  const medium = !big && w >= 36 && h >= 36;
  const small = !big && !medium && w >= 14 && h >= 14;
  const m = Math.min(w, h);
  const fullLogo = big
    ? Math.round(Math.min(36, Math.max(18, m * 0.32)))
    : medium
      ? Math.round(Math.min(24, Math.max(12, Math.min(w, h - 15) * 0.6)))
      : Math.round(Math.min(22, Math.max(10, m - 6)));
  // Geist Sans bold caps run ~0.68em a character, Geist Mono 0.6em.
  const tickerSize = big ? fitFont(ticker, w, 18, 0.68) : 0;
  const valueSize = big || medium ? fitFont(value, w, 14, 0.6) : 0;
  // Marks sit in the top corners, spelled out when there is room above the logo.
  // A logo-only tile lines them up beside a smaller logo, or instead of it when
  // both won't fit. Under 14px there is no mark: the legend buttons pick those out.
  const markWords =
    h >= 128 && w >= 12 + (owned ? markWidth(owned) : 0) + (earnings ? markWidth(earnings) : 0);
  const markSize = markWords ? 20 : big ? 18 : medium ? 14 : 11;
  const inline = small && !!(owned || earnings);
  const long = Math.max(w, h);
  const logo = inline ? Math.min(fullLogo, Math.round(long - (owned && earnings ? 30 : 17))) : fullLogo;
  const corner = big ? 'top-1' : 'top-0.5';

  return (
    <div
      data-ticker={ticker}
      className={cn(
        'absolute flex cursor-pointer select-none flex-col items-center justify-center gap-0.5 overflow-hidden rounded-[3px] text-white',
        inline && w > h && 'flex-row',
        'transition-opacity duration-150 hover:z-10 hover:outline hover:outline-2 hover:-outline-offset-2 hover:outline-white/80',
        dimmed && 'opacity-30'
      )}
      style={{
        left: x + 0.5,
        top: y + 0.5,
        width: Math.max(0, w - 1),
        height: Math.max(0, h - 1),
        background: fill,
        // Page ink, not white: a 6px sliver with a white edge would vanish into a light page.
        boxShadow: highlighted ? `inset 0 0 0 ${m < 24 ? 2 : 3}px var(--foreground)` : undefined,
        touchAction: 'manipulation',
      }}
    >
      {(big || medium || small) && (!inline || logo >= 12) && (
        <CompanyLogo name={name} ticker={ticker} logoUrl={logoUrl} size={logo} loading="eager" decorative />
      )}
      {tickerSize > 0 && (
        <span className="font-sans font-bold leading-tight" style={{ fontSize: tickerSize }}>
          {ticker}
        </span>
      )}
      {valueSize > 0 && value && (
        <span className="font-mono font-medium leading-tight tabular-nums" style={{ fontSize: valueSize }}>
          {value}
        </span>
      )}
      {(owned || earnings) && (
        <span className="sr-only">{[tickerSize > 0 ? '' : ticker, owned, earnings].filter(Boolean).join(', ')}</span>
      )}
      {(big || medium || small) && (
        <>
          {owned && (
            <span aria-hidden className={cn('flex', !inline && ['absolute', corner, big ? 'left-1' : 'left-0.5'])}>
              <StockMark kind="owned" size={markSize} label={markWords ? owned : undefined} />
            </span>
          )}
          {/* Owned wins when a tiny tile fits only one. */}
          {earnings && !(inline && owned && long < 28) && (
            <span aria-hidden className={cn('flex', !inline && ['absolute', corner, big ? 'right-1' : 'right-0.5'])}>
              <StockMark kind="earnings" size={markSize} label={markWords ? earnings : undefined} />
            </span>
          )}
        </>
      )}
    </div>
  );
});

// ─── Map ─────────────────────────────────────────────────────────────────────

const HEADER_H = 18;
const SECTOR_GAP = 2;

/** For a header too narrow for the full name: a phone squeezed "Consumer Staples" to "C.". */
const SHORT_SECTOR: Record<string, string> = {
  'Information Technology': 'Tech',
  'Health Care': 'Health',
  Financials: 'Finance',
  'Consumer Discretionary': 'Cons. Disc.',
  Industrials: 'Industry',
  'Communication Services': 'Comms',
  'Consumer Staples': 'Staples',
  'Real Estate': 'Property',
  Materials: 'Materials',
  Utilities: 'Utilities',
  Energy: 'Energy',
};

/** Full name, else the short one, else the short one without the %: whichever fits first.
 *  11px semibold caps run ~7.4px a character; the % beside it needs ~52px. */
function sectorLabel(name: string, width: number, withPct: boolean): { label: string; pct: boolean } {
  const fits = (text: string, pct: boolean) => text.length * 7.4 <= width - 8 - (pct ? 52 : 0);
  const short = SHORT_SECTOR[name] ?? name;
  if (fits(name, withPct)) return { label: name, pct: withPct };
  if (fits(short, withPct)) return { label: short, pct: withPct };
  return { label: short, pct: false };
}

interface SectorView {
  name: string;
  change: number;
  stocks: LiveStock[];
}

/** Market-cap weighted move, over the stocks that have one. */
function capWeighted(stocks: LiveStock[]): number {
  let cap = 0;
  let sum = 0;
  for (const s of stocks) {
    if (s.move == null) continue;
    cap += s.marketCap;
    sum += s.marketCap * s.move;
  }
  return cap > 0 ? sum / cap : 0;
}

function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize((cur) => (cur.w === width && cur.h === height ? cur : { w: width, h: height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

function HeatmapMap({
  sectors,
  colorBy,
  tf,
  owned,
  spotlight,
  searchTicker,
  onHover,
  onPick,
  onSectorClick,
}: {
  sectors: SectorView[];
  colorBy: ColorBy;
  tf: Timeframe;
  owned: Set<string>;
  spotlight: MarkKind | null;
  searchTicker: string;
  onHover: (ticker: string | null, x: number, y: number) => void;
  onPick: (ticker: string, pointerType: string) => void;
  onSectorClick: (name: string) => void;
}) {
  const { t, i18n } = useTranslation('tools');
  const [ref, size] = useElementSize<HTMLDivElement>();
  const lastPointer = useRef('mouse');

  const layout = useMemo(() => {
    if (size.w <= 0 || size.h <= 0) return [];
    return squarify(sectors, (s) => s.stocks.reduce((sum, x) => sum + x.marketCap, 0), {
      x: 0,
      y: 0,
      w: size.w,
      h: size.h,
    }).map((cell) => {
      const outer: Rect = {
        x: cell.x + SECTOR_GAP,
        y: cell.y + SECTOR_GAP,
        w: cell.w - SECTOR_GAP * 2,
        h: cell.h - SECTOR_GAP * 2,
      };
      const header = outer.w >= 56 && outer.h >= 44 ? HEADER_H : 0;
      const inner: Rect = {
        x: outer.x,
        y: outer.y + header,
        w: outer.w,
        h: outer.h - header,
      };
      return {
        sector: cell.item,
        outer,
        header,
        tiles: squarify(cell.item.stocks, (s) => s.marketCap, inner),
      };
    });
  }, [sectors, size.w, size.h]);

  const tickerAt = (target: EventTarget) =>
    (target as Element).closest<HTMLElement>('[data-ticker]')?.dataset.ticker ?? null;

  const today = todayET();
  const ownedLabel = t('common:stockOwned', 'You own it');

  return (
    <div
      ref={ref}
      role="group"
      aria-label={t('heatmapMapLabel', 'Heatmap of {{count}} stocks. Use Find ticker to open one.', {
        count: sectors.reduce((n, s) => n + s.stocks.length, 0),
      })}
      className="relative h-[62vh] min-h-[380px] w-full sm:h-[68vh]"
      onPointerDown={(e) => {
        lastPointer.current = e.pointerType;
      }}
      onPointerOver={(e) => {
        if (e.pointerType !== 'mouse') return;
        onHover(tickerAt(e.target), e.clientX, e.clientY);
      }}
      onPointerLeave={() => onHover(null, 0, 0)}
      onClick={(e) => {
        const ticker = tickerAt(e.target);
        if (ticker) onPick(ticker, lastPointer.current);
      }}
    >
      {layout.map(({ sector, outer, header, tiles }) => {
        const head = sectorLabel(sector.name, outer.w, colorBy === 'today');
        return (
          <div key={sector.name}>
            {header > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSectorClick(sector.name);
                }}
                aria-label={t('heatmapShowSector', 'Show only {{sector}}', {
                  sector: sector.name,
                })}
                className="absolute flex items-center gap-1.5 overflow-hidden rounded-sm px-1 text-left text-[11px] font-semibold leading-none text-foreground/80 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                style={{
                  left: outer.x,
                  top: outer.y,
                  width: outer.w,
                  height: header,
                }}
              >
                {/* clamp-ok: sector name in a fixed strip, full name in the pills and leaderboard */}
                <span className="truncate">{head.label.toUpperCase()}</span>
                {head.pct && (
                  <span className="shrink-0 font-mono font-medium tabular-nums text-muted-foreground">
                    {fmtSignedPct(sector.change)}
                  </span>
                )}
              </button>
            )}
            {tiles.map(({ item: s, x, y, w, h }) => {
              const score = colorScore(colorBy, s, tf);
              const isOwned = owned.has(s.ticker);
              const reports = reportsSoon(s, today);
              const lit = searchTicker
                ? s.ticker === searchTicker
                : !spotlight || (spotlight === 'owned' ? isOwned : reports);
              return (
                <Tile
                  key={s.ticker}
                  ticker={s.ticker}
                  name={s.name}
                  logoUrl={s.logoUrl ?? null}
                  x={x}
                  y={y}
                  w={w}
                  h={h}
                  fill={score == null ? NOT_RATED_FILL : heatFill(score)}
                  value={tileValue(colorBy, s, t)}
                  dimmed={!lit}
                  highlighted={lit && !!(searchTicker || spotlight)}
                  owned={isOwned ? ownedLabel : ''}
                  earnings={
                    reports
                      ? t('heatmapMarkEarnings', 'Earnings {{date}}', {
                          date: fmtDay(s.earningsDate!, i18n.language, false),
                        })
                      : ''
                  }
                />
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

// ─── Legend ───────────────────────────────────────────────────────────────────

function useColorByOptions(t: TFunction): { value: ColorBy; label: string }[] {
  return [
    { value: 'today', label: t('heatmapColorToday', 'Price move') },
    {
      value: 'high',
      label: t('heatmapColorHigh', 'Distance from 52-week high'),
    },
    { value: 'health', label: t('heatmapColorHealth', 'Health Score') },
    { value: 'yield', label: t('heatmapColorYield', 'Dividend yield') },
    { value: 'pe', label: t('heatmapColorPe', 'P/E ratio') },
  ];
}

function HeatmapLegend({
  colorBy,
  tf,
  marks,
  spotlight,
  onSpotlight,
}: {
  colorBy: ColorBy;
  tf: Timeframe;
  /** The marks that are on this map; a mark nobody can see needs no explaining. */
  marks: MarkKind[];
  spotlight: MarkKind | null;
  onSpotlight: (kind: MarkKind | null) => void;
}) {
  const { t } = useTranslation('tools');
  const markLabel: Record<MarkKind, string> = {
    owned: t('common:stockOwned', 'You own it'),
    earnings: t('heatmapLegendEarnings', 'Earnings within 7 days'),
  };

  const scale: Record<ColorBy, { labels: [string, string, string]; from: number; missing?: string }> = {
    today: {
      labels: [`${MINUS}${MOVE_SCALE[tf]}%`, '0%', `+${MOVE_SCALE[tf]}%`],
      from: -1,
      missing: tf === '1D' ? undefined : t('heatmapLegendNoData', 'No data'),
    },
    high: {
      labels: [
        t('heatmapLegend30Below', '30% below'),
        t('heatmapLegend15Below', '15% below'),
        t('heatmapAtHigh', 'At high'),
      ],
      from: -1,
      missing: t('heatmapLegendNoData', 'No data'),
    },
    health: {
      labels: ['35', '60', '85+'],
      from: -1,
      missing: t('heatmapLegendNotRated', 'Not rated'),
    },
    yield: { labels: ['0%', '2%', '4%+'], from: 0 },
    pe: {
      labels: ['40+', '25', '10'],
      from: -1,
      missing: t('heatmapLegendNoPe', 'No P/E'),
    },
  };
  const { labels, from, missing } = scale[colorBy];
  const stops = [from, (from + 1) / 2, 1].flatMap((v, i, arr) =>
    i < arr.length - 1 ? [heatFill(v), heatFill((v + arr[i + 1]) / 2)] : [heatFill(v)]
  );

  const hint: Record<ColorBy, string> = {
    today: {
      '1D': t('heatmapHintToday', 'How much each stock has moved since the last close.'),
      '1W': t('heatmapHint1W', 'How much each stock has moved over the past five trading days.'),
      '1M': t('heatmapHint1M', 'How much each stock has moved over the past month of trading.'),
      YTD: t('heatmapHintYTD', 'How much each stock has moved since the last close of last year.'),
    }[tf],
    high: t('heatmapHintHigh', 'How far each stock sits below its highest price of the past year.'),
    health: t('heatmapHintHealth', "BullPen's 0 to 100 score of a company's finances. Higher is healthier."),
    yield: t('heatmapHintYield', 'Yearly dividends as a share of the stock price.'),
    pe: t('heatmapHintPe', 'Price compared with a year of profit. A lower P/E reads as cheaper.'),
  };

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">{hint[colorBy]}</p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
        <div className="w-48 shrink-0">
          <div
            aria-hidden
            className="h-2.5 w-full rounded-sm"
            style={{
              background: `linear-gradient(to right, ${stops.join(', ')})`,
            }}
          />
          <div className="mt-1 flex justify-between font-mono tabular-nums">
            {labels.map((l) => (
              <span key={l}>{l}</span>
            ))}
          </div>
        </div>
        {missing && (
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="h-3 w-4 rounded-sm" style={{ background: NOT_RATED_FILL }} />
            {missing}
          </span>
        )}
        {marks.length > 0 && (
          <div role="group" aria-label={t('heatmapHighlight', 'Highlight')} className="flex flex-wrap items-center gap-2">
            <span aria-hidden className="hidden sm:inline">
              {t('heatmapHighlight', 'Highlight')}
            </span>
            {marks.map((kind) => (
              <button
                key={kind}
                type="button"
                aria-pressed={spotlight === kind}
                onClick={() => onSpotlight(spotlight === kind ? null : kind)}
                className={cn(
                  'relative flex min-h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors',
                  // 44px to tap, 32px to look at.
                  'before:absolute before:inset-x-0 before:-inset-y-1.5',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                  spotlight === kind
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border text-foreground hover:border-foreground/30'
                )}
              >
                <StockMark kind={kind} size={16} />
                {markLabel[kind]}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Summary ─────────────────────────────────────────────────────────────────
// Counted from the tiles on screen, never written by a model.

function HeatmapSummary({
  stocks: all,
  mode,
  sector,
  tf,
}: {
  stocks: LiveStock[];
  mode: HeatmapMode;
  sector: string | null;
  tf: Timeframe;
}) {
  const { t } = useTranslation('tools');
  // Only stocks with a move: a 1W view of a stock listed last week has none.
  const stocks = all.filter((s) => s.move != null);
  if (stocks.length === 0) return null;
  const up = stocks.filter((s) => s.move! > 0).length;
  const down = stocks.filter((s) => s.move! < 0).length;
  const move = capWeighted(stocks);
  const pct = Math.abs(move).toFixed(2);
  const dir = Math.abs(move) < 0.005 ? 'Flat' : move > 0 ? 'Up' : 'Down';

  const vars = { up, down, total: stocks.length };
  const counts = {
    '1D': t('heatmapSummaryCounts', '{{up}} of {{total}} stocks are up and {{down}} are down.', vars),
    '1W': t('heatmapSummaryCounts1W', 'Over the past week, {{up}} of {{total}} stocks are up and {{down}} are down.', vars),
    '1M': t('heatmapSummaryCounts1M', 'Over the past month, {{up}} of {{total}} stocks are up and {{down}} are down.', vars),
    YTD: t('heatmapSummaryCountsYTD', 'This year, {{up}} of {{total}} stocks are up and {{down}} are down.', vars),
  }[tf];
  let moveText: string;
  if (mode === 'my-stocks' && !sector) {
    moveText =
      dir === 'Flat'
        ? t('heatmapSummaryMineFlat', 'Weighted by size, your stocks are flat.')
        : dir === 'Up'
          ? t('heatmapSummaryMineUp', 'Weighted by size, your stocks are up {{pct}}%.', { pct })
          : t('heatmapSummaryMineDown', 'Weighted by size, your stocks are down {{pct}}%.', { pct });
  } else {
    const scope = sector ?? t('heatmapSummaryIndex', 'the S&P 500');
    moveText =
      dir === 'Flat'
        ? t('heatmapSummaryFlat', 'Weighted by size, {{scope}} is flat.', {
            scope,
          })
        : dir === 'Up'
          ? t('heatmapSummaryUp', 'Weighted by size, {{scope}} is up {{pct}}%.', { scope, pct })
          : t('heatmapSummaryDown', 'Weighted by size, {{scope}} is down {{pct}}%.', { scope, pct });
  }
  return (
    <p className="text-sm text-foreground" aria-live="polite">
      {counts} {moveText}
    </p>
  );
}

// ─── Sector filter strip ─────────────────────────────────────────────────────
// Fixed GICS order so pills don't jump as prices move; the leaderboard below
// is the ranked view.

const SECTOR_ORDER = [
  'Information Technology',
  'Health Care',
  'Financials',
  'Consumer Discretionary',
  'Industrials',
  'Communication Services',
  'Consumer Staples',
  'Energy',
  'Real Estate',
  'Materials',
  'Utilities',
];

function SectorFilter({
  sectors,
  active,
  onChange,
}: {
  sectors: string[];
  active: string | null;
  onChange: (s: string | null) => void;
}) {
  const { t } = useTranslation('tools');
  const ordered = [
    ...SECTOR_ORDER.filter((s) => sectors.includes(s)),
    ...sectors.filter((s) => !SECTOR_ORDER.includes(s)).sort(),
  ];
  const pill = (on: boolean) =>
    cn(
      'shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
      on
        ? 'border-primary bg-primary text-primary-foreground'
        : 'border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground'
    );

  // One scrolling row on a phone (eleven wrapped pills ate a third of the
  // screen above the map), wrapping from sm up.
  return (
    <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
      <button
        type="button"
        onClick={() => onChange(null)}
        aria-pressed={active === null}
        className={pill(active === null)}
      >
        {t('heatmapSectorAll', 'All')}
      </button>
      {ordered.map((s) => (
        <button
          key={s}
          type="button"
          onClick={() => onChange(active === s ? null : s)}
          aria-pressed={active === s}
          className={pill(active === s)}
        >
          {s}
        </button>
      ))}
    </div>
  );
}

// ─── Floating tooltip (mouse) ─────────────────────────────────────────────────

function FloatingTooltip({
  stock,
  x,
  y,
  session,
  colorBy,
  tf,
  owned,
}: {
  stock: LiveStock;
  x: number;
  y: number;
  session: Session;
  colorBy: ColorBy;
  tf: Timeframe;
  owned: boolean;
}) {
  const { t, i18n } = useTranslation('tools');
  const extended = sessionLabel(session, t);
  const absChange = stock.previousClose != null && stock.previousClose > 0 ? stock.price - stock.previousClose : null;
  const metric = metricSentence(colorBy, stock, t, tf);
  // Flip to the cursor's left near the right edge so the card never runs off screen.
  const flip = typeof window !== 'undefined' && x > window.innerWidth - 260;

  return (
    <div
      className="pointer-events-none fixed z-50 w-[240px] rounded-xl border border-border/60 bg-background/95 p-3 shadow-2xl backdrop-blur-md"
      style={{ left: flip ? x - 256 : x + 16, top: y - 8 }}
    >
      <div className="flex items-center gap-2">
        <CompanyLogo name={stock.name} ticker={stock.ticker} logoUrl={stock.logoUrl ?? null} size={24} decorative />
        <p className="text-sm font-bold text-foreground">{stock.ticker}</p>
        {extended && (
          <span className="rounded-full border border-amber-500/20 bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-500">
            {extended}
          </span>
        )}
      </div>
      {stock.name && stock.name !== stock.ticker && (
        // clamp-ok: company name is a short label, the stock page has it in full
        <p className="mt-1 truncate text-xs text-muted-foreground">{stock.name}</p>
      )}
      <div className="mt-2 space-y-1 text-xs">
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">{t('heatmapTooltipPrice', 'Price')}</span>
          <span className="font-mono font-semibold tabular-nums">{fmtUsd(stock.price)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">{t('heatmapTooltipChange', 'Change')}</span>
          <span
            className={cn(
              'font-mono font-semibold tabular-nums',
              stock.change >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
            )}
          >
            {fmtSignedPct(stock.change)}
            {absChange != null && (
              <span className="ml-1 font-normal text-muted-foreground">({fmtSignedUsd(absChange)})</span>
            )}
          </span>
        </div>
        {stock.previousClose != null && stock.previousClose > 0 && (
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">{t('heatmapTooltipPrevClose', 'Prev Close')}</span>
            <span className="font-mono tabular-nums">{fmtUsd(stock.previousClose)}</span>
          </div>
        )}
        {stock.volume != null && stock.volume > 0 && (
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">{t('heatmapTooltipVolume', 'Volume')}</span>
            <span className="font-mono tabular-nums">{fmtVolume(stock.volume)}</span>
          </div>
        )}
      </div>
      {(metric || stock.earningsDate || owned) && (
        <div className="mt-2 space-y-1 border-t border-border/50 pt-2 text-xs text-foreground">
          {metric && <p>{metric}</p>}
          {stock.earningsDate && (
            <p className="flex items-center gap-1.5">
              <StockMark kind="earnings" size={14} />
              {t('heatmapEarningsOn', 'Reports earnings {{date}}', {
                date: fmtDay(stock.earningsDate, i18n.language),
              })}
            </p>
          )}
          {owned && (
            <p className="flex items-center gap-1.5">
              <StockMark kind="owned" size={14} />
              {t('heatmapYouOwnThis', 'You own this stock')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Phone card ───────────────────────────────────────────────────────────────
// A tap on a touch screen opens this instead of leaving the map: on a phone
// there is no hover, so jumping straight to the stock page made the map
// impossible to browse.

function StockCard({
  stock,
  peers,
  colorBy,
  tf,
  owned,
  onPeer,
  onClose,
}: {
  stock: LiveStock | null;
  peers: { list: LiveStock[]; byIndustry: boolean };
  colorBy: ColorBy;
  tf: Timeframe;
  owned: boolean;
  onPeer: (ticker: string) => void;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation('tools');
  const absChange = stock?.previousClose != null && stock.previousClose > 0 ? stock.price - stock.previousClose : null;
  const metric = stock ? metricSentence(colorBy, stock, t, tf) : null;

  return (
    <Sheet open={!!stock} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="bottom"
        // Opened by a tap: focus the card itself, not the first peer chip,
        // which drew a focus ring nobody asked for. Tab still reaches the chips.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
        className="max-h-[85dvh] focus:outline-none overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5"
      >
        {stock && (
          <>
            <SheetHeader className="flex-row items-center gap-3 p-0 pr-10 text-left">
              <CompanyLogo
                name={stock.name}
                ticker={stock.ticker}
                logoUrl={stock.logoUrl ?? null}
                size={40}
                decorative
              />
              <div className="min-w-0">
                <SheetTitle className="text-base leading-snug">{stock.name}</SheetTitle>
                <SheetDescription className="text-xs">
                  <span className="font-mono">{stock.ticker}</span>
                  {stock.industry ? ` · ${stock.industry}` : ''}
                </SheetDescription>
              </div>
            </SheetHeader>

            <div className="mt-4 flex items-baseline gap-3">
              <span className="font-mono text-2xl font-semibold tabular-nums">{fmtUsd(stock.price)}</span>
              <span
                className={cn(
                  'flex items-center gap-1 font-mono text-sm font-semibold tabular-nums',
                  stock.change >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                )}
              >
                {stock.change >= 0 ? (
                  <PriceUpIcon className="h-3.5 w-3.5" aria-hidden />
                ) : (
                  <PriceDownIcon className="h-3.5 w-3.5" aria-hidden />
                )}
                {fmtSignedPct(stock.change)}
                {absChange != null && (
                  <span className="ml-1 font-normal text-muted-foreground">({fmtSignedUsd(absChange)})</span>
                )}
              </span>
            </div>

            {(metric || stock.earningsDate || owned) && (
              <div className="mt-3 space-y-1.5 text-sm">
                {metric && <p>{metric}</p>}
                {stock.earningsDate && (
                  <p className="flex items-center gap-1.5">
                    <StockMark kind="earnings" size={16} />
                    {t('heatmapEarningsOn', 'Reports earnings {{date}}', {
                      date: fmtDay(stock.earningsDate, i18n.language),
                    })}
                  </p>
                )}
                {owned && (
                  <p className="flex items-center gap-1.5">
                    <StockMark kind="owned" size={16} />
                    {t('heatmapYouOwnThis', 'You own this stock')}
                  </p>
                )}
              </div>
            )}

            {peers.list.length > 0 && (
              <div className="mt-5">
                <p className="mb-2 text-xs font-medium text-muted-foreground">
                  {peers.byIndustry && stock.industry
                    ? t('heatmapPeersIn', 'Others in {{industry}}', {
                        industry: stock.industry,
                      })
                    : t('heatmapPeersSector', 'Others in {{sector}}', {
                        sector: stock.sector,
                      })}
                </p>
                <div className="flex flex-wrap gap-2">
                  {peers.list.map((p) => (
                    <button
                      key={p.ticker}
                      type="button"
                      onClick={() => onPeer(p.ticker)}
                      className="flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 text-sm transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <CompanyLogo name={p.name} ticker={p.ticker} logoUrl={p.logoUrl ?? null} size={20} decorative />
                      <span className="font-mono font-semibold">{p.ticker}</span>
                      <span
                        className={cn(
                          'font-mono text-xs tabular-nums',
                          p.change >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                        )}
                      >
                        {fmtSignedPct(p.change)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <Button asChild className="mt-5 h-11 w-full">
              <Link href={slugToAssetPath(stock.ticker)}>
                {t('heatmapOpenStock', 'Open {{ticker}}', {
                  ticker: stock.ticker,
                })}
              </Link>
            </Button>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

// ─── Sector Leaderboard ─────────────────────────────────────────────────────
// Ranked best to worst, weighted by market cap like the map's box sizes. It
// used to average every stock equally, so a small cap's big day could put a
// sector at the top while its giants (the boxes you see) were red.

function SectorLeaderboardRow({
  row,
  rank,
  scale,
  active,
  grown,
  index,
  onSelect,
}: {
  row: SectorView;
  rank: number;
  scale: number;
  active: boolean;
  grown: boolean;
  index: number;
  onSelect: () => void;
}) {
  const positive = row.change >= 0;
  const width = scale > 0 ? Math.min(50, (Math.abs(row.change) / scale) * 50) : 0;

  return (
    <li className="border-b border-border/25 last:border-b-0">
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={active}
        className={cn(
          'flex min-h-11 w-full items-center gap-3 px-3 py-2.5 text-left sm:gap-4 sm:px-4',
          'transition-colors duration-150 hover:bg-muted/25',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
          active && 'bg-primary/10'
        )}
      >
        <span className="w-5 shrink-0 text-right font-mono text-[11px] tabular-nums text-muted-foreground">{rank}</span>
        {/* clamp-ok: sector names are short fixed labels */}
        <span className="min-w-0 shrink-0 basis-[104px] truncate text-[13px] font-medium text-foreground sm:basis-[188px]">
          {row.name}
        </span>

        {/* Decorative: the signed percentage beside it carries the meaning. */}
        <span className="relative h-5 min-w-0 flex-1" aria-hidden>
          <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-border/50" />
          <span
            className={cn(
              'absolute top-1/2 h-2.5 -translate-y-1/2 rounded-sm transition-transform duration-300 ease-out',
              positive ? 'left-1/2 origin-left bg-emerald-500/85' : 'right-1/2 origin-right bg-red-500/85'
            )}
            style={{
              width: `${width}%`,
              transform: `scaleX(${grown ? 1 : 0})`,
              transitionDelay: `${index * 25}ms`,
            }}
          />
        </span>

        <span
          className={cn(
            'shrink-0 basis-[68px] text-right font-mono text-[13px] font-semibold tabular-nums',
            positive ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
          )}
        >
          {fmtSignedPct(row.change)}
        </span>
      </button>
    </li>
  );
}

function SectorLeaderboard({
  sectors,
  sectorFilter,
  onSelect,
}: {
  sectors: SectorView[];
  sectorFilter: string | null;
  onSelect: (name: string) => void;
}) {
  const { t } = useTranslation('tools');
  const prefersReducedMotion = useReducedMotion();
  const [grown, setGrown] = useState(false);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setGrown(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  const rows = useMemo(() => [...sectors].sort((a, b) => b.change - a.change), [sectors]);
  const scale = Math.max(...rows.map((r) => Math.abs(r.change)), 0) || 1;

  if (rows.length === 0) return null;

  return (
    <section aria-labelledby="leaderboard-heading">
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <div className="flex items-center gap-2">
          <LeaderboardIcon className="h-4 w-4 text-muted-foreground" aria-hidden />
          <h2 id="leaderboard-heading" className="text-lg font-semibold tracking-tight text-foreground">
            {t('heatmapSectorLeaderboard', 'Sector Leaderboard')}
          </h2>
        </div>
        <p className="text-xs text-muted-foreground">
          {t('heatmapLeaderboardNote', 'Bigger companies count for more, as on the map.')}
        </p>
      </div>
      <div className="overflow-hidden rounded-xl border border-border/50 bg-background/40">
        <ul>
          {rows.map((row, i) => (
            <SectorLeaderboardRow
              key={row.name}
              row={row}
              rank={i + 1}
              scale={scale}
              active={sectorFilter === row.name}
              grown={prefersReducedMotion ? true : grown}
              index={i}
              onSelect={() => onSelect(row.name)}
            />
          ))}
        </ul>
      </div>
    </section>
  );
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────
// Same box as the loaded map. Columns share the row by flex-grow, not percent
// widths: percents plus the gaps wrapped the last column onto a second line.

function HeatmapSkeleton() {
  return (
    <div className="flex h-[62vh] min-h-[380px] w-full gap-2 sm:h-[68vh]">
      {[35, 25, 15, 10, 8, 7].map((grow, i) => (
        <Skeleton key={i} className="h-full min-w-0 rounded-xl" style={{ flexGrow: grow, flexBasis: 0 }} />
      ))}
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function HeatmapClientPage() {
  const clock = useClock();
  const { t } = useTranslation('tools');
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const { data: holdings } = useHoldings();
  const [mode, setMode] = useState<HeatmapMode>('sp500');
  const [colorBy, setColorBy] = useState<ColorBy>('today');
  const [tf, setTf] = useState<Timeframe>('1D');
  const [sectorFilter, setSectorFilter] = useState<string | null>(null);
  const [spotlightPick, setSpotlight] = useState<MarkKind | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const { prices: livePrices, session: liveSession, connected } = useHeatmapStream();
  const [hover, setHover] = useState<{
    ticker: string;
    x: number;
    y: number;
  } | null>(null);
  const [cardTicker, setCardTicker] = useState<string | null>(null);
  const colorByOptions = useColorByOptions(t);

  const { data, isLoading, isError, refetch } = useQuery<HeatmapResponse>({
    queryKey: ['heatmap', mode],
    queryFn: () => fetch(`/api/tools/heatmap?mode=${mode}`).then((r) => r.json()),
    staleTime: 3 * 60_000,
    refetchInterval: false,
  });

  // Open positions only: useHoldings() drops sold (quantity 0) rows.
  const owned = useMemo(() => new Set((holdings ?? []).map((h) => h.symbol.toUpperCase())), [holdings]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setSearchQuery('');
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const session: Session = liveSession !== 'closed' ? liveSession : (data?.session ?? 'closed');
  const overnight = useIsOvernight();

  // Snapshot merged with live prices, grouped by sector, sector move weighted by cap.
  const allSectors = useMemo<SectorView[]>(
    () =>
      (data?.sectors ?? []).map((sector) => {
        const stocks: LiveStock[] = sector.stocks.map((stock) => {
          const live = livePrices.get(stock.ticker);
          const merged: HeatmapStock & { volume?: number } = live
            ? {
                ...stock,
                change: live.changePercent ?? stock.change,
                price: live.price ?? stock.price,
                previousClose: live.previousClose ?? stock.previousClose,
                volume: live.volume,
              }
            : stock;
          return { ...merged, move: moveOver(tf, merged) };
        });
        return { name: sector.name, stocks, change: capWeighted(stocks) };
      }),
    [data?.sectors, livePrices, tf]
  );

  const visibleSectors = useMemo(
    () => (sectorFilter ? allSectors.filter((s) => s.name === sectorFilter) : allSectors),
    [allSectors, sectorFilter]
  );
  const visibleStocks = useMemo(() => visibleSectors.flatMap((s) => s.stocks), [visibleSectors]);
  const today = todayET();
  const marks = (['owned', 'earnings'] as const).filter((kind) =>
    visibleStocks.some((s) => (kind === 'owned' ? owned.has(s.ticker) : reportsSoon(s, today)))
  );
  // A sector with none of the picked stocks would otherwise dim its whole map.
  const spotlight = spotlightPick && marks.includes(spotlightPick) ? spotlightPick : null;
  const byTicker = useMemo(
    () => new Map(allSectors.flatMap((s) => s.stocks.map((x) => [x.ticker, x] as const))),
    [allSectors]
  );

  // Cells navigate with router.push, so nothing prefetches them: a mouse
  // resting on a tile for 150ms warms its stock page.
  const prefetchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleHover = useCallback(
    (ticker: string | null, x: number, y: number) => {
      setHover(ticker ? { ticker, x, y } : null);
      if (prefetchTimer.current) clearTimeout(prefetchTimer.current);
      if (ticker) prefetchTimer.current = setTimeout(() => router.prefetch(slugToAssetPath(ticker)), 150);
    },
    [router]
  );

  const handlePick = useCallback(
    (ticker: string, pointerType: string) => {
      if (pointerType === 'mouse') router.push(slugToAssetPath(ticker));
      else {
        setHover(null);
        setCardTicker(ticker);
      }
    },
    [router]
  );

  const handleSectorSelect = useCallback((name: string) => {
    setSectorFilter((cur) => (cur === name ? null : name));
  }, []);

  const searchTicker = searchQuery.trim();
  const searchMiss = !!searchTicker && byTicker.size > 0 && !byTicker.has(searchTicker);

  const cardStock = cardTicker ? (byTicker.get(cardTicker) ?? null) : null;
  const peers = useMemo(() => {
    if (!cardStock) return { list: [], byIndustry: false };
    const pool = [...byTicker.values()]
      .filter((s) => s.ticker !== cardStock.ticker)
      .sort((a, b) => b.marketCap - a.marketCap);
    // Apple is alone in Consumer Electronics: under two industry peers, show the sector's biggest.
    const industry = cardStock.industry ? pool.filter((s) => s.industry === cardStock.industry) : [];
    if (industry.length >= 2) return { list: industry.slice(0, 6), byIndustry: true };
    return {
      list: pool.filter((s) => s.sector === cardStock.sector).slice(0, 6),
      byIndustry: false,
    };
  }, [cardStock, byTicker]);

  const hoverStock = hover ? byTicker.get(hover.ticker) : undefined;

  const lastUpdated = data?.lastUpdated ? fmtClockTime(new Date(data.lastUpdated), clock) : null;

  return (
    <ToolPage width="wide">
      <ToolHeader
        className="mb-5"
        icon={<HeatmapIcon />}
        title={
          mode === 'my-stocks'
            ? t('heatmapMyStocksTitle', 'My Stocks Heatmap')
            : t('heatmapSp500Title', 'S&P 500 Sector Heatmap')
        }
        description={t('heatmapSubtitleSize', 'Each box is a company, sized by its market value.')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isAuthenticated && (
              <Tabs value={mode} onValueChange={(v) => setMode(v as HeatmapMode)}>
                <TabsList>
                  <TabsTrigger value="sp500">{t('heatmapSp500Tab', 'S&P 500')}</TabsTrigger>
                  <TabsTrigger value="my-stocks">{t('heatmapMyStocksTab', 'My Stocks')}</TabsTrigger>
                </TabsList>
              </Tabs>
            )}
            <SessionBadge session={session} connected={connected} overnight={overnight} />
            {!connected && lastUpdated && (
              <span className="text-xs text-muted-foreground tabular-nums">
                {t('heatmapAsOf', 'As of {{time}}', { time: lastUpdated })}
              </span>
            )}
          </div>
        }
      />

      <div className="mb-4 space-y-3">
        {overnight && <OvernightNotice />}
        <div className="flex flex-wrap items-center gap-3">
          <ControlSelect
            id="heatmap-color-by"
            label={t('heatmapColorBy', 'Color by')}
            value={colorBy}
            onChange={(v) => setColorBy(v as ColorBy)}
            options={colorByOptions}
            width="sm:w-[230px]"
          />
          {/* The period only changes the price move; the other metrics are a single reading. */}
          {colorBy === 'today' && (
            <Tabs value={tf} onValueChange={(v) => setTf(v as Timeframe)}>
              <TabsList aria-label={t('heatmapTimeframe', 'Time period')}>
                {TIMEFRAMES.map((x) => (
                  <TabsTrigger key={x} value={x} className="font-mono text-xs">
                    {x}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          )}
          <div className="relative flex w-full items-center sm:ml-auto sm:w-auto">
            <SearchIcon className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground" aria-hidden />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && byTicker.has(searchTicker)) {
                  handlePick(searchTicker, window.matchMedia('(hover: none)').matches ? 'touch' : 'mouse');
                }
              }}
              placeholder={t('heatmapFindTicker', 'Find ticker')}
              aria-label={t('heatmapFindTicker', 'Find ticker')}
              maxLength={6}
              className="h-9 w-full rounded-md border border-input bg-background pl-8 pr-8 font-mono text-base uppercase placeholder:font-sans placeholder:normal-case placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/30 sm:w-40 sm:text-xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-1 flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:text-foreground"
                aria-label={t('heatmapClearSearch', 'Clear search')}
              >
                <CloseIcon className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
        {searchMiss && (
          <p className="text-xs text-muted-foreground" role="status">
            {t('heatmapSearchMiss', '{{ticker}} is not on this map.', {
              ticker: searchTicker,
            })}
          </p>
        )}

        {/* The S&P list is always the 11 GICS sectors, so it shows while
            loading too and the map below doesn't jump. */}
        {(allSectors.length > 0 || (isLoading && mode === 'sp500')) && (
          <SectorFilter
            sectors={allSectors.length > 0 ? allSectors.map((s) => s.name) : SECTOR_ORDER}
            active={sectorFilter}
            onChange={setSectorFilter}
          />
        )}
      </div>

      <div className="rounded-2xl border border-border/50 bg-background/60 p-2 sm:p-3">
        {isLoading ? (
          <HeatmapSkeleton />
        ) : isError || !data?.success ? (
          <div className="flex h-[62vh] min-h-[380px] flex-col items-center justify-center gap-4 sm:h-[68vh]">
            <div
              role="alert"
              className="flex max-w-md items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4"
            >
              <ErrorIcon className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
              <div>
                <p className="font-medium text-destructive">{t('heatmapErrorTitle', 'Failed to load heatmap')}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {data?.error ?? t('heatmapErrorFallback', 'An unexpected error occurred. Please try again.')}
                </p>
              </div>
            </div>
            <Button variant="outline" onClick={() => refetch()}>
              {t('tryAgainButton', 'Try again')}
            </Button>
          </div>
        ) : visibleSectors.length === 0 ? (
          <div className="flex h-[62vh] min-h-[380px] items-center justify-center sm:h-[68vh]">
            {mode === 'my-stocks' && !sectorFilter ? (
              <EmptyState
                pose="shrug"
                title={t('heatmapMyStocksEmptyTitle', 'Nothing to show yet')}
                description={t(
                  'heatmapMyStocksEmptyDescription',
                  'Add a stock to your holdings or watchlist to see it here.'
                )}
                imageSize={120}
              >
                <div className="flex justify-center gap-3 text-xs">
                  <Link href="/holdings" className="text-primary underline-offset-4 hover:underline">
                    {t('heatmapGoToHoldings', 'Go to Holdings')}
                  </Link>
                  <Link href="/watchlist" className="text-primary underline-offset-4 hover:underline">
                    {t('heatmapGoToWatchlist', 'Go to Watchlist')}
                  </Link>
                </div>
              </EmptyState>
            ) : (
              <EmptyState
                pose="shrug"
                title={
                  sectorFilter
                    ? t('heatmapNoDataForSector', 'No data for {{sector}}', {
                        sector: sectorFilter,
                      })
                    : t('heatmapNoDataGeneric', 'No heatmap data available')
                }
                imageSize={120}
              />
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-2 px-1 pt-1">
              <HeatmapSummary stocks={visibleStocks} mode={mode} sector={sectorFilter} tf={tf} />
              <HeatmapLegend
                colorBy={colorBy}
                tf={tf}
                marks={marks}
                spotlight={spotlight}
                onSpotlight={setSpotlight}
              />
            </div>
            <HeatmapMap
              sectors={visibleSectors}
              colorBy={colorBy}
              tf={tf}
              owned={owned}
              spotlight={spotlight}
              searchTicker={searchTicker}
              onHover={handleHover}
              onPick={handlePick}
              onSectorClick={handleSectorSelect}
            />
          </div>
        )}
      </div>

      {data?.success && allSectors.length > 0 && (
        <div className="mt-8">
          <SectorLeaderboard sectors={allSectors} sectorFilter={sectorFilter} onSelect={handleSectorSelect} />
        </div>
      )}

      <p className="mt-6 text-center text-xs text-muted-foreground">
        {t(
          'heatmapFooterNote2',
          'Prices stream live during market hours. Sectors, market values and the Color by figures refresh daily.'
        )}
      </p>

      {hover && hoverStock && (
        <FloatingTooltip
          stock={hoverStock}
          x={hover.x}
          y={hover.y}
          session={session}
          colorBy={colorBy}
          tf={tf}
          owned={owned.has(hoverStock.ticker)}
        />
      )}
      <StockCard
        stock={cardStock}
        peers={peers}
        colorBy={colorBy}
        tf={tf}
        owned={!!cardStock && owned.has(cardStock.ticker)}
        onPeer={setCardTicker}
        onClose={() => setCardTicker(null)}
      />
    </ToolPage>
  );
}
