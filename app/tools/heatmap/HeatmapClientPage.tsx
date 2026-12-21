'use client';

import { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { useReducedMotion } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyState } from '@/components/ui/EmptyState';
import { ControlSelect } from '@/components/ui/ControlSelect';
import { StockMark } from '@/components/company/StockMark';
import { LeaderboardIcon } from '@/components/icons/leaderboard';
import { HeatmapIcon } from '@/components/icons/heatmap';
import { ErrorIcon } from '@/components/icons/error';
import { SearchIcon } from '@/components/icons/search';
import { CloseIcon } from '@/components/icons/close';
import { ToolPage, ToolHeader } from '@/components/tools/ToolHeader';
import { HeatmapMap } from '@/components/tools/heatmap/HeatmapMap';
import { FloatingTooltip, StockCard } from '@/components/tools/heatmap/StockDetails';
import {
  TIMEFRAMES,
  SECTOR_ORDER,
  capWeighted,
  colorByOptions,
  fmtSignedPct,
  legendScale,
  sessionLabel,
  type HeatmapMode,
  type LiveStock,
  type MarkKind,
  type SectorView,
} from '@/components/tools/heatmap/model';
import { useHeatmapBoard } from '@/components/tools/heatmap/useHeatmapBoard';
import { cn } from '@/lib/utils';
import { heatFill, NOT_RATED_FILL, type ColorBy, type Timeframe } from '@/lib/heatmap/layout';
import type { Session } from '@/app/api/market/heatmap/stream/route';
import { fmtClockTime } from '@/lib/dates/clock';
import { useClock } from '@/hooks/use-clock';
import { OvernightBadge, OvernightNotice } from '@/components/market/OvernightNotice';

// ─── Session badge ────────────────────────────────────────────────────────────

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

// ─── Legend ───────────────────────────────────────────────────────────────────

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

  const { labels, stops, missing, hint } = legendScale(t, colorBy, tf, heatFill);

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">{hint}</p>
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
  const {
    isAuthenticated, mode, setMode, colorBy, setColorBy, tf, setTf, sectorFilter, setSectorFilter,
    searchQuery, setSearchQuery, searchTicker, searchMiss, byTicker,
    data, isLoading, isError, refetch, session, overnight, connected,
    allSectors, visibleSectors, visibleStocks, marks, spotlight, setSpotlight, owned,
    hover, hoverStock, handleHover, handlePick, handleSectorSelect, cardStock, setCardTicker, peers,
  } = useHeatmapBoard();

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
            options={colorByOptions(t)}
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
