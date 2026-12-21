'use client';

// The new Heatmap (direction A from the Tools board, 2026-12-21): the choices
// are one sentence, the headline answers it, and the map is the proof. Served at
// /tools/heatmap while the Paper and Night preview is on (middleware.ts).

import Link from 'next/link';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { secondaryButton } from '@/components/academy-next/shared';
import { StockMark } from '@/components/company/StockMark';
import { SessionPill, RollingPercent } from '@/components/holdings-next/Headline';
import { textLink } from '@/components/holdings-next/UpCard';
import { CloseIcon } from '@/components/icons/close';
import { SearchIcon } from '@/components/icons/search';
import { OvernightNotice } from '@/components/market/OvernightNotice';
import { Option, Pick } from '@/components/screener-next/parts';
import { HeatmapMap } from '@/components/tools/heatmap/HeatmapMap';
import { FloatingTooltip, StockCard } from '@/components/tools/heatmap/StockDetails';
import { SECTOR_ORDER, TIMEFRAMES, capWeighted, fmtSignedPct, legendScale, type SectorView } from '@/components/tools/heatmap/model';
import { useHeatmapBoard } from '@/components/tools/heatmap/useHeatmapBoard';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/skeleton';
import { useClock } from '@/hooks/use-clock';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { todayET } from '@/lib/dates/calendar-format';
import { fmtClockTime } from '@/lib/dates/clock';
import { heatCount, moveWhen } from '@/lib/heatmap/answer';
import { NOT_RATED_SOFT, softFill, type ColorBy } from '@/lib/heatmap/layout';
import { direction, lightStrength } from '@/lib/holdings/day-move';
import { sessionDateET } from '@/lib/market-data/trading-day';
import { cn } from '@/lib/utils';
import { ToolFrame } from '../parts';

type Board = ReturnType<typeof useHeatmapBoard>;

const COLORS: ColorBy[] = ['today', 'high', 'health', 'yield', 'pe'];
const MODES = ['sp500', 'my-stocks'] as const;
const PILL_SESSION = { pre: 'pre-market', regular: 'regular', post: 'after-hours', closed: 'closed' } as const;
const MAP_BOX = 'h-[62vh] min-h-[380px] sm:h-[68vh]';
const abs = (pct: number) => `${Math.abs(pct).toFixed(2)}%`;

export function HeatmapNext() {
  const { t } = useTranslation('tools');
  const clock = useClock();
  const board = useHeatmapBoard();
  const { mode, colorBy, tf, data, isLoading, session, connected, overnight, sectorFilter, visibleSectors, hover, hoverStock, cardStock, owned } = board;
  const ready = !isLoading && !!data?.success && visibleSectors.length > 0;
  const updated = data?.lastUpdated ? fmtClockTime(new Date(data.lastUpdated), clock) : null;

  return (
    <ToolFrame
      title={t(mode === 'my-stocks' ? 'heatmapMyStocksTitle' : 'heatmapSp500Title')}
      note={t('heatmapSubtitleSize')}
      aside={
        <>
          {!connected && updated && <span className="hidden text-xs tabular-nums text-muted-foreground sm:inline">{t('heatmapAsOf', { time: updated })}</span>}
          <SessionPill session={PILL_SESSION[session]} overnight={overnight && session === 'closed'} live={connected} delayed={false} />
        </>
      }
    >
      <Sentence board={board} />
      {isLoading ? <AnswerSkeleton /> : ready ? <Answer board={board} /> : null}
      {overnight && <OvernightNotice className="mt-3" />}

      {!isLoading && !data?.success ? (
        <div role="alert" className="mt-7 sm:mt-10">
          <p className="hn-headline max-w-[880px] text-balance">{t('heatNextFailed')}</p>
          <p className="mt-4 max-w-[60ch] text-[15px] text-(--body) sm:text-base">{data?.error ?? t('heatmapErrorFallback')}</p>
          <button type="button" onClick={() => void board.refetch()} className={cn(secondaryButton, 'mt-5')}>{t('tryAgainButton')}</button>
        </div>
      ) : (
        <section className="hn-stage mt-8 p-3 sm:mt-10 sm:p-5">
          <MapTools board={board} />
          {isLoading ? (
            <Skeleton className={cn('w-full rounded-xl', MAP_BOX)} />
          ) : ready ? (
            // The figures on the boxes in the page's own type, not the old page's mono.
            <div className="[--font-geist-mono:var(--font-geist-sans)]">
              <HeatmapMap
                soft
                sectors={visibleSectors}
                colorBy={colorBy}
                tf={tf}
                owned={owned}
                spotlight={board.spotlight}
                searchTicker={board.searchTicker}
                onHover={board.handleHover}
                onPick={board.handlePick}
                onSectorClick={board.handleSectorSelect}
              />
            </div>
          ) : (
            <Empty mode={mode} sector={sectorFilter} />
          )}
          <Legend board={board} />
        </section>
      )}

      {ready && <Sectors board={board} />}
      <p className="mt-8 max-w-[70ch] text-[13px] leading-relaxed text-muted-foreground">{t('heatmapFooterNote2')}</p>

      {hover && hoverStock && (
        <div className="[--font-geist-mono:var(--font-geist-sans)]">
          <FloatingTooltip stock={hoverStock} x={hover.x} y={hover.y} session={session} colorBy={colorBy} tf={tf} owned={owned.has(hoverStock.ticker)} />
        </div>
      )}
      <StockCard
        stock={cardStock}
        peers={board.peers}
        colorBy={colorBy}
        tf={tf}
        owned={!!cardStock && owned.has(cardStock.ticker)}
        onPeer={board.setCardTicker}
        onClose={() => board.setCardTicker(null)}
      />
    </ToolFrame>
  );
}

/** "Show [the S&P 500] by [price move] [in one day] in [every sector]." */
function Sentence({ board }: { board: Board }) {
  const { t } = useTranslation('tools');
  const { mode, colorBy, tf, sectorFilter, allSectors } = board;
  const modeLabel = (m: (typeof MODES)[number]) => t(`heatNextMode_${m === 'sp500' ? 'index' : 'mine'}`);
  // The S&P list is always the 11 sectors, so it is there while the map loads.
  const names = allSectors.length ? allSectors.map((s) => s.name) : SECTOR_ORDER;
  const sectors = [...SECTOR_ORDER.filter((s) => names.includes(s)), ...names.filter((s) => !SECTOR_ORDER.includes(s)).sort()];
  return (
    <div className="mt-5 flex flex-wrap items-center gap-2.5 text-[17px] text-(--body) sm:mt-7 sm:text-lg">
      <span>{t('heatNextShow')}</span>
      {board.isAuthenticated ? (
        <Pick label={t('heatNextPickMode')} text={modeLabel(mode)}>
          {(close) => MODES.map((m) => <Option key={m} on={m === mode} onClick={() => { board.setMode(m); close(); }}>{modeLabel(m)}</Option>)}
        </Pick>
      ) : (
        <span>{modeLabel('sp500')}</span>
      )}
      <span>{t('heatNextBy')}</span>
      <Pick label={t('heatNextPickColor')} text={t(`heatNextColor_${colorBy}`)}>
        {(close) => COLORS.map((c) => <Option key={c} on={c === colorBy} onClick={() => { board.setColorBy(c); close(); }}>{t(`heatNextColor_${c}`)}</Option>)}
      </Pick>
      {/* The period only changes the price move; the other figures are a single reading. */}
      {colorBy === 'today' && (
        <Pick label={t('heatmapTimeframe')} text={t(`heatNextTf_${tf}`)}>
          {(close) => TIMEFRAMES.map((x) => <Option key={x} on={x === tf} onClick={() => { board.setTf(x); close(); }}>{t(`heatNextTf_${x}`)}</Option>)}
        </Pick>
      )}
      <span>{t('heatNextIn')}</span>
      <Pick label={t('heatNextPickSector')} text={sectorFilter ?? t('heatNextEverySector')}>
        {(close) => [null, ...sectors].map((s) => (
          <Option key={s ?? 'all'} on={s === sectorFilter} onClick={() => { board.setSectorFilter(s); close(); }}>{s ?? t('heatNextEverySector')}</Option>
        ))}
      </Pick>
    </div>
  );
}

function AnswerSkeleton() {
  return (
    <div aria-hidden className="mt-7 sm:mt-10">
      <div className="hn-headline"><Skeleton className="max-w-[13em] rounded-lg">&nbsp;<br />&nbsp;</Skeleton></div>
      <Skeleton className="mt-4 h-6 max-w-[34rem]" />
    </div>
  );
}

/** Counted from the boxes on the map, never written by a model. */
function Answer({ board }: { board: Board }) {
  const { t } = useTranslation('tools');
  const locale = useIntlLocale();
  const { mode, colorBy, tf, session, sectorFilter: sector, visibleStocks, visibleSectors } = board;
  const who = sector ? 'sector' : mode === 'sp500' ? 'index' : 'mine';
  const head = 'hn-headline max-w-[900px] text-balance';
  const sub = 'mt-4 max-w-[70ch] text-pretty text-[15px] leading-[1.55] text-(--body) sm:text-base';

  if (colorBy !== 'today') {
    const { n, total } = heatCount(colorBy, visibleStocks);
    return (
      <section aria-live="polite" className="mt-7 sm:mt-10">
        <h2 className={head}>{total ? t(`heatNextCount_${colorBy}`, { n, total, who: t(`heatNextWhoIn_${who}`, { sector }) }) : t('heatNextNoFigures')}</h2>
        {total > 0 && <p className={sub}>{t(`heatNextCountSub_${colorBy}`)}</p>}
      </section>
    );
  }

  // Only stocks with a move: a past-week view of a stock listed yesterday has none.
  const moved = visibleStocks.filter((s) => s.move != null);
  if (moved.length === 0) return <h2 className={cn(head, 'mt-7 sm:mt-10')}>{t('heatNextNoFigures')}</h2>;
  const pct = capWeighted(moved);
  const dir = direction(pct);
  const light = lightStrength(pct);
  const last = sessionDateET();
  const kind = tf === '1D' ? moveWhen(session, last, todayET()) : tf;
  const when = t(`heatNextWhen_${kind}`, { day: new Date(`${last}T12:00:00Z`).toLocaleDateString(locale, { weekday: 'long', timeZone: 'UTC' }) });
  const over = kind === 'today' || kind === 'last' ? 'Moved' : 'Move';
  const [before, after] = t(`heatNext${over}_${dir}`, { who: t(`heatNextWho_${who}`, { sector }), when, pct: '|' }).split('|');
  const ranked = [...visibleSectors].filter((s) => s.stocks.some((x) => x.move != null)).sort((a, b) => b.change - a.change);
  const [best, worst] = [ranked[0], ranked[ranked.length - 1]];
  const side = (s: SectorView) => (s.change < 0 ? 'down' : 'up');

  return (
    <section aria-live="polite" className="mt-7 sm:mt-10">
      <h2 className={head}>
        {before}
        <span className="relative inline-block whitespace-nowrap">
          {light > 0 && <span aria-hidden className={cn('hn-light', dir === 'down' && 'hn-light-down')} style={{ '--m': light } as CSSProperties} />}
          <RollingPercent pct={pct} digits={2} />
        </span>
        {after}
      </h2>
      <p className={sub}>
        {t('heatNextSplit', { up: moved.filter((s) => s.move! > 0).length, down: moved.filter((s) => s.move! < 0).length, total: moved.length })}{' '}
        {ranked.length > 2 && (
          <>
            {t(`heatNextBest_${side(best)}`, { sector: best.name, pct: abs(best.change) })}{' '}
            {t(`heatNextWorst_${side(worst)}`, { sector: worst.name, pct: abs(worst.change) })}{' '}
          </>
        )}
        {t('heatNextWeighted')}
      </p>
    </section>
  );
}

/** Above the map: pick out your own stocks or the ones reporting soon, and find one by its ticker. */
function MapTools({ board }: { board: Board }) {
  const { t } = useTranslation('tools');
  const { marks, spotlight, searchQuery, searchTicker, searchMiss, byTicker } = board;
  const label = { owned: t('common:stockOwned'), earnings: t('heatmapLegendEarnings') };
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2.5">
      {marks.length > 0 && (
        <div role="group" aria-label={t('heatmapHighlight')} className="flex flex-wrap items-center gap-2">
          {marks.map((kind) => (
            <button
              key={kind}
              type="button"
              aria-pressed={spotlight === kind}
              onClick={() => board.setSpotlight(spotlight === kind ? null : kind)}
              className={cn(
                'hn-hit inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-[13px] font-medium transition-colors',
                spotlight === kind ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-foreground hover:border-muted-foreground',
              )}
            >
              <StockMark kind={kind} size={16} />
              {label[kind]}
            </button>
          ))}
        </div>
      )}
      {searchMiss && <p className="text-[13px] text-muted-foreground" role="status">{t('heatmapSearchMiss', { ticker: searchTicker })}</p>}
      <div className="relative flex w-full items-center sm:ml-auto sm:w-44">
        <SearchIcon className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-muted-foreground" aria-hidden />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => board.setSearchQuery(e.target.value.toUpperCase())}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && byTicker.has(searchTicker)) board.handlePick(searchTicker, window.matchMedia('(hover: none)').matches ? 'touch' : 'mouse');
          }}
          placeholder={t('heatmapFindTicker')}
          aria-label={t('heatmapFindTicker')}
          maxLength={6}
          // 16px on phones, or iOS zooms the page in on focus.
          className="h-11 w-full rounded-full border border-border bg-transparent pl-9 pr-10 text-base uppercase placeholder:normal-case placeholder:text-muted-foreground focus:border-muted-foreground focus:outline-2 focus:outline-offset-2 focus:outline-ring sm:h-9 sm:text-[13px]"
        />
        {searchQuery && (
          <button type="button" onClick={() => board.setSearchQuery('')} aria-label={t('heatmapClearSearch')} className="hn-hit absolute right-2 flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:text-foreground">
            <CloseIcon className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

/** What the colours mean, under the map. */
function Legend({ board }: { board: Board }) {
  const { t } = useTranslation('tools');
  const { labels, stops, missing, hint } = legendScale(t, board.colorBy, board.tf, softFill);
  return (
    <div className="mt-4 flex flex-wrap items-start gap-x-6 gap-y-3 text-[13px] text-muted-foreground">
      <div className="w-52 shrink-0">
        <div aria-hidden className="h-2.5 w-full rounded-full border border-border" style={{ background: `linear-gradient(to right, ${stops.join(', ')})` }} />
        <div className="mt-1.5 flex justify-between text-xs tabular-nums">{labels.map((l) => <span key={l}>{l}</span>)}</div>
      </div>
      {missing && (
        <span className="flex items-center gap-2 text-xs">
          <span aria-hidden className="h-3 w-4 rounded-[3px] border border-border" style={{ background: NOT_RATED_SOFT }} />
          {missing}
        </span>
      )}
      <p className="-mt-1 max-w-[60ch] text-pretty leading-relaxed">{hint}</p>
    </div>
  );
}

function Empty({ mode, sector }: { mode: Board['mode']; sector: string | null }) {
  const { t } = useTranslation('tools');
  const mine = mode === 'my-stocks' && !sector;
  return (
    <div className={cn('flex items-center justify-center', MAP_BOX)}>
      <EmptyState
        pose="shrug"
        title={mine ? t('heatmapMyStocksEmptyTitle') : sector ? t('heatmapNoDataForSector', { sector }) : t('heatmapNoDataGeneric')}
        description={mine ? t('heatmapMyStocksEmptyDescription') : undefined}
        imageSize={120}
      >
        {mine && (
          <div className="flex justify-center gap-5 text-sm">
            <Link href="/holdings" className={textLink}>{t('heatmapGoToHoldings')}</Link>
            <Link href="/watchlist" className={textLink}>{t('heatmapGoToWatchlist')}</Link>
          </div>
        )}
      </EmptyState>
    </div>
  );
}

/** The sectors ranked, weighted by size like the boxes. A tap shows only that sector on the map. */
function Sectors({ board }: { board: Board }) {
  const { t } = useTranslation('tools');
  const { allSectors, sectorFilter, handleSectorSelect } = board;
  const rows = [...allSectors].sort((a, b) => b.change - a.change);
  const scale = Math.max(...rows.map((r) => Math.abs(r.change)), 0) || 1;
  return (
    <section aria-labelledby="heat-sectors" className="mt-12 sm:mt-16">
      <h2 id="heat-sectors" className="pb-3 font-(family-name:--font-display) text-2xl font-medium tracking-[-0.015em] sm:text-[28px]">{t('heatNextSectorsTitle')}</h2>
      <ul className="border-t border-border">
        {rows.map((row) => {
          const dir = direction(row.change);
          return (
            <li key={row.name} className="border-b border-border">
              <button
                type="button"
                aria-pressed={sectorFilter === row.name}
                onClick={() => handleSectorSelect(row.name)}
                className="grid min-h-14 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 rounded-lg px-1 py-3 text-left transition-colors hover:bg-muted/50 aria-pressed:bg-muted sm:grid-cols-[19rem_minmax(0,1fr)_5.5rem]"
              >
                <span className="text-base font-medium">{row.name} <span className="ml-1.5 whitespace-nowrap text-[13px] font-normal text-muted-foreground">{t('heatNextSectorCount', { count: row.stocks.length })}</span></span>
                {/* The figure beside it says the same; the bar grows from the middle, right for up. */}
                <span aria-hidden className="relative order-last col-span-full h-1.5 sm:order-none sm:col-span-1">
                  <span className="absolute -inset-y-1.5 left-1/2 w-px bg-border" />
                  <span
                    className={cn('absolute inset-y-0 rounded-full', row.change >= 0 ? 'left-1/2 bg-gain' : 'right-1/2 bg-loss')}
                    style={{ width: `${Math.min(50, (Math.abs(row.change) / scale) * 50)}%` }}
                  />
                </span>
                <span className={cn('text-right text-base font-medium tabular-nums', dir === 'up' ? 'text-gain-text' : dir === 'down' ? 'text-loss-text' : 'text-(--body)')}>
                  {fmtSignedPct(row.change)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
