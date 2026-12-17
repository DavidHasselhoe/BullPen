'use client';

import { useState, useCallback } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { SortIcon as BpSortIcon } from '@/components/icons/sort';
import { ArrowDownIcon, ArrowUpIcon } from '@/components/icons/arrow';
import { PriceTargetIcon } from '@/components/icons/price-target';
import { CloseIcon } from '@/components/icons/close';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';
import type { WatchlistItem } from '@/hooks/use-watchlist';
import { slugToAssetPath } from '@/lib/assets/asset-type';
import type { EnhancedDataMap } from '@/hooks/use-watchlist-enhanced';
import { TermTooltip } from '@/components/ui/TermTooltip';
import { getGlossaryEntry } from '@/lib/finance/glossary';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { displayCompanyName } from '@/lib/market-data/company-name';
import { todayET } from '@/lib/dates/calendar-format';
import { RangeBar, StockPlanDialog, formatQuotePrice } from './StockPlan';
import { PriceFlash } from '@/components/ui/price-flash';

const THESIS_KEY = { bull: 'watchlistThesisBull', bear: 'watchlistThesisBear', neutral: 'watchlistThesisNeutral' } as const;

interface Quote {
  price: number;
  change: number;
  changePercent: number;
  /** From the last-known-price cache, not a fresh quote — render as "last close". */
  stale?: boolean;
}

interface WatchlistTableProps {
  items: WatchlistItem[];
  quotes: Record<string, Quote | null>;
  /** Percent change since each stock was added to this list; null while unpriced or added today. */
  sinceAdded?: Record<string, number | null>;
  enhancedData?: EnhancedDataMap;
  onRemove: (symbol: string) => void;
  isRemoving?: (symbol: string) => boolean;
  /** The plan's buy price per stock. Given, the table gets a Buy price column. */
  buyBelow?: (symbol: string) => number | null;
}

type SortKey = 'buy' | 'symbol' | 'price' | 'changePercent' | 'health' | 'earnings' | 'marketCap' | 'added_at' | 'sinceAdded';
type SortDir = 'asc' | 'desc';

function gradeToNum(grade: string | undefined): number {
  return { A: 5, B: 4, C: 3, D: 2, F: 1 }[grade ?? ''] ?? 0;
}

/** Ink, not green: a grade is not a gain (DESIGN.md, the One Signal Rule). The letter carries it. */
function gradeColor(grade: string) {
  return grade === 'A' || grade === 'B' ? 'text-foreground' : 'text-muted-foreground';
}

/** Gain and loss in the signal tokens, with the arrow so colour is never alone. */
const tone = (v: number) => (v > 0 ? 'text-(--gain-text)' : v < 0 ? 'text-(--loss-text)' : 'text-muted-foreground');
const arrow = (v: number) => (v > 0 ? '▲ ' : v < 0 ? '▼ ' : '');

function fmtMarketCap(n: number): string {
  if (n >= 1e12) return `$${(n / 1e12).toFixed(1)}T`;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(0)}M`;
  return `$${n.toLocaleString()}`;
}

function SortIcon({ col, sortKey, dir }: { col: SortKey; sortKey: SortKey; dir: SortDir }) {
  if (col !== sortKey) return <BpSortIcon className="h-3.5 w-3.5 opacity-30" />;
  return dir === 'asc'
    ? <ArrowUpIcon className="h-3.5 w-3.5" />
    : <ArrowDownIcon className="h-3.5 w-3.5" />;
}

function Col({
  label, col, sortKey, sortDir, onSort,
}: {
  label: string; col: SortKey; sortKey: SortKey; sortDir: SortDir; onSort: (col: SortKey) => void;
}) {
  // Native title tooltip from the glossary — a lightweight explanation without
  // nesting a Radix tooltip trigger inside the sort button.
  const hint = getGlossaryEntry(label)?.description;
  return (
    <button
      onClick={() => onSort(col)}
      title={hint}
      className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
    >
      {label}
      <SortIcon col={col} sortKey={sortKey} dir={sortDir} />
    </button>
  );
}

export function WatchlistTable({ items, quotes, sinceAdded, enhancedData, onRemove, isRemoving, buyBelow }: WatchlistTableProps) {
  const { t } = useTranslation('watchlist');
  const locale = useIntlLocale();
  const [sortKey, setSortKey] = useState<SortKey>('added_at');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const queryClient = useQueryClient();
  // The new page adds a Buy price column; to stay inside the page, the thesis moves beside the ticker and the date under Since added.
  const compact = !!buyBelow;

  const prefetchSnapshot = useCallback((ticker: string) => {
    queryClient.prefetchQuery({
      queryKey: ['stock-snapshot', ticker],
      queryFn: () => fetch(`/api/stock/${ticker}/snapshot`).then((r) => r.json()),
      staleTime: 2 * 60 * 1000,
    });
  }, [queryClient]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  }

  const sorted = [...items].sort((a, b) => {
    const qa = quotes[a.symbol];
    const qb = quotes[b.symbol];
    const ea = enhancedData?.[a.symbol];
    const eb = enhancedData?.[b.symbol];

    let cmp = 0;
    switch (sortKey) {
      case 'symbol': cmp = a.symbol.localeCompare(b.symbol); break;
      case 'price': cmp = (qa?.price ?? -Infinity) - (qb?.price ?? -Infinity); break;
      case 'changePercent': cmp = (qa?.changePercent ?? -Infinity) - (qb?.changePercent ?? -Infinity); break;
      case 'health': cmp = gradeToNum(ea?.healthScore?.grade) - gradeToNum(eb?.healthScore?.grade); break;
      case 'earnings': {
        const da = ea?.daysToEarnings ?? Infinity;
        const db = eb?.daysToEarnings ?? Infinity;
        cmp = da - db;
        break;
      }
      case 'marketCap': cmp = (ea?.marketCap ?? -Infinity) - (eb?.marketCap ?? -Infinity); break;
      case 'added_at': cmp = a.added_at.localeCompare(b.added_at); break;
      case 'buy': {
        // How far above its buy price: the nearest first when ascending. No price set sorts last.
        const gap = (x: WatchlistItem) => { const b = buyBelow?.(x.symbol); const p = quotes[x.symbol]?.price; return b && p ? p / b - 1 : Infinity; };
        cmp = gap(a) - gap(b);
        if (!Number.isFinite(cmp)) cmp = Number.isFinite(gap(a)) ? -1 : Number.isFinite(gap(b)) ? 1 : 0;
        break;
      }
      case 'sinceAdded': cmp = (sinceAdded?.[a.symbol] ?? -Infinity) - (sinceAdded?.[b.symbol] ?? -Infinity); break;
    }

    return sortDir === 'asc' ? cmp : -cmp;
  });

  return (
    <div className="rounded-xl border border-border overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/40 hover:bg-muted/40">
            <TableHead className="w-48"><Col sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} label={t('watchlistColSymbol')} col="symbol" /></TableHead>
            <TableHead><Col sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} label={t('watchlistColPrice')} col="price" /></TableHead>
            <TableHead><Col sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} label={t('watchlistColChange')} col="changePercent" /></TableHead>
            <TableHead className="text-xs font-medium text-muted-foreground">{t('watchlistCol52w')}</TableHead>
            <TableHead><Col sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} label={t('watchlistColMktCap')} col="marketCap" /></TableHead>
            <TableHead className="text-xs font-medium text-muted-foreground"><TermTooltip term="P/E" /></TableHead>
            <TableHead><Col sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} label={t('watchlistColHealth')} col="health" /></TableHead>
            <TableHead><Col sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} label={t('watchlistColEarnings')} col="earnings" /></TableHead>
            {!compact && <TableHead className="text-xs font-medium text-muted-foreground"><TermTooltip term="Thesis" /></TableHead>}
            {!compact && <TableHead><Col sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} label={t('watchlistColAdded')} col="added_at" /></TableHead>}
            <TableHead><Col sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} label={t('watchlistColSinceAdded')} col="sinceAdded" /></TableHead>
            {buyBelow && <TableHead><Col sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} label={t('wlNextColBuy')} col="buy" /></TableHead>}
            <TableHead className="w-20" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {sorted.map((item) => {
            const q = quotes[item.symbol];
            const enhanced = enhancedData?.[item.symbol];
            const isUp = (q?.changePercent ?? 0) > 0;
            const isDown = (q?.changePercent ?? 0) < 0;
            const removing = isRemoving?.(item.symbol) ?? false;

            return (
              <TableRow key={item.symbol} className={cn(removing && 'opacity-40')}>
                <TableCell>
                  <Link href={slugToAssetPath(item.symbol)} onMouseEnter={() => prefetchSnapshot(item.symbol)} className="hover:underline">
                    {/* clamp-ok: a company name is a short label; the full legal name is on hover. */}
                    <span className="font-semibold text-foreground truncate max-w-[180px] inline-block align-middle" title={item.company_name || undefined}>
                      {item.display_name || displayCompanyName(item.company_name || item.symbol, item.symbol)}
                    </span>
                    <span className="ml-2 text-xs text-muted-foreground align-middle">{item.symbol}</span>
                    {compact && enhanced?.thesisSentiment && (
                      <span className={cn('ml-2 align-middle text-xs font-medium', enhanced.thesisSentiment === 'neutral' ? 'text-muted-foreground' : 'text-foreground')}>
                        {t(THESIS_KEY[enhanced.thesisSentiment])}
                      </span>
                    )}
                  </Link>
                </TableCell>

                <TableCell
                  className={cn('font-mono tabular-nums font-medium', q?.stale && 'text-muted-foreground')}
                  title={q?.stale ? t('watchlistStaleTitle') : undefined}
                >
                  {q ? <PriceFlash value={q.price}>{q.price.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</PriceFlash> : '—'}
                </TableCell>

                <TableCell>
                  {q ? (
                    <div
                      className={cn(
                        'font-mono tabular-nums text-sm font-medium leading-tight',
                        tone(isUp ? 1 : isDown ? -1 : 0),
                        q.stale && 'opacity-60'
                      )}
                      title={q.stale ? t('watchlistStaleTitle') : undefined}
                    >
                      <div><span aria-hidden className="text-[0.75em]">{arrow(q.changePercent ?? 0)}</span>{isUp ? '+' : ''}{(q.changePercent ?? 0).toFixed(2)}%</div>
                      <div className="text-xs opacity-70">
                        {isUp ? '+' : ''}{(q.change ?? 0) >= 0 && !isUp ? '' : ''}{(q.change ?? 0).toFixed(2)}
                      </div>
                    </div>
                  ) : '—'}
                </TableCell>

                <TableCell>
                  {q && enhanced?.week52Low != null && enhanced.week52High != null ? (
                    <RangeBar
                      low={enhanced.week52Low}
                      high={enhanced.week52High}
                      price={q.price}
                      className="w-20"
                      label={t('planRangeAria', {
                        low: formatQuotePrice(enhanced.week52Low, item.symbol, locale),
                        high: formatQuotePrice(enhanced.week52High, item.symbol, locale),
                        price: formatQuotePrice(q.price, item.symbol, locale),
                      })}
                    />
                  ) : '—'}
                </TableCell>

                <TableCell className="font-mono tabular-nums text-sm text-muted-foreground">
                  {enhanced?.marketCap != null ? fmtMarketCap(enhanced.marketCap) : '—'}
                </TableCell>

                <TableCell className="font-mono tabular-nums text-sm text-muted-foreground">
                  {enhanced?.peRatio != null && enhanced.peRatio > 0
                    ? enhanced.peRatio.toFixed(1)
                    : '—'}
                </TableCell>

                <TableCell>
                  {enhanced?.healthScore ? (
                    <span className={cn('text-sm font-bold', gradeColor(enhanced.healthScore.grade))}>
                      {enhanced.healthScore.grade}
                    </span>
                  ) : '—'}
                </TableCell>

                <TableCell className="text-sm">
                  {enhanced?.daysToEarnings != null ? (
                    <span className={cn(
                      enhanced.daysToEarnings === 0 ? 'font-medium text-foreground' : enhanced.daysToEarnings <= 14 ? 'text-foreground' : 'text-muted-foreground'
                    )}>
                      {enhanced.daysToEarnings === 0 ? t('watchlistTableEarningsToday') : t('watchlistTableEarningsInDays', { days: enhanced.daysToEarnings })}
                    </span>
                  ) : '—'}
                </TableCell>

                {!compact && <TableCell>
                  {enhanced?.thesisSentiment ? (
                    <span className={cn(
                      'text-xs font-medium',
                      enhanced.thesisSentiment === 'neutral' ? 'text-muted-foreground' : 'text-foreground',
                    )}>
                      {t(THESIS_KEY[enhanced.thesisSentiment])}
                    </span>
                  ) : '—'}
                </TableCell>}

                {!compact && <TableCell className="text-xs text-muted-foreground">
                  {new Date(item.added_at).toLocaleDateString(locale, { month: 'short', day: 'numeric' })}
                </TableCell>}

                <TableCell className="font-mono text-sm tabular-nums">
                  {(() => {
                    const pct = sinceAdded?.[item.symbol];
                    if (pct == null) {
                      const addedToday = new Date(item.added_at).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) === todayET();
                      return <span className="text-xs text-muted-foreground">{addedToday ? t('watchlistSinceAddedNew') : '—'}</span>;
                    }
                    return (
                      <span className={cn('font-medium', tone(pct))}>
                        <span aria-hidden className="text-[0.75em]">{arrow(pct)}</span>{pct > 0 ? '+' : ''}{pct.toFixed(2)}%
                      </span>
                    );
                  })()}
                  {compact && (
                    <span className="block font-sans text-xs text-muted-foreground">
                      {t('wlNextAddedOn', { date: new Date(item.added_at).toLocaleDateString(locale, { month: 'short', day: 'numeric' }) })}
                    </span>
                  )}
                </TableCell>

                {buyBelow && (
                  <TableCell className="text-xs tabular-nums">
                    {(() => {
                      const b = buyBelow(item.symbol);
                      if (b == null) return <span className="text-muted-foreground">—</span>;
                      const at = formatQuotePrice(b, item.symbol, locale);
                      if (!q) return at;
                      return q.price <= b
                        ? <span className="font-medium text-foreground">{t('wlNextAtBuy', { price: at })}</span>
                        : <span className="text-muted-foreground">{t('wlNextAboveBuyShort', { price: at, pct: ((q.price / b - 1) * 100).toFixed(1) })}</span>;
                    })()}
                  </TableCell>
                )}

                <TableCell>
                  <div className="flex items-center">
                    <StockPlanDialog
                      symbol={item.symbol}
                      companyName={item.company_name}
                      price={q?.price ?? null}
                      week52Low={enhanced?.week52Low ?? null}
                      week52High={enhanced?.week52High ?? null}
                      thesisText={enhanced?.thesisText ?? null}
                      thesisSentiment={enhanced?.thesisSentiment ?? null}
                      trigger={
                        <button
                          type="button"
                          className="flex h-8 w-8 items-center justify-center rounded text-muted-foreground hover:text-foreground transition-colors"
                          aria-label={t('planButtonTitle', { symbol: item.symbol })}
                          title={t('planButtonTitle', { symbol: item.symbol })}
                        >
                          <PriceTargetIcon className="h-3.5 w-3.5" />
                        </button>
                      }
                    />
                    <button
                      onClick={() => onRemove(item.symbol)}
                      disabled={removing}
                      className="flex h-8 w-8 items-center justify-center rounded text-muted-foreground hover:text-destructive transition-colors"
                      aria-label={t('watchlistTableRemoveAriaLabel', { symbol: item.symbol })}
                    >
                      <CloseIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
