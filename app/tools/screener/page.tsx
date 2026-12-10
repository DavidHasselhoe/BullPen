'use client';

import { useState, useCallback, useMemo, useEffect, useRef, useSyncExternalStore, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams, useRouter } from 'next/navigation';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { useDebounce } from '@/hooks/use-debounce';
import { cn } from '@/lib/utils';
import { trackEvent } from '@/lib/analytics/track';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { PanelIcon } from '@/components/icons/panel';
import { FilterIcon } from '@/components/icons/filter';
import { ScreenerIcon } from '@/components/icons/screener';
import { CloseIcon } from '@/components/icons/close';
import { Button } from '@/components/ui/button';
import {
  ScreenerFilters,
  EMPTY_FILTERS,
  describeActiveFilters,
  type ScreenerFilterValues,
  type PresetView,
} from '@/components/screener/ScreenerFilters';
import { ScreenerResults } from '@/components/screener/ScreenerResults';
import { ScreenerViewBar, type ActiveView } from '@/components/screener/ScreenerViewBar';
import { ScreenerSearchBar } from '@/components/screener/ScreenerSearchBar';
import { ScreenerViewStockPicker } from '@/components/screener/ScreenerViewStockPicker';
import { ColumnChooser } from '@/components/screener/ColumnChooser';
import { getColumnTabs } from '@/components/screener/screener-columns';
import { useScreenerColumns } from '@/hooks/use-screener-columns';
import { useHeatmapStream } from '@/hooks/use-heatmap-stream';
import { useIsOvernight } from '@/hooks/use-trading-session';
import { OvernightBadge, OvernightNotice } from '@/components/market/OvernightNotice';
import { useWatchlist, useWatchlistItems } from '@/hooks/use-watchlist';
import { useHoldings } from '@/hooks/use-holdings';
import { isOpenPosition } from '@/lib/holdings/open-position';
import { useScreenerViews, useUpdateScreenerView, type ScreenerView } from '@/hooks/use-screener-views';
import { useScreenerFilterPresets } from '@/hooks/use-screener-filter-presets';
import type { SavedScreenScope } from '@/lib/screener/saved-screen-limits';
import { useAIPanel, type ScreenerAIContext } from '@/components/ai/AIPanelProvider';
import type { ScreenerRow } from '@/app/api/screener/route';
import { ToolPage, ToolBackLink } from '@/components/tools/ToolHeader';
import { isIndexScope } from '@/lib/screener/screener-query';

export const dynamic = 'force-dynamic';

const FILTER_KEYS = Object.keys(EMPTY_FILTERS) as (keyof ScreenerFilterValues)[];
const BILLION_KEYS = new Set(['marketCapMin', 'marketCapMax']);

function filtersFromParams(sp: URLSearchParams): ScreenerFilterValues {
  const f = { ...EMPTY_FILTERS };
  for (const key of FILTER_KEYS) {
    const val = sp.get(key);
    if (val) f[key] = val;
  }
  return f;
}

function buildQueryString(filters: ScreenerFilterValues, symbols: string | null, scope?: string): string {
  const params = new URLSearchParams();
  if (symbols) params.set('symbols', symbols);
  if (scope) params.set('scope', scope);
  for (const key of FILTER_KEYS) {
    const val = filters[key];
    if (!val) continue;
    if (BILLION_KEYS.has(key)) {
      const n = parseFloat(val);
      if (isFinite(n)) params.set(key, String(n * 1e9));
    } else {
      params.set(key, val);
    }
  }
  return params.toString();
}

function viewToParam(view: ActiveView): string {
  if (view.type === 'watchlist') return view.listId ? `watchlist:${view.listId}` : 'watchlist';
  if (view.type === 'custom') return view.view.id;
  return view.type;
}

function paramToView(param: string | null, customViews: ScreenerView[]): ActiveView {
  if (!param) return { type: 'sp500' };
  if (isIndexScope(param)) return { type: param };
  if (param === 'all') return { type: 'all' };
  if (param === 'holdings') return { type: 'holdings' };
  if (param === 'watchlist') return { type: 'watchlist', listId: null };
  if (param.startsWith('watchlist:')) return { type: 'watchlist', listId: param.slice(10) };
  const found = customViews.find((v) => v.id === param);
  if (found) return { type: 'custom', view: found };
  return { type: 'sp500' };
}

const FILTERS_HIDDEN_KEY = 'screener-filters-hidden';
function subscribeStorage(onChange: () => void) {
  window.addEventListener('storage', onChange);
  return () => window.removeEventListener('storage', onChange);
}
function readFiltersHidden(): boolean {
  try { return localStorage.getItem(FILTERS_HIDDEN_KEY) === '1'; } catch { return false; }
}

function ScreenerContent() {
  const { t } = useTranslation('tools');
  const router = useRouter();
  const searchParams = useSearchParams();

  const [filters, setFilters] = useState<ScreenerFilterValues>(() => filtersFromParams(searchParams));
  // Debounced copy — drives the query key and URL so typing doesn't re-fetch on every keystroke
  const debouncedFilters = useDebounce(filters, 350);
  // One event per settled filter change (not per keystroke), names only. The
  // first run is the filters the page opened with, which nobody just chose.
  const filtersSeen = useRef(false);
  useEffect(() => {
    if (!filtersSeen.current) { filtersSeen.current = true; return; }
    const active = Object.entries(debouncedFilters).filter(([, v]) => v !== '').map(([k]) => k);
    trackEvent('screener_filtered', { filters: active, count: active.length });
  }, [debouncedFilters]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const { data: customViews = [] } = useScreenerViews();
  const [activeView, setActiveView] = useState<ActiveView>({ type: 'sp500' });
  // Ad-hoc "cherry pick" search — when non-empty, overrides the view and shows just these tickers.
  const [pickedTickers, setPickedTickers] = useState<string[]>([]);
  const updateView = useUpdateScreenerView();
  const screenerColumns = useScreenerColumns();
  // A preset re-seeds the table sort. ScreenerResults only reads its initial
  // sort on mount, so `n` remounts it.
  const [presetSort, setPresetSort] = useState<{ key: string; dir: 'asc' | 'desc'; n: number } | null>(null);
  const { setPresetColumns } = screenerColumns;
  const applyPresetView = useCallback((view: PresetView) => {
    setPresetColumns(view.columns);
    const { sortKey, sortDir = 'desc' } = view;
    if (sortKey) setPresetSort((prev) => ({ key: sortKey, dir: sortDir, n: (prev?.n ?? 0) + 1 }));
    setPage(1);
  }, [setPresetColumns]);

  // Restore active view from URL once custom views are loaded
  useEffect(() => {
    const viewParam = searchParams.get('view');
    if (viewParam) setActiveView(paramToView(viewParam, customViews));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customViews.length]);

  // ?screen=<id> (a saved-screen alert's link): open that screen's filters on
  // the universe its alert checks, once the saved screens have loaded.
  const { data: savedScreens } = useScreenerFilterPresets();
  const openedScreen = useRef<string | null>(null);
  useEffect(() => {
    const id = searchParams.get('screen');
    if (!id || openedScreen.current === id || !savedScreens) return;
    openedScreen.current = id;
    const screen = savedScreens.find((s) => s.id === id);
    if (!screen) return;
    const next = { ...EMPTY_FILTERS, ...screen.filters };
    setFilters(next);
    setActiveView({ type: screen.scope });
    setPage(1);
    const params = new URLSearchParams();
    if (screen.scope !== 'sp500') params.set('view', screen.scope);
    for (const key of FILTER_KEYS) if (next[key]) params.set(key, next[key]);
    router.replace(params.toString() ? `?${params.toString()}` : window.location.pathname, { scroll: false });
  }, [searchParams, savedScreens, router]);

  // Sync active view object when views list updates (e.g. after rename)
  useEffect(() => {
    if (activeView.type === 'custom') {
      const updated = customViews.find((v) => v.id === activeView.view.id);
      if (updated && updated.name !== activeView.view.name) {
        setActiveView({ type: 'custom', view: updated });
      }
    }
  }, [customViews, activeView]);

  // Company universe for stock picker search — cached from full screener load
  const universeRef = useRef<ScreenerRow[]>([]);

  // Holdings data (for "My Holdings" view)
  const { data: userHoldings = [], isLoading: holdingsLoading } = useHoldings();
  // Fully sold positions keep their row at quantity 0; null quantity is a tracked holding.
  const heldHoldings = useMemo(
    () => userHoldings.filter(isOpenPosition),
    [userHoldings],
  );

  // Watchlist data
  const { data: allWatchlistItems = [], isLoading: watchlistLoading } = useWatchlist();
  const watchlistListId = activeView.type === 'watchlist' ? activeView.listId : null;
  const { data: listItems = [], isLoading: listItemsLoading } = useWatchlistItems(watchlistListId);

  // The view's ticker list hasn't arrived yet. Without this it reads as an
  // empty list and the results flash "No matches" before the real rows load.
  const viewSourceLoading = pickedTickers.length === 0 && (
    activeView.type === 'holdings'
      ? holdingsLoading
      : activeView.type === 'watchlist'
        ? (watchlistListId ? listItemsLoading : watchlistLoading)
        : false
  );

  // Symbol allowlist based on active view.
  // Picked tickers (the search bar) take precedence over the view — the user is
  // cherry-picking an explicit set, so show exactly those.
  const symbolsFilter = useMemo((): string | null => {
    if (pickedTickers.length > 0) return pickedTickers.join(',');
    if (isIndexScope(activeView.type)) return null;
    if (activeView.type === 'holdings') {
      const symbols = [...new Set(heldHoldings.map((h) => h.symbol))];
      return symbols.length > 0 ? symbols.join(',') : '__none__';
    }
    if (activeView.type === 'watchlist') {
      const items = watchlistListId ? listItems : allWatchlistItems;
      return items.length > 0 ? [...new Set(items.map((i) => i.symbol))].join(',') : '__none__';
    }
    if (activeView.type === 'custom') {
      return activeView.view.tickers.length > 0
        ? activeView.view.tickers.join(',')
        : '__none__';
    }
    return null;
  }, [pickedTickers, activeView, heldHoldings, allWatchlistItems, listItems, watchlistListId]);

  const qs = useMemo(
    () => buildQueryString(
      debouncedFilters,
      symbolsFilter === '__none__' ? null : symbolsFilter,
      // Scope only applies to the unfiltered list views, never when cherry-picking.
      pickedTickers.length > 0
        ? undefined
        : activeView.type === 'all' || isIndexScope(activeView.type)
          ? activeView.type
          : undefined,
    ),
    [debouncedFilters, symbolsFilter, activeView.type, pickedTickers.length]
  );

  const viewParam = viewToParam(activeView);
  const { data, isLoading, isFetching } = useQuery<{
    success: boolean;
    results: ScreenerRow[];
    sectors: string[];
    industries: string[];
    total: number;
    universeSize: number;
    financialsLoaded: number;
    stale: boolean;
    view: string;
    /** Only when nothing matched: what dropping one filter would bring back. */
    relax?: { keys: (keyof ScreenerFilterValues)[]; count: number }[];
  }>({
    queryKey: ['screener', viewParam, qs],
    queryFn: async () => {
      if (symbolsFilter === '__none__') {
        return { success: true, results: [], sectors: [], industries: [], total: 0, universeSize: 0, financialsLoaded: 0, stale: false, view: viewParam };
      }
      // live=1: this page streams S&P 500 prices itself, so the API skips quoting them.
      const url = `/api/screener?${qs ? `${qs}&` : ''}live=1`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('Failed to fetch screener data');
      return { ...(await res.json()), view: viewParam };
    },
    enabled: !viewSourceLoading,
    staleTime: 5 * 60 * 1000,
    placeholderData: keepPreviousData,
  });
  // keepPreviousData keeps the filter sidebar steady, but the previous view's
  // rows (or its "No matches") must not stand in for the new view's results.
  const switchingView = viewSourceLoading || (data != null && data.view !== viewParam);
  const resultsLoading = isLoading || switchingView;

  // Tell Bull what is on screen, so "which of these has the highest health
  // score?" is answered from these results instead of sending the user back to
  // the filters. Bull re-runs the same view + filters through screenStocks.
  const { setAIContext } = useAIPanel();
  const resultCount = data?.total;
  // The current page's rows in display order, reported by ScreenerResults.
  const [shown, setShown] = useState<ScreenerAIContext['shown']>();
  useEffect(() => {
    const tickers = symbolsFilter && symbolsFilter !== '__none__' ? symbolsFilter.split(',') : undefined;
    setAIContext({
      tickers: [],
      label: t('screenerAiContextLabel', 'the stocks on your screen'),
      screener: {
        scope: tickers ? undefined : activeView.type === 'all' || isIndexScope(activeView.type) ? activeView.type : 'sp500',
        tickers,
        filters: Object.fromEntries(Object.entries(debouncedFilters).filter(([, v]) => v)),
        resultCount,
        // ScreenerResults is not mounted with zero results, so its last report would be stale.
        shown: resultCount ? shown : undefined,
      },
    });
    return () => setAIContext(null);
  }, [symbolsFilter, activeView.type, debouncedFilters, resultCount, shown, setAIContext, t]);

  // Full database ticker count, decoupled from the active view/filters — powers
  // the "View all (N)" pill, which must show the same number no matter which
  // view is currently selected.
  const { data: allTotalData } = useQuery<{ success: boolean; total: number }>({
    queryKey: ['screener-all-total'],
    queryFn: async () => {
      const res = await fetch('/api/screener?scope=all&countOnly=1');
      if (!res.ok) throw new Error('Failed to fetch screener total');
      return res.json();
    },
    staleTime: 10 * 60 * 1000,
  });

  // Cache company universe whenever we have a full market set loaded
  useEffect(() => {
    if ((activeView.type === 'sp500' || activeView.type === 'all') && data?.view === viewParam && data.results.length > 10) {
      universeRef.current = data.results;
    }
  }, [activeView.type, viewParam, data]);

  // Ensure the company universe is loaded so the search bar can resolve names →
  // tickers. The sp500/all views populate it from their own results; for every
  // other view (holdings, watchlist, custom) fetch it silently once.
  const needsUniverse =
    universeRef.current.length === 0 &&
    activeView.type !== 'sp500' &&
    activeView.type !== 'all';
  const { data: fetchedUniverse } = useQuery({
    queryKey: ['screener-universe'],
    queryFn: async () => {
      const res = await fetch('/api/screener?scope=all&live=1');
      if (!res.ok) throw new Error();
      const d = await res.json();
      universeRef.current = d.results ?? [];
      return (d.results ?? []) as ScreenerRow[];
    },
    enabled: needsUniverse,
    staleTime: 10 * 60 * 1000,
  });
  // The search bar reads this so it re-renders when the universe arrives.
  const universe = universeRef.current.length > 0 ? universeRef.current : (fetchedUniverse ?? []);

  // Keep a stable ref to activeView so the URL-sync effect doesn't need it as a dep
  const activeViewRef = useRef(activeView);
  activeViewRef.current = activeView;

  // Stable ref to debouncedFilters — used to detect externally-driven URL changes
  const debouncedFiltersRef = useRef(debouncedFilters);
  debouncedFiltersRef.current = debouncedFilters;

  // When the AI (or any external source) navigates to the screener with new URL params,
  // searchParams updates reactively but filters/view state doesn't. Detect the mismatch
  // and sync state so the grid reloads without a manual page refresh.
  useEffect(() => {
    const newFilters = filtersFromParams(searchParams);
    const filtersChanged = FILTER_KEYS.some(k => newFilters[k] !== debouncedFiltersRef.current[k]);
    if (filtersChanged) {
      setFilters(newFilters);
      setPage(1);
    }

    const viewParam = searchParams.get('view');
    const currentViewParam = viewToParam(activeViewRef.current);
    if ((viewParam ?? 'sp500') !== currentViewParam) {
      setActiveView(paramToView(viewParam ?? '', customViews));
      setPage(1);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Sync URL after debounce settles — skip the very first render (URL is already correct)
  const isFirstFilterSync = useRef(true);
  useEffect(() => {
    if (isFirstFilterSync.current) { isFirstFilterSync.current = false; return; }
    const params = new URLSearchParams();
    const viewParam = viewToParam(activeViewRef.current);
    if (viewParam !== 'sp500') params.set('view', viewParam);
    for (const key of FILTER_KEYS) {
      if (debouncedFilters[key]) params.set(key, debouncedFilters[key]);
    }
    router.replace(params.toString() ? `?${params.toString()}` : window.location.pathname, { scroll: false });
   
  }, [debouncedFilters, router]);

  const handleFilterChange = useCallback((next: ScreenerFilterValues) => {
    setFilters(next);
    setPage(1);
  }, []);

  const handleReset = useCallback(() => {
    handleFilterChange({ ...EMPTY_FILTERS });
    setPresetColumns([]);
  }, [handleFilterChange, setPresetColumns]);

  const handleViewChange = useCallback((view: ActiveView) => {
    setActiveView(view);
    setPage(1);
    const params = new URLSearchParams();
    const viewParam = viewToParam(view);
    if (viewParam !== 'sp500') params.set('view', viewParam);
    for (const key of FILTER_KEYS) {
      if (filters[key]) params.set(key, filters[key]);
    }
    router.replace(params.toString() ? `?${params.toString()}` : window.location.pathname, { scroll: false });
  }, [router, filters]);

  // Add a ticker to the active custom view
  const handleAddTicker = useCallback(async (ticker: string) => {
    if (activeView.type !== 'custom') return;
    const current = activeView.view.tickers;
    if (current.includes(ticker)) return;
    const updated = [...current, ticker];
    try {
      const result = await updateView.mutateAsync({ id: activeView.view.id, tickers: updated });
      setActiveView({ type: 'custom', view: result });
    } catch {}
  }, [activeView, updateView]);

  const results = data?.results ?? [];
  const sectors = data?.sectors ?? [];
  const industries = data?.industries ?? [];
  const activeFilterCount = Object.values(filters).filter(Boolean).length;
  const activeFilters = useMemo(() => describeActiveFilters(t, filters), [t, filters]);
  const clearFilterKeys = (keys: (keyof ScreenerFilterValues)[]) =>
    handleFilterChange({ ...filters, ...Object.fromEntries(keys.map((k) => [k, ''])) });
  const columnTabs = getColumnTabs(t);
  const activeTab = columnTabs.find((tab) => (tab.keys?.join() ?? null) === (screenerColumns.tabKeys?.join() ?? null))?.id;
  // The "No matches" way out: one button per filter whose removal brings stocks back.
  const relaxAction = data?.relax?.length ? (
    <div className="flex flex-col items-center gap-2">
      {data.relax.map((r) => {
        const chip = activeFilters.find((f) => f.keys[0] === r.keys[0]);
        return chip ? (
          <Button key={chip.label} variant="outline" size="sm" onClick={() => clearFilterKeys(r.keys)}>
            {t('screenerRelaxAction', { label: chip.label, count: r.count })}
          </Button>
        ) : null;
      })}
    </div>
  ) : undefined;

  // Filter sidebar hide/show, remembered in this browser. Read through
  // useSyncExternalStore so the server HTML (sidebar open) hydrates cleanly.
  const storedFiltersHidden = useSyncExternalStore(subscribeStorage, readFiltersHidden, () => false);
  const [filtersHiddenEdit, setFiltersHiddenEdit] = useState<boolean | null>(null);
  const filtersHidden = filtersHiddenEdit ?? storedFiltersHidden;
  const toggleFilters = () => {
    const next = !filtersHidden;
    setFiltersHiddenEdit(next);
    try { localStorage.setItem(FILTERS_HIDDEN_KEY, next ? '1' : '0'); } catch { /* private mode */ }
  };

  // The page grows past max-w-7xl only as far as the chosen columns need, so
  // the default 7 columns look as they always did and 30 stop hiding behind a
  // scrollbar on a wide monitor. 310 = checkbox 36 + company 256 + cell slack;
  // 240 = the sidebar and its gap; 64 = the page's lg padding.
  const tableWidth = screenerColumns.visibleColumns.reduce((sum, c) => sum + c.width, 310);
  const fitWidth = tableWidth + (filtersHidden ? 0 : 240) + 64;
  const liveMaxWidth = fitWidth > 1280 ? fitWidth : 0;
  // Held while the column chooser is open: growing per click slid the Columns
  // button (and the list under the cursor) sideways, and left the popover 80px
  // off its button. The page widens once, when the chooser closes.
  const [chooserHeldWidth, setChooserHeldWidth] = useState<number | null>(null);
  const pageMaxWidth = (chooserHeldWidth ?? liveMaxWidth) || undefined;
  const { prices: livePrices, session: marketSession, connected } = useHeatmapStream();
  // The stream says 'closed' overnight (it has no overnight prices); the clock names the session.
  const overnight = useIsOvernight();

  const isCustomView = activeView.type === 'custom';
  // A screen saved on a ticker-list view (holdings, watchlist, custom) is alerted on the S&P 500.
  const saveScope: SavedScreenScope = activeView.type === 'all' || isIndexScope(activeView.type) ? activeView.type : 'sp500';
  const customViewEmpty = isCustomView && symbolsFilter === '__none__';

  return (
    <ToolPage width="wide" maxWidth={pageMaxWidth}>
      <ToolBackLink />
      {/* Header */}
      <div className="mb-4">
        <div className="flex items-center gap-3 mb-1 flex-wrap">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10">
            <ScreenerIcon className="h-5 w-5 text-primary" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{t('screenerTitle', 'Stock Screener')}</h1>
          {!resultsLoading && !customViewEmpty && (
            <Badge variant="secondary" className="text-xs">
              {t('screenerResultCount', { count: data?.total ?? 0 })}
            </Badge>
          )}
          <span className="flex items-center gap-1 text-xs font-medium">
            {!connected ? (
              <>
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                <span className="text-amber-500">{t('screenerSessionConnecting', 'Connecting…')}</span>
              </>
            ) : marketSession === 'regular' ? (
              <>
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-emerald-500">{t('screenerSessionLive', 'Live')}</span>
              </>
            ) : marketSession === 'pre' ? (
              <>
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                <span className="text-amber-400">{t('screenerSessionPreMarket', 'Pre-market')}</span>
              </>
            ) : marketSession === 'post' ? (
              <>
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                <span className="text-amber-400">{t('screenerSessionAfterHours', 'After-hours')}</span>
              </>
            ) : overnight ? (
              <OvernightBadge />
            ) : (
              <>
                <span className="h-2 w-2 rounded-full bg-muted-foreground/40" />
                <span className="text-muted-foreground">{t('screenerSessionClosed', 'Closed')}</span>
              </>
            )}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="hidden lg:inline-flex gap-1.5 h-8 text-xs"
              onClick={toggleFilters}
              aria-expanded={!filtersHidden}
              aria-controls="screener-filters"
            >
              {filtersHidden ? <PanelIcon className="h-3.5 w-3.5" /> : <PanelIcon className="h-3.5 w-3.5" />}
              {t('screenerFiltersLabel', 'Filters')}
              {activeFilterCount > 0 && <span className="text-muted-foreground">{activeFilterCount}</span>}
            </Button>
            <ColumnChooser
              columns={screenerColumns}
              onOpenChange={(open) => setChooserHeldWidth(open ? liveMaxWidth : null)}
            />
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          {pickedTickers.length > 0
            ? t('screenerDescriptionCherryPicked', { count: pickedTickers.length })
            : activeView.type === 'all'
              ? t('screenerDescriptionAll', "Every stock in BullPen's database: {{total}} tickers with live prices and fundamental data.", {
                  total: switchingView ? '…' : data?.total ?? '…',
                })
              : activeView.type === 'sp500'
                ? t('screenerDescriptionSp500', 'Screen the full S&P 500 with live prices and fundamental data.')
                : activeView.type === 'nasdaq100'
                  ? t('screenerDescriptionNasdaq100')
                  : activeView.type === 'dow30'
                    ? t('screenerDescriptionDow30')
                    : activeView.type === 'holdings'
                  ? t('screenerDescriptionHoldings', { count: heldHoldings.length })
                  : activeView.type === 'watchlist'
                    ? t('screenerDescriptionWatchlist', 'Screening your watchlist.')
                    : t('screenerDescriptionCustomView', 'Screening {{name}}', { name: activeView.view.name })}
        </p>
        {overnight && <OvernightNotice className="mt-1" />}
      </div>

      {/* Cherry-pick search */}
      <div className="mb-3">
        <ScreenerSearchBar
          universe={universe}
          value={pickedTickers}
          onChange={(next) => { setPickedTickers(next); setPage(1); }}
        />
      </div>

      {/* View bar — dimmed while cherry-picking since picks override the view */}
      <div className={cn('mb-5 transition-opacity', pickedTickers.length > 0 && 'opacity-40 pointer-events-none')}>
        {/* On the All view, count from the same response as the results badge: the cached
            count was fetched earlier and drifted as the nightly refresh freshened rows. */}
        <ScreenerViewBar
          activeView={activeView}
          onViewChange={handleViewChange}
          totalCount={activeView.type === 'all' && !switchingView && data?.universeSize ? data.universeSize : allTotalData?.total}
        />
      </div>

      {/* Stacked below lg: side by side, the results column landed off-screen
          to the right of the filters card and phones showed no results at all. */}
      <div className="flex flex-col gap-4 lg:flex-row">
        {/* Sidebar filters. Hidden, not unmounted, when collapsed: a half-typed
            Min keeps its value. */}
        <Card id="screener-filters" className={cn('w-56 flex-shrink-0 hidden self-start sticky top-20', !filtersHidden && 'lg:block')}>
          <CardContent className="p-4">
            {isLoading && !customViewEmpty ? (
              <div className="space-y-4">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="space-y-1.5">
                    <Skeleton className="h-3 w-20" />
                    <div className="flex gap-2">
                      <Skeleton className="h-8 flex-1" />
                      <Skeleton className="h-8 flex-1" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <ScreenerFilters
                filters={filters}
                sectors={sectors}
                industries={industries}
                onChange={handleFilterChange}
                onReset={handleReset}
                onPresetApply={applyPresetView}
                saveScope={saveScope}
              />
            )}
          </CardContent>
        </Card>

        {/* Mobile filters */}
        <div className="lg:hidden">
          <Card>
            <CardContent className="p-4">
              {isLoading ? (
                <Skeleton className="h-8 w-full" />
              ) : (
                <details className="group">
                  <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                    <FilterIcon className="h-4 w-4" />
                    {t('screenerFiltersLabel', 'Filters')}
                    {activeFilterCount > 0 && (
                      <Badge variant="secondary" className="text-xs">{activeFilterCount}</Badge>
                    )}
                  </summary>
                  <div className="mt-4">
                    <ScreenerFilters
                      filters={filters}
                      sectors={sectors}
                      industries={industries}
                      onChange={handleFilterChange}
                      onReset={handleReset}
                      onPresetApply={applyPresetView}
                      saveScope={saveScope}
                    />
                  </div>
                </details>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Results. No gutter for the Ask Bull button: it steps aside while you
            scroll, and a fixed 160px right gutter clipped the table beside it. */}
        <div className="flex-1 min-w-0">
          {/* Empty custom view — stock picker inline in the normal results area */}
          {customViewEmpty && isCustomView ? (
            <div className="rounded-md border border-border/40 overflow-hidden">
              {/* Table header row */}
              <div className="px-3 py-2.5 border-b border-border/30 bg-muted/10">
                <span className="text-xs font-medium text-muted-foreground">{t('screenerCompanyColumnLabel', 'Company')}</span>
              </div>
              {/* Empty body with inline picker */}
              <div className="px-3 py-6">
                <ScreenerViewStockPicker
                  view={activeView.view}
                  universe={universeRef.current}
                  onAdd={handleAddTicker}
                  hasStocks={false}
                />
              </div>
            </div>
          ) : resultsLoading ? (
            <Card>
              <CardContent className="p-4">
                <div className="space-y-3">
                  {Array.from({ length: 10 }).map((_, i) => (
                    <Skeleton key={i} className="h-10 w-full" />
                  ))}
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className={isFetching ? 'opacity-60 transition-opacity duration-150' : 'transition-opacity duration-150'}>
              {/* What's on: every filter as a chip that removes itself. */}
              {activeFilters.length > 0 && (
                <div className="mb-3 flex flex-wrap items-center gap-1.5">
                  <span className="mr-0.5 text-xs text-muted-foreground">{t('screenerFilteredBy')}</span>
                  {activeFilters.map((f) => (
                    <button
                      key={f.label}
                      type="button"
                      onClick={() => clearFilterKeys(f.keys)}
                      aria-label={t('screenerChipRemove', { label: f.label })}
                      className="inline-flex min-h-8 md:min-h-7 items-center gap-1 rounded-md border border-border bg-muted/40 px-2 text-xs font-medium text-foreground transition-colors hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {f.label}
                      <CloseIcon className="h-3 w-3 text-muted-foreground" aria-hidden />
                    </button>
                  ))}
                  <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={handleReset}>
                    {t('screenerClearAll')}
                  </Button>
                </div>
              )}
              {/* Column sets, one click each. Phones show cards, so the table's columns don't apply.
                  The visible "Columns" label tells them apart from the sidebar Presets, which share names (Growth, Dividends) but filter rows. */}
              {results.length > 0 && (
                <div role="group" aria-labelledby="screener-column-tabs-label" className="mb-3 hidden flex-wrap items-center gap-1 md:flex">
                  <span id="screener-column-tabs-label" className="mr-1 text-xs text-muted-foreground">{t('screenerTabsLabel')}</span>
                  {columnTabs.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={activeTab === tab.id}
                      onClick={() => screenerColumns.setTabColumns(tab.keys)}
                      className={cn(
                        'min-h-8 rounded-md px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        activeTab === tab.id ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground',
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}
              <ScreenerResults
                data={results}
                livePrices={livePrices}
                visibleColumns={screenerColumns.visibleColumns}
                page={page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(sz) => { setPageSize(sz); setPage(1); }}
                onVisibleRowsChange={setShown}
                key={presetSort?.n}
                initialSortKey={presetSort?.key}
                initialSortDir={presetSort?.dir}
                emptyAction={relaxAction}
              />
              {/* Inline add row — only for custom views with stocks */}
              {isCustomView && (
                <ScreenerViewStockPicker
                  view={activeView.view}
                  universe={universeRef.current}
                  onAdd={handleAddTicker}
                  hasStocks={results.length > 0}
                />
              )}
            </div>
          )}
        </div>
      </div>
    </ToolPage>
  );
}

export default function ScreenerPage() {
  return (
    <Suspense
      fallback={
        <div className="container mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <Skeleton className="h-8 w-48 mb-6" />
          <div className="flex gap-4">
            <Skeleton className="w-56 h-[600px] hidden lg:block" />
            <div className="flex-1 space-y-3">
              {Array.from({ length: 10 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          </div>
        </div>
      }
    >
      <ScreenerContent />
    </Suspense>
  );
}
