'use client';

import { useState, useMemo, useCallback, useEffect, useRef, type ReactNode } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useRouter } from 'next/navigation';
import { useEntitlements } from '@/hooks/use-entitlements';
import { useAuth } from '@/hooks/use-auth';
import { useAddToWatchlist } from '@/hooks/use-watchlist';
import { ExportMenu } from '@/components/export/ExportMenu';
import { buildCsv, downloadCsv, exportStem } from '@/lib/export/csv';
import { downloadPdf } from '@/lib/export/pdf';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ArrowDownIcon, ArrowUpIcon } from '@/components/icons/arrow';
import { CompareIcon } from '@/components/icons/compare';
import { AddToListIcon } from '@/components/icons/add-to-list';
import { PriceAlertIcon } from '@/components/icons/price-alert';
import { SortIcon } from '@/components/icons/sort';
import { ChevronLeftIcon, ChevronRightIcon } from '@/components/icons/chevron';
import { CloseIcon } from '@/components/icons/close';
import { SpinnerIcon } from '@/components/icons/spinner';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { TickerPreview } from '@/components/company/TickerPreview';
import { EmptyState } from '@/components/ui/EmptyState';
import type { ScreenerRow } from '@/app/api/screener/route';
import type { HeatmapPriceEntry } from '@/hooks/use-heatmap-stream';
import { cn } from '@/lib/utils';
import { slugToAssetPath } from '@/lib/assets/asset-type';
import { getGlossaryEntry } from '@/lib/finance/glossary';
import { SCREENER_COLUMNS, getScreenerColumns, type ScreenerColumn } from './screener-columns';
import { AlertDialog } from '@/components/alerts/AlertDialog';
import { useSignupGate, useResumeAction } from '@/components/auth/SignupGate';
import { displayCompanyName } from '@/lib/market-data/company-name';

type SortDir = 'asc' | 'desc';
const PAGE_SIZE_OPTIONS = [25, 50, 100];
const COMPARE_MIN = 2;
const COMPARE_MAX = 5;

/** Rows older than this (mid/small caps on the slower refresh tier) get a freshness marker. */
const STALE_AFTER_DAYS = 3;

/** Returns a tooltip label when a row's fundamentals are older than the freshness window. */
function stalenessLabel(updatedAt: string | null | undefined, t: TFunction): string | null {
  if (!updatedAt) return null;
  const ms = Date.now() - new Date(updatedAt).getTime();
  if (!isFinite(ms) || ms < 0) return null;
  const days = Math.floor(ms / 86_400_000);
  if (days < STALE_AFTER_DAYS) return null;
  return t('screenerStalenessLabel', { count: days });
}

interface ScreenerResultsProps {
  data: ScreenerRow[];
  livePrices?: Map<string, HeatmapPriceEntry>;
  /** Ordered, visibility-filtered columns from the column chooser. */
  visibleColumns?: ScreenerColumn[];
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  /** Seeds the initial sort only — a preset starting point, not a lock. The
   *  column headers (and the mobile sort dropdown) still control sortKey/
   *  sortDir exactly as before once mounted. A caller that wants to change
   *  the preset after the fact (e.g. a filter chip) should remount via a
   *  `key` change rather than expect these to react to a later prop update. */
  initialSortKey?: string;
  initialSortDir?: SortDir;
  /** Reports the rows on the current page in display order, and the sort behind them. Feeds Bull's page context. */
  onVisibleRowsChange?: (view: { tickers: string[]; sortKey: string; sortDir: SortDir }) => void;
  /** Shown under "No matches": a way out, e.g. "Remove Dividend 4%+ to see 12 stocks". */
  emptyAction?: ReactNode;
}

export function ScreenerResults({
  data,
  livePrices,
  visibleColumns,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  initialSortKey = 'market_cap',
  initialSortDir = 'desc',
  onVisibleRowsChange,
  emptyAction,
}: ScreenerResultsProps) {
  const { t } = useTranslation('tools');
  const router = useRouter();
  const { isPro } = useEntitlements();
  const { isAuthenticated } = useAuth();
  const addToWatchlist = useAddToWatchlist();
  const openGate = useSignupGate();
  const fallbackColumns = useMemo(() => getScreenerColumns(t), [t]);
  const columns = visibleColumns ?? fallbackColumns;
  const [sortKey, setSortKey] = useState<string>(initialSortKey);
  const [sortDir, setSortDir] = useState<SortDir>(initialSortDir);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [isBulkAdding, setIsBulkAdding] = useState(false);
  const [addResult, setAddResult] = useState<{ added: number; failed: string[] } | null>(null);

  // Selection is a UI-only convenience over the current result set — reset it
  // whenever the underlying rows change (new filters/view), rather than let it
  // silently keep referencing tickers that scrolled out of the current screen.
  useEffect(() => {
    setSelected(new Set());
  }, [data]);

  const toggleSelected = useCallback((ticker: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(ticker)) next.delete(ticker);
      else next.add(ticker);
      return next;
    });
  }, []);

  const sorted = useMemo(() => {
    // Visible columns first: a page can pass its own (the index pages' fund weight), which isn't in the static list.
    const col = columns.find((c) => c.key === sortKey) ?? SCREENER_COLUMNS.find((c) => c.key === sortKey);
    const primary = (a: ScreenerRow, b: ScreenerRow): number => {
      if (sortKey === 'ticker') {
        return sortDir === 'asc'
          ? a.ticker.localeCompare(b.ticker)
          : b.ticker.localeCompare(a.ticker);
      }
      const av = col ? col.getValue(a, livePrices?.get(a.ticker)) : null;
      const bv = col ? col.getValue(b, livePrices?.get(b.ticker)) : null;
      if (av == null && bv == null) return 0;
      if (av == null) return 1;   // nulls sort last regardless of direction
      if (bv == null) return -1;
      return sortDir === 'asc' ? av - bv : bv - av;
    };
    // Ties (Health Score is an integer, ~65 stocks can share one) go largest
    // market cap first whatever the direction, then ticker. The tooltip says so.
    // A missing cap is -Infinity; two of them subtract to NaN, which falls through.
    return [...data].sort((a, b) =>
      primary(a, b)
      || (b.market_cap ?? -Infinity) - (a.market_cap ?? -Infinity)
      || a.ticker.localeCompare(b.ticker));
  }, [data, columns, sortKey, sortDir, livePrices]);

  const totalPages = Math.ceil(sorted.length / pageSize);
  const paginated = useMemo(
    () => sorted.slice((page - 1) * pageSize, page * pageSize),
    [sorted, page, pageSize]
  );

  // Keyed on the ticker string, not the array: sorting by a live price column
  // re-sorts on every tick, and the order rarely actually changes.
  const visibleTickers = paginated.map((r) => r.ticker).join(',');
  useEffect(() => {
    onVisibleRowsChange?.({ tickers: visibleTickers ? visibleTickers.split(',') : [], sortKey, sortDir });
  }, [visibleTickers, sortKey, sortDir, onVisibleRowsChange]);

  const allOnPageSelected = paginated.length > 0 && paginated.every((r) => selected.has(r.ticker));
  const toggleSelectAllOnPage = useCallback(() => {
    setSelected((prev) => {
      const next = new Set(prev);
      const allSelected = paginated.every((r) => next.has(r.ticker));
      for (const r of paginated) {
        if (allSelected) next.delete(r.ticker);
        else next.add(r.ticker);
      }
      return next;
    });
  }, [paginated]);

  const selectedTickers = useMemo(() => [...selected], [selected]);
  const canCompare = selectedTickers.length >= COMPARE_MIN && selectedTickers.length <= COMPARE_MAX;

  const compareSelected = useCallback(() => {
    if (!canCompare) return;
    router.push(`/tools/compare?tickers=${selectedTickers.join(',')}`);
  }, [canCompare, selectedTickers, router]);

  const addTickers = useCallback(async (tickers: string[]) => {
    setIsBulkAdding(true);
    setAddResult(null);
    try {
      // No listId passed — POST /api/watchlist resolves the caller's first
      // list (or creates a default one) server-side when it's omitted.
      // Best-effort: add every selection; one failure shouldn't abort the
      // rest (same pattern as WatchlistTemplatesDialog's bulk add).
      const results = await Promise.allSettled(
        tickers.map((ticker) => {
          const row = data.find((r) => r.ticker === ticker);
          return addToWatchlist.mutateAsync({ symbol: ticker, company_name: row?.name ?? ticker });
        })
      );
      // What failed stays selected, so trying again is one tap.
      const failed = tickers.filter((_, i) => results[i].status === 'rejected');
      setSelected(new Set(failed));
      setAddResult({ added: tickers.length - failed.length, failed });
    } finally {
      setIsBulkAdding(false);
    }
  }, [data, addToWatchlist]);

  const addSelectedToWatchlist = useCallback(() => {
    // The sign-up dialog over this screener (SignupGate); it returns here,
    // filters and all, and adds the selection (which a reload would lose, so
    // it rides in the resume). It used to be a bare /login.
    if (!isAuthenticated) {
      openGate({
        source: 'screener_watchlist',
        context: t('screenerGuestWatchlistContext', { count: selectedTickers.length }),
        resume: `watchlist-add:${selectedTickers.slice(0, 25).join(',')}`,
      });
      return;
    }
    void addTickers(selectedTickers);
  }, [isAuthenticated, selectedTickers, addTickers, openGate, t]);

  // Signed up from "Add to watchlist": add what they had selected, once the
  // rows (for company names) are back.
  useResumeAction('watchlist-add', (value) => {
    void addTickers(value.split(',').filter(Boolean));
    return true;
  }, data.length > 0);

  /**
   * One row model for both formats.
   *
   * Values come from each column's `getValue`, which returns a raw number and
   * already normalises percent scale (fractionToPct), so the file agrees with
   * the screen and a spreadsheet reads every figure as a number. The old
   * version hand-rolled its own CSV here, quoting only the company name and
   * shipping no BOM; it now goes through lib/export/csv like holdings does.
   */
  const buildExportTable = useCallback((source: ScreenerRow[]) => {
    const headers = [
      t('screenerCompanyColumnLabel'),
      t('screenerCsvTicker'),
      t('screenerCsvSector'),
      ...columns.map((c) => (c.exportInBillions ? `${c.label} ($B)` : c.label)),
    ];
    const rows = source.map((row) => {
      const live = livePrices?.get(row.ticker);
      return [
        row.name,
        row.ticker,
        row.sector ?? '',
        ...columns.map((col) => {
          const value = col.getValue(row, live);
          // 3 dp so a $12M company reads 0.012 rather than rounding to zero.
          return col.exportInBillions && value != null ? Number((value / 1e9).toFixed(3)) : value;
        }),
      ];
    });
    // Company, Ticker and Sector are text; every column after them is a figure.
    const numericColumns = columns.map((_, i) => i + 3);
    const meta = {
      Exported: new Date().toISOString().slice(0, 10),
      Rows: source.length === sorted.length ? String(source.length) : `${source.length} selected of ${sorted.length}`,
      // Records which columns were on, so a file is reproducible after the
      // fact rather than an anonymous grid of numbers.
      Columns: headers.slice(3).join(' | '),
    };
    return { headers, rows, numericColumns, meta };
  }, [sorted.length, columns, livePrices, t]);

  const exportCsv = useCallback((source: ScreenerRow[]) => {
    const { headers, rows, meta } = buildExportTable(source);
    downloadCsv(`${exportStem('screener')}.csv`, buildCsv({ headers, rows, meta }));
  }, [buildExportTable]);

  const exportPdf = useCallback(async (source: ScreenerRow[]) => {
    const { headers, rows, numericColumns, meta } = buildExportTable(source);
    await downloadPdf(`${exportStem('screener')}.pdf`, {
      title: t('screenerTitle', { defaultValue: 'Stock Screener' }),
      meta,
      headers,
      rows,
      numericColumns,
      orientation: 'landscape',
    });
  }, [buildExportTable, t]);

  // In table order, so a selected export matches what the user sees.
  const selectedRows = useMemo(() => sorted.filter((r) => selected.has(r.ticker)), [sorted, selected]);

  // Columns past the right edge of the table's scroll box. With 10+ columns
  // the table is wider than the results area, and the only scrollbar sits
  // under the last row (Windows hides it until hovered), so columns toggled on
  // in the chooser looked like they never appeared.
  const [hiddenRight, setHiddenRight] = useState(0);
  const scrollBoxRef = useRef<HTMLElement | null>(null);
  const tableWrapRef = useRef<HTMLDivElement | null>(null);
  const trackOverflow = useCallback((el: HTMLDivElement | null) => {
    tableWrapRef.current = el;
    const box = el?.querySelector<HTMLElement>('[data-slot="table-container"]');
    if (!box) return;
    scrollBoxRef.current = box;
    const measure = () => {
      const edge = box.scrollLeft + box.clientWidth;
      let n = 0;
      box.querySelectorAll<HTMLElement>('th[data-col]').forEach((th) => {
        if (th.offsetLeft + th.offsetWidth / 2 > edge) n++;
      });
      setHiddenRight(n);
    };
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    if (box.firstElementChild) ro.observe(box.firstElementChild);
    box.addEventListener('scroll', measure, { passive: true });
    return () => {
      ro.disconnect();
      box.removeEventListener('scroll', measure);
    };
  }, []);
  const scrollTableRight = () => {
    const box = scrollBoxRef.current;
    if (!box) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.scrollBy({ left: box.clientWidth * 0.75, behavior: reduce ? 'auto' : 'smooth' });
  };

  // The rows scroll inside their own box, so a new page would otherwise open
  // wherever the last one was left: at row 80 of a fresh page. Back to its
  // first row, and the table's top back on screen if the page had moved past it.
  const changePage = (next: number) => {
    onPageChange(next);
    scrollBoxRef.current?.scrollTo({ top: 0 });
    const wrap = tableWrapRef.current;
    // 80px = scroll-mt-20 on the wrapper: under the sticky nav counts as off screen.
    if (wrap && wrap.getBoundingClientRect().top < 80) wrap.scrollIntoView({ block: 'start' });
  };

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const sortIcon = (col: string) => {
    if (sortKey !== col) return <SortIcon className="h-3 w-3 opacity-30" />;
    return sortDir === 'asc'
      ? <ArrowUpIcon className="h-3 w-3 text-primary" />
      : <ArrowDownIcon className="h-3 w-3 text-primary" />;
  };

  if (data.length === 0 || sorted.length === 0) {
    return (
      <div className="flex items-center justify-center py-10">
        <EmptyState
          pose="search"
          title={t('screenerNoMatchesTitle')}
          description={t('screenerNoMatchesDescription')}
          imageSize={140}
        >
          {emptyAction}
        </EmptyState>
      </div>
    );
  }

  const startItem = (page - 1) * pageSize + 1;
  const endItem = Math.min(page * pageSize, sorted.length);

  return (
    <div className="space-y-3">
      {addResult && addResult.failed.length > 0 && (
        <p role="alert" className="text-sm text-loss-text">{t('screenerAddFailed', { symbols: addResult.failed.join(', ') })}</p>
      )}
      {addResult && addResult.failed.length === 0 && selected.size === 0 && (
        <p role="status" className="text-sm text-muted-foreground">{t('screenerAddedToWatchlist', { count: addResult.added })}</p>
      )}
      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 px-3 py-2">
          <span className="text-xs font-medium text-foreground">
            {t('screenerSelectedCount', { count: selected.size })}
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <ExportMenu
              onExportCsv={() => exportCsv(selectedRows)}
              onExportPdf={() => exportPdf(selectedRows)}
              isPro={isPro}
              label={t('screenerExportLabel')}
              csvLabel="CSV"
              pdfLabel="PDF"
              errorLabel={t('screenerExportFailed')}
              title={isPro ? undefined : t('screenerExportCsvProOnly')}
              className="h-7 gap-1.5 rounded-md border bg-background px-2.5 font-medium text-foreground shadow-xs hover:bg-accent hover:text-accent-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50"
            />
            <Button
              variant="outline"
              size="sm"
              className="h-7 gap-1.5 text-xs"
              disabled={!canCompare}
              onClick={compareSelected}
              title={canCompare ? undefined : t('screenerCompareBoundsHint', { min: COMPARE_MIN, max: COMPARE_MAX })}
            >
              <CompareIcon className="h-3.5 w-3.5" />
              {t('screenerCompareSelected')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 gap-1.5 text-xs"
              disabled={isBulkAdding}
              onClick={addSelectedToWatchlist}
            >
              {isBulkAdding ? <SpinnerIcon className="h-3.5 w-3.5 animate-spin" /> : <AddToListIcon className="h-3.5 w-3.5" />}
              {t('screenerAddSelectedToWatchlist')}
            </Button>
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={t('screenerClearSelection')}
            >
              <CloseIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ── Mobile: sort control + card list (the table is unusable < md) ── */}
      <div className="space-y-2 md:hidden">
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">{t('screenerSortLabel')}</span>
          <select
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value)}
            className="h-8 flex-1 rounded-md border border-input bg-background px-2 text-xs"
          >
            <option value="ticker">{t('screenerCsvTicker')}</option>
            {columns.map((c) => (
              <option key={c.key} value={c.key}>{c.label}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
            aria-label={sortDir === 'asc' ? t('screenerSortDescendingAriaLabel') : t('screenerSortAscendingAriaLabel')}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-input text-muted-foreground hover:text-foreground"
          >
            {sortDir === 'asc' ? <ArrowUpIcon className="h-4 w-4" /> : <ArrowDownIcon className="h-4 w-4" />}
          </button>
        </div>

        {paginated.map((row) => {
          const live = livePrices?.get(row.ticker);
          const stale = stalenessLabel(row.updated_at, t);
          return (
            <div key={row.ticker} className="rounded-xl border bg-card p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  {/* The label is the 44px tap area around a 16px box. */}
                  <label className="-m-3.5 inline-flex shrink-0 p-3.5">
                    <Checkbox
                      checked={selected.has(row.ticker)}
                      onCheckedChange={() => toggleSelected(row.ticker)}
                      aria-label={t('screenerSelectRow', { ticker: row.ticker })}
                      className="shrink-0"
                    />
                  </label>
                  <Link href={slugToAssetPath(row.ticker)} className="flex min-w-0 items-center gap-2.5">
                    <CompanyLogo name={row.name} ticker={row.ticker} logoUrl={row.logo_url} size={32} className="shrink-0 rounded" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold text-foreground">{row.ticker}</span>
                        {stale && <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-400/70" title={stale} />}
                        {row.sector && <Badge variant="outline" className="px-1 py-0 text-[11px]">{row.sector}</Badge>}
                      </div>
                      <span className="block truncate text-xs text-muted-foreground" title={row.name}>{displayCompanyName(row.name, row.ticker)}</span>
                    </div>
                  </Link>
                </div>
                <AlertDialog
                  symbol={row.ticker}
                  companyName={row.name}
                  trigger={
                    <button
                      type="button"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                      title={t('screenerSetAlertFor', { ticker: row.ticker })}
                    >
                      <PriceAlertIcon className="h-4 w-4" />
                    </button>
                  }
                />
              </div>
              {columns.length > 0 && (
                <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5">
                  {columns.slice(0, 4).map((col) => (
                    <div key={col.key} className="flex items-center justify-between gap-2">
                      <span
                        className="truncate text-[11px] text-muted-foreground"
                        title={getGlossaryEntry(col.label)?.description ?? col.tip}
                      >
                        {col.label}
                      </span>
                      <span className="text-xs font-medium tabular-nums text-foreground">{col.render(row, live)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* The table scrolls in both directions inside its own box, capped at the
          screen's height. A sticky header only sticks inside its nearest scroll
          box, and the horizontal scroll made that box the table's own, which
          never scrolled vertically: the header scrolled away with the page and
          the horizontal scrollbar sat under row 100. Capped, the header, the
          scrollbar and the pagination below are all on screen at once.
          10rem: the 64px nav, the gaps, and the pagination row. */}
      <div ref={trackOverflow} className="relative hidden md:block scroll-mt-20 rounded-md border overflow-clip bg-background">
        {hiddenRight > 0 && (
          <div className="pointer-events-none absolute inset-y-0 right-0 z-40 flex w-20 items-center justify-end bg-gradient-to-l from-background via-background/70 to-transparent pr-2">
            <div>
              <button
                type="button"
                onClick={scrollTableRight}
                aria-label={t('screenerMoreColumnsAriaLabel', { count: hiddenRight })}
                className="pointer-events-auto inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-full border bg-background px-3 text-xs font-medium text-foreground shadow-sm transition-colors hover:bg-muted"
              >
                {t('screenerMoreColumns', { count: hiddenRight })}
                <ChevronRightIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
        <Table containerClassName="max-h-[calc(100dvh-10rem)] overscroll-x-contain">
          <TableHeader className="sticky top-0 z-20 bg-background shadow-sm">
            <TableRow>
              <TableHead className="sticky left-0 z-30 bg-background" style={{ width: 36, minWidth: 36 }}>
                <Checkbox
                  checked={allOnPageSelected}
                  onCheckedChange={toggleSelectAllOnPage}
                  aria-label={t('screenerSelectAllOnPage')}
                />
              </TableHead>
              <TableHead
                className="sticky left-9 z-30 bg-background"
                style={{ width: 240, minWidth: 220 }}
              >
                <button
                  onClick={() => toggleSort('ticker')}
                  className="flex items-center gap-1 text-xs font-medium hover:text-foreground"
                >
                  {t('screenerCompanyColumnLabel')} {sortIcon('ticker')}
                </button>
              </TableHead>

              {columns.map((col) => (
                <TableHead
                  key={col.key}
                  data-col
                  className="text-right"
                  style={{ width: col.width, minWidth: col.width }}
                  aria-sort={sortKey === col.key ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                >
                  {/* The tooltip wraps the whole sort button: it opens on hover and
                      keyboard focus, where the old native title needed a still
                      mouse. Copy comes from the shared glossary so screener,
                      watchlist and stock page never drift; col.tip covers the few
                      columns (Price, % Chg) with no glossary entry. The second line
                      says what a click does: the table opens sorted by Mkt Cap,
                      so a first click there shows the smallest companies. */}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        onClick={() => toggleSort(col.key)}
                        className="flex items-center justify-end gap-1 text-xs font-medium w-full hover:text-foreground"
                      >
                        {col.label} {sortIcon(col.key)}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="top" className="max-w-xs text-xs leading-relaxed">
                      <p>{getGlossaryEntry(col.label)?.description ?? col.tip}</p>
                      <p className="mt-1 opacity-70">
                        {sortKey !== col.key
                          ? t('screenerSortHint')
                          : sortDir === 'desc'
                            ? t('screenerSortedDescHint')
                            : t('screenerSortedAscHint')}
                        {col.key !== 'market_cap' && ` ${t('screenerSortTiebreakHint')}`}
                      </p>
                    </TooltipContent>
                  </Tooltip>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>

          <TableBody>
            {paginated.map((row) => {
              const live = livePrices?.get(row.ticker);
              return (
                <TableRow key={row.ticker} className={cn('hover:bg-muted/40', selected.has(row.ticker) && 'bg-muted/30')}>
                  <TableCell className="sticky left-0 z-10 bg-background">
                    <Checkbox
                      checked={selected.has(row.ticker)}
                      onCheckedChange={() => toggleSelected(row.ticker)}
                      aria-label={t('screenerSelectRow', { ticker: row.ticker })}
                    />
                  </TableCell>
                  <TableCell className="sticky left-9 z-10 bg-background">
                    <div className="flex items-center gap-2.5 group/row">
                      {/* Screening is how people meet companies they don't know: hover previews one. */}
                      <TickerPreview
                        ticker={row.ticker}
                        card
                        className="flex items-center gap-2.5 group min-w-0"
                      >
                        <CompanyLogo
                          name={row.name}
                          ticker={row.ticker}
                          logoUrl={row.logo_url}
                          size={28}
                          className="rounded shrink-0"
                        />
                        <div className="min-w-0">
                          <span className="font-semibold text-sm text-foreground group-hover:underline">
                            {row.ticker}
                          </span>
                          {(() => {
                            const stale = stalenessLabel(row.updated_at, t);
                            return stale ? (
                              <span
                                className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-amber-400/70 align-middle"
                                title={stale}
                              />
                            ) : null;
                          })()}
                          {/* clamp-ok: company name beside its ticker in a sticky column, full name in the hover preview */}
                          <span className="ml-1.5 hidden max-w-[11rem] truncate align-bottom text-xs text-muted-foreground sm:inline-block">
                            {displayCompanyName(row.name, row.ticker)}
                          </span>
                          {row.sector && (
                            <div>
                              <Badge variant="outline" className="text-[11px] px-1 py-0 mt-0.5">
                                {row.sector}
                              </Badge>
                            </div>
                          )}
                        </div>
                      </TickerPreview>
                      <div className="opacity-0 group-hover/row:opacity-100 transition-opacity shrink-0">
                        <AlertDialog
                          symbol={row.ticker}
                          companyName={row.name}
                          trigger={
                            <button
                              type="button"
                              className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                              title={t('screenerSetAlertFor', { ticker: row.ticker })}
                            >
                              <PriceAlertIcon className="h-3.5 w-3.5" />
                            </button>
                          }
                        />
                      </div>
                    </div>
                  </TableCell>

                  {columns.map((col) => (
                    <TableCell
                      key={col.key}
                      className="text-xs text-right tabular-nums"
                      style={{ width: col.width, minWidth: col.width }}
                    >
                      {col.render(row, live)}
                    </TableCell>
                  ))}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {/* Pagination. md:pr-28 keeps the page arrows clear of the floating Ask Bull
          button, which now sits beside this row instead of far below it. */}
      <div className="flex flex-wrap items-center justify-between gap-y-2 px-1 md:pr-28">
        <div className="flex items-center gap-3">
          <p className="text-xs text-muted-foreground">
            {t('screenerShowingResults', { start: startItem, end: endItem, total: sorted.length })}
          </p>
          <ExportMenu
            onExportCsv={() => exportCsv(sorted)}
            onExportPdf={() => exportPdf(sorted)}
            isPro={isPro}
            disabled={sorted.length === 0}
            label={t('screenerExportLabel')}
            csvLabel="CSV"
            pdfLabel="PDF"
            errorLabel={t('screenerExportFailed')}
            title={isPro ? t('screenerExportCsvTitle') : t('screenerExportCsvProOnly')}
          />
        </div>
        <div className="flex items-center gap-3">
          {/* Page size */}
          <div className="flex items-center gap-1">
            {PAGE_SIZE_OPTIONS.map((sz) => (
              <button
                key={sz}
                onClick={() => { onPageSizeChange(sz); scrollBoxRef.current?.scrollTo({ top: 0 }); }}
                className={cn(
                  'sp-hit px-2 py-0.5 text-xs rounded transition-colors',
                  pageSize === sz
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {sz}
              </button>
            ))}
          </div>
          {/* Prev/Next */}
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              className="sp-hit h-7 w-7"
              aria-label={t('pagePrevious')}
              disabled={page <= 1}
              onClick={() => changePage(page - 1)}
            >
              <ChevronLeftIcon className="h-3.5 w-3.5" />
            </Button>
            <span className="text-xs tabular-nums min-w-[60px] text-center">
              {page} / {totalPages}
            </span>
            <Button
              variant="outline"
              size="icon"
              className="sp-hit h-7 w-7"
              aria-label={t('pageNext')}
              disabled={page >= totalPages}
              onClick={() => changePage(page + 1)}
            >
              <ChevronRightIcon className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
