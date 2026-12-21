'use client';

import { memo, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { StockMark } from '@/components/company/StockMark';
import { useSize } from '@/hooks/use-size';
import { cn } from '@/lib/utils';
import { todayET } from '@/lib/dates/calendar-format';
import { squarify, heatFill, softFill, colorScore, NOT_RATED_FILL, NOT_RATED_SOFT, type ColorBy, type Rect, type Timeframe } from '@/lib/heatmap/layout';
import { fmtDay, fmtSignedPct, reportsSoon, tileValue, type MarkKind, type SectorView } from './model';

// ─── Tile ─────────────────────────────────────────────────────────────────────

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
  soft,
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
  /** Paper and Night: page ink on a tint, instead of white on a dark tile. */
  soft: boolean;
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
        'absolute flex cursor-pointer select-none flex-col items-center justify-center gap-0.5 overflow-hidden',
        soft ? 'rounded-[5px] text-foreground hover:outline-foreground' : 'rounded-[3px] text-white hover:outline-white/80',
        inline && w > h && 'flex-row',
        'transition-opacity duration-150 hover:z-10 hover:outline hover:outline-2 hover:-outline-offset-2',
        dimmed && 'opacity-30'
      )}
      style={{
        left: x + 0.5,
        top: y + 0.5,
        width: Math.max(0, w - 1),
        height: Math.max(0, h - 1),
        background: fill,
        // Page ink, not white: a 6px sliver with a white edge would vanish into a light page.
        boxShadow: highlighted ? `inset 0 0 0 ${m < 24 ? 2 : 3}px var(--foreground)` : soft ? 'inset 0 0 0 1px var(--border-subtle)' : undefined,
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

export function HeatmapMap({
  sectors,
  colorBy,
  tf,
  owned,
  spotlight,
  searchTicker,
  soft = false,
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
  /** The Paper and Night colours. */
  soft?: boolean;
  onHover: (ticker: string | null, x: number, y: number) => void;
  onPick: (ticker: string, pointerType: string) => void;
  onSectorClick: (name: string) => void;
}) {
  const { t, i18n } = useTranslation('tools');
  const [ref, size] = useSize();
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
                  fill={score == null ? (soft ? NOT_RATED_SOFT : NOT_RATED_FILL) : (soft ? softFill : heatFill)(score)}
                  soft={soft}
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
