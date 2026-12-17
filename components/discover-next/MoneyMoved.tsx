'use client';

import Link from 'next/link';
import { useMemo, useState, type CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { TickerPreview } from '@/components/company/TickerPreview';
import { Segment } from '@/components/holdings-next/HeaderControls';
import { textLink } from '@/components/holdings-next/UpCard';
import { glyph, signedPct, toneClass } from '@/components/holdings-next/format';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useClock } from '@/hooks/use-clock';
import { useSize } from '@/hooks/use-size';
import { fmtTradingDate } from '@/lib/dates/clock';
import { SECTOR_BY_KEY, type DiscoverFeed, type SectorPerformance, type TickerItem, type Timeframe } from '@/lib/discover/discover-config';
import { squarify } from '@/lib/heatmap/layout';
import { direction } from '@/lib/holdings/day-move';
import { boxTint } from '@/lib/holdings/map-boxes';
import { displayCompanyName } from '@/lib/market-data/company-name';
import type { IndexMover } from '@/lib/market-data/index-movers';
import { cn } from '@/lib/utils';
import type { MoversResponse } from './data';
import type { When } from './Opening';

const VIEWS = ['sectors', 'movers'] as const;
const PERIODS: Timeframe[] = ['1D', '1W', '1M', 'YTD'];
/** Below this area (56 by 56) a box can't be read or tapped. */
const MIN_AREA = 56 * 56;
const SHOWN = 5;

const icon = { 'aria-hidden': true, viewBox: '0 0 16 16', className: 'h-3.5 w-3.5 shrink-0', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 } as const;

/** The page's one big picture: which sectors the money went to, or the stocks that moved most. */
export function MoneyMoved({ feed, movers, when, day }: {
  feed: DiscoverFeed | undefined;
  movers: MoversResponse | undefined;
  when: When;
  day: string;
}) {
  const { t } = useTranslation('discover');
  const [view, setView] = useState<(typeof VIEWS)[number]>('sectors');

  return (
    <section aria-labelledby="dn-money" className="mt-12 sm:mt-16">
      <h2 id="dn-money" className="font-(family-name:--font-display) text-[26px] leading-tight tracking-[-0.01em] sm:text-[32px]">{t('discoverNextMoneyTitle')}</h2>
      <div className="hn-stage relative mt-4 px-4 pb-[18px] pt-[18px] sm:px-6 sm:pb-6 sm:pt-[22px]">
        <div role="group" aria-label={t('discoverNextMoneyView')} className="relative mb-4 inline-grid grid-cols-2 rounded-full bg-secondary p-[3px]">
          <span aria-hidden className="hn-thumb" style={{ transform: `translateX(${view === 'movers' ? 100 : 0}%)` }} />
          {VIEWS.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={v === view}
              onClick={() => setView(v)}
              className={cn('hn-hit z-[1] inline-flex h-8 items-center justify-center gap-[7px] whitespace-nowrap rounded-full px-4 text-[13px] font-medium transition-colors duration-300', v === view ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}
            >
              {v === 'sectors' ? (
                <svg {...icon}><rect x="1.5" y="1.5" width="7" height="13" rx="1.5" /><rect x="10.5" y="1.5" width="4" height="6" rx="1.2" /><rect x="10.5" y="9.5" width="4" height="5" rx="1.2" /></svg>
              ) : (
                <svg {...icon}><path d="M2 11l3.5-3.5 2.5 2 5.5-5.5M10 4h3.5v3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
              )}
              {t(v === 'sectors' ? 'discoverNextViewSectors' : 'discoverNextViewMovers')}
            </button>
          ))}
        </div>

        {/* Hidden, not unmounted: the period and the open sector are still there on the way back. The movers list is much shorter than the map, so the card takes the height of what it shows. */}
        <div hidden={view !== 'sectors'}><SectorView feed={feed} when={when} day={day} /></div>
        <div hidden={view !== 'movers'}><MoversView data={movers} /></div>
      </div>
    </section>
  );
}

function SectorView({ feed, when, day }: { feed: DiscoverFeed | undefined; when: When; day: string }) {
  const { t } = useTranslation('discover');
  const [period, setPeriod] = useState<Timeframe>('1D');
  const [picked, setPicked] = useState<string | null>(null);
  const [ref, { w, h }] = useSize();
  const clock = useClock();

  const sectors = (feed?.sectors[period] ?? []).filter((s) => s.changePct != null);
  const weights = feed?.sectorWeights?.weights;
  const boxes = useMemo(() => {
    if (w <= 0 || h <= 0) return [];
    const weightOf = (s: SectorPerformance) => (weights ? weights[s.key] ?? 0 : 1);
    const total = sectors.reduce((sum, s) => sum + weightOf(s), 0);
    // A sector too small to tap still gets a box it can be tapped in.
    const floor = (total * MIN_AREA) / (w * h);
    return squarify(sectors, (s) => Math.max(weightOf(s), floor), { x: 0, y: 0, w, h });
  }, [sectors, weights, w, h]);

  const when1D = when === 'last' ? 'last' : when === 'now' ? 'now' : 'today';
  const periodKey = period === '1D' ? when1D : period;
  const leader = sectors[0];
  const laggard = sectors.at(-1);
  const focus = sectors.find((s) => s.key === picked);

  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <p className="max-w-[60ch] text-pretty text-sm leading-[1.55] text-(--body)">
          {leader && laggard && leader !== laggard && t(`discoverNextSectorsLine_${periodKey}`, { leader: leader.label, laggard: laggard.label, day })}{' '}
          {weights ? t('discoverNextSectorsSize') : t('discoverNextSectorsSizeNone')}
        </p>
        <Segment
          label={t('discoverNextPeriod')}
          options={PERIODS}
          names={{ '1D': t('discoverNextPeriod_1D'), '1W': t('discoverNextPeriod_1W'), '1M': t('discoverNextPeriod_1M'), YTD: t('discoverNextPeriod_YTD') }}
          value={period}
          onChange={setPeriod}
        />
      </div>

      <div ref={ref} className="relative -mx-[3px] mt-4 h-[460px] sm:h-[380px]">
        {!feed && <Skeleton className="absolute inset-0 rounded-xl" />}
        {feed && sectors.length === 0 && (
          <p role="alert" className="absolute inset-0 flex items-center justify-center text-center text-sm text-(--body)">{t('discoverNextSectorsNone')}</p>
        )}
        {boxes.map(({ item: s, x, y, w: bw, h: bh }, i) => {
          const pct = s.changePct!;
          const d = direction(pct);
          const share = weights?.[s.key];
          const said = `${s.label}, ${signedPct(pct)}${share ? `, ${t('discoverNextSectorShare', { pct: share.toFixed(1) })}` : ''}`;
          const pctText = `${glyph(d)} ${signedPct(pct)}`;
          const big = bw > 220 && bh > 150;
          // A name shows whole or not at all: the readout below and the label name the box either way.
          // The name wraps at its spaces and its size follows the box (container units), so Consumer Discretionary
          // fits a phone's narrow box. Only a box too narrow for its longest word at 10px goes without, and says it on hover.
          const name = Math.max(...s.label.split(' ').map((w) => w.length)) * 5.8 < bw - 20 ? s.label : null;
          return (
            <div key={s.key} className="absolute p-[3px]" style={{ left: x, top: y, width: bw, height: bh }}>
              <button
                type="button"
                aria-label={said}
                title={name ? undefined : said}
                aria-pressed={picked === s.key}
                aria-controls="dn-sector-panel"
                onClick={() => setPicked((p) => (p === s.key ? null : s.key))}
                className={cn('hn-box @container', Math.min(bw, bh) < 70 ? 'p-[7px]' : 'p-2.5 sm:p-3', picked === s.key && 'hn-box-on')}
                style={{
                  '--delay': `${i * 35}ms`,
                  '--tint': d === 'flat' ? 'transparent' : d === 'up' ? 'var(--gain)' : 'var(--loss)',
                  '--mix': `${d === 'flat' ? 0 : boxTint(pct)}%`,
                } as CSSProperties}
              >
                <span aria-hidden className="block text-left">
                  {name && <span className={cn('block font-semibold leading-tight text-foreground', big ? 'text-[15px]' : 'text-[clamp(10px,11cqi,12px)]')}>{name}</span>}
                  {big && <span className="mt-1 block text-xs text-(--body)">{SECTOR_BY_KEY.get(s.key)?.tagline}</span>}
                </span>
                {bh > 44 && bw > pctText.length * 7.5 + 24 && (
                  <span className={cn('block whitespace-nowrap text-left font-semibold tracking-tight tabular-nums', `hn-box-${d}`, big ? 'text-[26px]' : 'text-[13px]')}>{pctText}</span>
                )}
              </button>
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-[18px] gap-y-1 text-xs text-muted-foreground">
        <span>{t('discoverNextSectorsEtf')}</span>
        {feed?.sectorWeights && <span>{t('discoverNextSectorsWeightsAsOf', { date: fmtTradingDate(new Date(`${feed.sectorWeights.asOf}T12:00:00Z`), { month: 'short', day: 'numeric' }, clock) })}</span>}
      </div>

      <div id="dn-sector-panel" aria-live="polite">
        {focus && <SectorPanel key={focus.key} sector={focus} periodKey={periodKey} day={day} onClose={() => setPicked(null)} />}
      </div>
    </>
  );
}

/** One sector, opened: its move in words and the companies inside it. */
function SectorPanel({ sector, periodKey, day, onClose }: { sector: SectorPerformance; periodKey: string; day: string; onClose: () => void }) {
  const { t } = useTranslation('discover');
  const [all, setAll] = useState(false);
  const entry = SECTOR_BY_KEY.get(sector.key);
  const pct = sector.changePct!;
  const d = direction(pct);

  // The same query and key as the old sector rows, so either page warms it for the other.
  const { data, isLoading, isError, refetch } = useQuery<{ success: boolean; items: TickerItem[] }>({
    queryKey: ['discover-sector', sector.key],
    queryFn: async () => {
      const res = await fetch(`/api/discover/sector/${sector.key}`);
      if (!res.ok) throw new Error(`Sector failed: ${res.status}`);
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
  });
  // Sorted by today's move: a rising sector leads with its risers, a falling one with its fallers.
  const items = data?.items ?? [];
  const ordered = d === 'down' ? [...items].reverse() : items;
  const shown = all ? ordered : ordered.slice(0, 4);

  return (
    <div className="mt-5 border-t border-border pt-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-pretty font-(family-name:--font-display) text-[22px] leading-snug tracking-[-0.01em]">
            {t(`discoverNextSectorMoved_${periodKey}_${d}`, { sector: sector.label, pct: `${glyph(d)} ${Math.abs(pct).toFixed(2)}%`, day })}
          </h3>
          <p className="mt-1 text-sm text-(--body)">
            {entry?.tagline}. {t('discoverNextSectorPricedBy')}{' '}
            <Link href={`/etf/${sector.etf}`} className="font-mono underline decoration-border underline-offset-2 hover:decoration-foreground">{sector.etf}</Link>.
          </p>
        </div>
        <button type="button" onClick={onClose} className={cn(textLink, 'shrink-0')}>{t('discoverNextSectorClose')}</button>
      </div>

      <h4 className="mt-5 text-xs font-medium text-muted-foreground">{t('discoverNextSectorCompanies')}</h4>
      {isLoading ? (
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12 rounded-lg" />)}
        </div>
      ) : isError || items.length === 0 ? (
        <div role="alert" className="mt-2 flex items-center gap-3 text-sm text-(--body)">
          {t('discoverNextSectorCompaniesFailed')}
          <Button variant="outline" size="sm" onClick={() => void refetch()}>{t('discoverRetry')}</Button>
        </div>
      ) : (
        <>
          <ul className="mt-1 grid sm:grid-cols-2 sm:gap-x-8">
            {shown.map((c) => <CompanyRow key={c.ticker} symbol={c.ticker} name={c.name} logoUrl={c.logoUrl} pct={c.changePercent ?? null} />)}
          </ul>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
            {items.length > 4 && (
              <button type="button" onClick={() => setAll(!all)} className={textLink} aria-expanded={all}>
                {all ? t('discoverNextSectorFewer') : t('discoverNextSectorAll', { count: items.length, sector: sector.label })}
              </button>
            )}
            <Link href={`/stocks/${sector.key}`} className={textLink}>{t('discoverNextSectorDirectory', { sector: sector.label })}</Link>
          </div>
        </>
      )}
    </div>
  );
}

function CompanyRow({ symbol, name, logoUrl, pct, price, earnings }: { symbol: string; name: string | null; logoUrl: string | null; pct: number | null; price?: number; earnings?: boolean }) {
  const { t } = useTranslation('discover');
  const d = pct == null ? 'flat' : direction(pct);
  const shown = displayCompanyName(name ?? symbol, symbol);
  return (
    <li className="border-b border-border last:border-b-0 sm:[&:nth-last-child(2):nth-child(odd)]:border-b-0">
      {/* A company you don't know is the commonest case here: hover previews it. */}
      <TickerPreview ticker={symbol} card className="group flex min-h-12 items-center gap-3 py-2.5 focus-visible:outline-none">
        <CompanyLogo ticker={symbol} name={shown} logoUrl={logoUrl} size={28} decorative />
        <span className="min-w-0 flex-1">
          {/* clamp-ok: a company name in a dense row; the full name is one click away */}
          <span className="block truncate text-sm font-semibold text-foreground group-hover:underline">{shown}</span>
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="font-mono">{symbol}</span>
            {earnings && <span className="rounded border border-border px-1 py-px text-[10px] font-medium leading-none">{t('moversEarnings')}</span>}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className={cn('block text-sm font-semibold tabular-nums', toneClass(d))}>{pct == null ? '-' : `${glyph(d)} ${signedPct(pct)}`}</span>
          {price != null && <span className="block text-xs tabular-nums text-muted-foreground">${price.toFixed(2)}</span>}
        </span>
      </TickerPreview>
    </li>
  );
}

/** The S&P 500 and Nasdaq-100 names that rose and fell most, and before the open, this morning's. */
function MoversView({ data }: { data: MoversResponse | undefined }) {
  const { t } = useTranslation('discover');
  const [pick, setPick] = useState<'premarket' | 'last'>('premarket');
  const movers = data?.movers;
  const pre = data?.premarket && (data.premarket.gainers.length > 0 || data.premarket.losers.length > 0) ? data.premarket : null;
  const showPre = pre !== null && pick === 'premarket';
  const lists = showPre ? pre : movers;

  if (!data) {
    return (
      <div className="grid gap-x-10 sm:grid-cols-2">
        {[0, 1].map((c) => <div key={c} className="space-y-2">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12 rounded-lg" />)}</div>)}
      </div>
    );
  }
  if (!lists || (lists.gainers.length === 0 && lists.losers.length === 0)) {
    return <p className="py-10 text-center text-sm text-(--body)">{data.moversPending ? t('discoverNextMoversPending') : t('discoverNextMoversNone')}</p>;
  }

  const column = (title: string, rows: IndexMover[], empty: string) => (
    <div className="min-w-0">
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
      {rows.length === 0 ? (
        <p className="py-3 text-sm text-(--body)">{empty}</p>
      ) : (
        <ul className="mt-1">
          {rows.slice(0, SHOWN).map((m) => <CompanyRow key={m.symbol} symbol={m.symbol} name={m.name} logoUrl={m.logo_url} pct={m.changePercent} price={m.price} earnings={m.earnings} />)}
        </ul>
      )}
    </div>
  );

  return (
    <>
      {pre && (
        <div className="mb-4">
          <Segment
            label={t('moversToggleLabel')}
            options={['last', 'premarket'] as const}
            names={{ last: t('moversToggleLastFallback'), premarket: t('moversTogglePremarket') }}
            value={showPre ? 'premarket' : 'last'}
            onChange={setPick}
          />
        </div>
      )}
      <div className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
        {column(t('discoverNextRoseMost'), lists.gainers, t('moversNoneUp'))}
        {column(t('discoverNextFellMost'), lists.losers, t('moversNoneDown'))}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">{showPre ? t('moversFooterPremarket') : t('moversFooterNote')}</p>
    </>
  );
}
