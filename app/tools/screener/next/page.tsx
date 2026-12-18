'use client';

// The new Screener (direction A from the Screener board, 2026-12-18): the
// filters are one sentence you edit, and the headline answers it. Lives beside
// app/tools/screener until the switch. ponytail: the filter, view and price
// plumbing is copied from app/tools/screener/page.tsx; when this replaces the
// old page, it becomes that page.

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter, useSearchParams } from 'next/navigation';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useAIPanel, type ScreenerAIContext } from '@/components/ai/AIPanelProvider';
import { ThemeButton } from '@/components/holdings-next/HeaderControls';
import { SessionPill } from '@/components/holdings-next/Headline';
import { OvernightNotice } from '@/components/market/OvernightNotice';
import { ColumnChooser } from '@/components/screener/ColumnChooser';
import { ScreenerResults } from '@/components/screener/ScreenerResults';
import { EMPTY_FILTERS, type ScreenerFilterValues } from '@/components/screener/ScreenerFilters';
import { getScreenerColumns } from '@/components/screener/screener-columns';
import { BullFinding, Figures } from '@/components/screener-next/Findings';
import { listIdOf, pickedOf, scopeLabel } from '@/components/screener-next/ScopeSlot';
import { SavedButton } from '@/components/screener-next/SavedButton';
import { SummaryBar } from '@/components/screener-next/SummaryBar';
import { Sentence, type Sort } from '@/components/screener-next/Sentence';
import { ToolBackLink } from '@/components/tools/ToolHeader';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/use-auth';
import { useDebounce } from '@/hooks/use-debounce';
import { useHeatmapStream } from '@/hooks/use-heatmap-stream';
import { useHoldings } from '@/hooks/use-holdings';
import { useScreenerColumns } from '@/hooks/use-screener-columns';
import { useScreenerFilterPresets, type ScreenerFilterPreset } from '@/hooks/use-screener-filter-presets';
import type { SavedScreenScope } from '@/lib/screener/saved-screen-limits';
import { useScreenerViews } from '@/hooks/use-screener-views';
import { useIsOvernight, useTradingSession } from '@/hooks/use-trading-session';
import { useWatchlist } from '@/hooks/use-watchlist';
import { cn } from '@/lib/utils';
import { trackEvent } from '@/lib/analytics/track';
import { displayCompanyName } from '@/lib/market-data/company-name';
import { isOpenPosition } from '@/lib/holdings/open-position';
import { isIndexScope } from '@/lib/screener/screener-query';
import { COND_VIEW, DEFAULT_SORT, conditions, headlineKind } from '@/lib/screener/sentence';
import type { ScreenerRow } from '@/app/api/screener/route';

const FILTER_KEYS = Object.keys(EMPTY_FILTERS) as (keyof ScreenerFilterValues)[];
const BILLION_KEYS = new Set(['marketCapMin', 'marketCapMax']);
const SCOPES = ['sp500', 'nasdaq100', 'dow30', 'all'];
/** One tap from an empty sentence to a useful one (the board's "Try"). */
const TRIES: { id: string; filters: Partial<ScreenerFilterValues>; sort: Sort }[] = [
  { id: 'dividend', filters: { divYieldMin: '2.5', healthScoreMin: '70' }, sort: ['dividend_yield', 'desc'] },
  { id: 'quality', filters: { healthScoreMin: '85', peMax: '25' }, sort: ['health_score', 'desc'] },
  { id: 'growth', filters: { revenueGrowthMin: '15' }, sort: ['revenue_growth_yoy', 'desc'] },
  { id: 'value', filters: { peMax: '15', pbMax: '2' }, sort: ['pe_ratio', 'asc'] },
];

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

/** The address bar is the screen: a link or a reload opens the same sentence. */
function urlFor(scope: string, filters: ScreenerFilterValues, sort: string) {
  const params = new URLSearchParams();
  const picked = pickedOf(scope);
  if (picked.length) params.set('symbols', picked.join(','));
  else if (scope !== 'sp500') params.set('view', listIdOf(scope) ?? scope);
  for (const key of FILTER_KEYS) if (filters[key]) params.set(key, filters[key]);
  if (sort !== DEFAULT_SORT.join('.')) params.set('sort', sort);
  return params.toString() ? `?${params.toString()}` : window.location.pathname;
}

/** ?sort=dividend_yield.desc */
const readSort = (v: string | null): Sort => {
  const [key, dir] = (v ?? '').split('.');
  return key && /^[a-z0-9_]+$/.test(key) && (dir === 'asc' || dir === 'desc') ? [key, dir] : DEFAULT_SORT;
};

/** The columns that show the sentence's conditions, moved up beside % Chg. */
const columnsFor = (f: ScreenerFilterValues) =>
  [...new Set(conditions(f as unknown as Record<string, string>).flatMap((c) => COND_VIEW[c.id].columns))];

/** ?view=nasdaq100, ?view=<a list's id>, or ?symbols=AAPL,MSFT for companies picked by name. */
function readScope(sp: URLSearchParams): string {
  const picked = (sp.get('symbols') ?? '').toUpperCase().split(',').filter((x) => /^[A-Z0-9.\-]{1,10}$/.test(x));
  if (picked.length) return `picked:${[...new Set(picked)].join(',')}`;
  const v = sp.get('view');
  if (v && (SCOPES.includes(v) || v === 'holdings' || v === 'watchlist')) return v;
  if (v && /^[0-9a-f-]{8,40}$/i.test(v)) return `list:${v}`;
  return 'sp500';
}

function ScreenerNext() {
  const { t, i18n } = useTranslation('tools');
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated } = useAuth();

  const [filters, setFilters] = useState<ScreenerFilterValues>(() => filtersFromParams(searchParams));
  const debouncedFilters = useDebounce(filters, 350);
  const [scope, setScope] = useState(() => readScope(searchParams));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  // The order the sentence asked for. The table only reads it on mount, so `n` remounts it.
  const [sort, setSort] = useState<{ by: Sort; n: number }>(() => ({ by: readSort(searchParams.get('sort')), n: 0 }));
  // What the table is really sorted by, after a click on one of its headers.
  const [shown, setShown] = useState<ScreenerAIContext['shown']>();
  const tableSort: Sort = shown ? [shown.sortKey, shown.sortDir] : sort.by;
  const sortParam = tableSort.join('.');
  const screenerColumns = useScreenerColumns();
  const { setPresetColumns } = screenerColumns;
  // A link that opens with conditions shows their columns too, not only a condition added here.
  const [columnsSeeded, setColumnsSeeded] = useState(false);
  if (!columnsSeeded) { setColumnsSeeded(true); setPresetColumns(columnsFor(filters)); }

  // One event per settled filter change, names only. The first run is the filters the page opened with.
  const filtersSeen = useRef(false);
  useEffect(() => {
    if (!filtersSeen.current) { filtersSeen.current = true; return; }
    const active = Object.entries(debouncedFilters).filter(([, v]) => v !== '').map(([k]) => k);
    trackEvent('screener_filtered', { filters: active, count: active.length, look: 'next' });
  }, [debouncedFilters]);

  const reorder = useCallback((by: Sort) => setSort((s) => ({ by, n: s.n + 1 })), []);

  // A condition just added brings its columns into view, and its order when the table is still biggest first.
  const handleFilterChange = (next: ScreenerFilterValues, order?: Sort) => {
    const before = new Set(conditions(filters as unknown as Record<string, string>).map((c) => c.id));
    const after = conditions(next as unknown as Record<string, string>);
    const added = after.find((c) => !before.has(c.id));
    if (added) {
      setPresetColumns(columnsFor(next));
      const natural = COND_VIEW[added.id].sort;
      if (order) reorder(order);
      else if (natural && tableSort[0] === DEFAULT_SORT[0] && tableSort[1] === DEFAULT_SORT[1]) reorder(natural);
    }
    setFilters(next);
    setPage(1);
  };

  // The address changed under the page (Bull's link, back and forward): follow it. Adjusted
  // while rendering, not in an effect. Our own replace below lands on what is already shown.
  const address = searchParams.toString();
  const [seenAddress, setSeenAddress] = useState(address);
  if (address !== seenAddress) {
    setSeenAddress(address);
    const next = filtersFromParams(searchParams);
    if (FILTER_KEYS.some((k) => next[k] !== debouncedFilters[k])) { setFilters(next); setPresetColumns(columnsFor(next)); setPage(1); }
    const v = readScope(searchParams);
    if (v !== scope) { setScope(v); setPage(1); }
    const by = readSort(searchParams.get('sort'));
    if (by.join('.') !== tableSort.join('.')) setSort((x) => ({ by, n: x.n + 1 }));
  }

  // ?screen=<id> (a saved-screen alert's link): open that screen on the universe its alert checks, once the screens load.
  const { data: savedScreens } = useScreenerFilterPresets();
  const openScreen = (screen: ScreenerFilterPreset) => {
    const next = { ...EMPTY_FILTERS, ...screen.filters };
    setFilters(next); setPresetColumns(columnsFor(next)); setScope(screen.scope); setPage(1);
  };
  const screenId = searchParams.get('screen');
  const [openedScreen, setOpenedScreen] = useState<string | null>(null);
  if (screenId && savedScreens && openedScreen !== screenId) {
    setOpenedScreen(screenId);
    const screen = savedScreens.find((x) => x.id === screenId);
    if (screen) openScreen(screen);
  }

  // The address follows the settled filters and the scope. Not on the first run: it is already right.
  const firstSync = useRef(true);
  useEffect(() => {
    if (firstSync.current) { firstSync.current = false; return; }
    router.replace(urlFor(scope, debouncedFilters, sortParam), { scroll: false });
  }, [debouncedFilters, scope, sortParam, router]);

  const pickScope = (x: string) => { setScope(x); setPage(1); };

  const { data: holdings = [], isLoading: holdingsLoading } = useHoldings();
  const { data: watchItems = [], isLoading: watchLoading } = useWatchlist();
  const { data: lists = [], isLoading: listsLoading } = useScreenerViews();
  const listLoading = (scope === 'holdings' && holdingsLoading) || (scope === 'watchlist' && watchLoading) || (!!listIdOf(scope) && listsLoading);
  const symbols = useMemo(() => {
    if (scope === 'holdings') return [...new Set(holdings.filter(isOpenPosition).map((h) => h.symbol))].join(',') || '__none__';
    if (scope === 'watchlist') return [...new Set(watchItems.map((i) => i.symbol))].join(',') || '__none__';
    if (pickedOf(scope).length) return pickedOf(scope).join(',');
    const id = listIdOf(scope);
    if (id) return lists.find((l) => l.id === id)?.tickers.join(',') || '__none__';
    return null;
  }, [scope, holdings, watchItems, lists]);
  const scopes = isAuthenticated ? [...SCOPES, 'holdings', 'watchlist'] : SCOPES;

  const qs = useMemo(
    () => buildQueryString(debouncedFilters, symbols === '__none__' ? null : symbols, symbols ? undefined : scope),
    [debouncedFilters, symbols, scope],
  );
  const { data, isLoading, isFetching } = useQuery<{
    results: ScreenerRow[];
    sectors: string[];
    industries: string[];
    total: number;
    universeSize?: number;
    view: string;
    /** The filters this count is for: the answer is built from them, never from a newer edit still loading. */
    filters: ScreenerFilterValues;
    relax?: { keys: (keyof ScreenerFilterValues)[]; count: number }[];
  }>({
    queryKey: ['screener', scope, qs],
    queryFn: async () => {
      if (symbols === '__none__') return { results: [], sectors: [], industries: [], total: 0, view: scope, filters: debouncedFilters };
      // live=1: this page streams S&P 500 prices itself, so the API skips quoting them.
      const res = await fetch(`/api/screener?${qs ? `${qs}&` : ''}live=1`);
      if (!res.ok) throw new Error('Failed to fetch screener data');
      return { ...(await res.json()), view: scope, filters: debouncedFilters };
    },
    enabled: !listLoading,
    staleTime: 5 * 60 * 1000,
    placeholderData: keepPreviousData,
  });
  // The previous scope's rows must not stand in for the new scope's answer.
  const loading = isLoading || listLoading || (data != null && data.view !== scope);
  const results = data?.results ?? [];
  const total = data?.total ?? 0;

  // Tell Bull what is on screen, so "which of these is healthiest?" is answered from these results.
  const { setAIContext } = useAIPanel();
  useEffect(() => {
    const tickers = symbols && symbols !== '__none__' ? symbols.split(',') : undefined;
    setAIContext({
      tickers: [],
      label: t('screenerAiContextLabel', 'the stocks on your screen'),
      screener: {
        scope: tickers ? undefined : isIndexScope(scope) || scope === 'all' ? scope as 'all' : 'sp500',
        tickers,
        filters: Object.fromEntries(Object.entries(debouncedFilters).filter(([, v]) => v)),
        resultCount: data?.total,
        shown: data?.total ? shown : undefined,
      },
    });
    return () => setAIContext(null);
  }, [symbols, scope, debouncedFilters, data?.total, shown, setAIContext, t]);

  const { prices: livePrices, connected } = useHeatmapStream();
  const session = useTradingSession();
  const overnight = useIsOvernight();

  const conds = conditions(filters as unknown as Record<string, string>);
  const settled = conditions((data?.filters ?? debouncedFilters) as unknown as Record<string, string>);
  const condIds = settled.map((c) => c.id);
  const scopeText = scopeLabel(t, scope, lists);
  const count = total.toLocaleString(i18n.language);
  const kind = headlineKind(total, settled.length);
  const answer =
    kind === 'none' ? t('scrNextAnswer_none', { scope: scopeText })
    : kind === 'one' ? t('scrNextAnswer_one', { name: results[0] ? displayCompanyName(results[0].name ?? results[0].ticker, results[0].ticker) : '', scope: scopeText })
    : kind === 'both' ? t('scrNextAnswer_both', { scope: scopeText })
    : kind === 'all' ? t('scrNextAnswer_all', { count, scope: scopeText })
    : kind === 'list' ? t('scrNextAnswer_list', { count, scope: scopeText, conds: settled.map((c) => t(c.key, c.values)).join(` ${t('scrNextAnd')} `) })
    : t('scrNextAnswer_many', { count, scope: scopeText, n: settled.length });

  const columnLabel = getScreenerColumns(t).find((c) => c.key === tableSort[0])?.label ?? tableSort[0];
  // No match: the way out, in the sentence's own words. One button per condition that alone brings companies back.
  const ways = (data?.relax ?? []).flatMap((r) => {
    const c = settled.find((x) => x.keys.includes(r.keys[0]));
    return c ? [{ c, count: r.count, keys: r.keys }] : [];
  });

  return (
    <div className="container isolate mx-auto max-w-6xl px-4 pb-8 pt-5 sm:px-6 sm:pb-24 sm:pt-8 lg:px-8">
      <ToolBackLink />
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-3 sm:gap-x-3">
        <div className="flex items-center gap-2 sm:gap-3">
          <h1 className="whitespace-nowrap text-[15px] font-semibold">{t('scrNextTitle')}</h1>
          <SessionPill session={session} overnight={overnight} live={connected} delayed={false} />
        </div>
        <div className="flex items-center gap-2">
          <SavedButton filters={filters} saveScope={isIndexScope(scope) || scope === 'all' ? scope as SavedScreenScope : 'sp500'} onOpen={openScreen} />
          <ThemeButton />
        </div>
      </div>

      <section className="pb-6 pt-6 sm:pb-8 sm:pt-10" aria-live="polite" aria-busy={loading}>
        {loading ? (
          <div className="hn-headline"><Skeleton className="max-w-[300px] rounded-lg sm:max-w-[12em]">&nbsp;<br />&nbsp;</Skeleton></div>
        ) : (
          <p className={cn('hn-headline max-w-[960px] text-balance transition-opacity duration-150', isFetching && 'opacity-60')}>{answer}</p>
        )}
      </section>
      {overnight && <OvernightNotice className="-mt-2 mb-6 max-w-[70ch] text-sm" />}

      <SummaryBar targetId="scr-sentence" text={loading ? '' : answer} />
      <div id="scr-sentence" className="scroll-mt-24">
      <Sentence
        filters={filters}
        sectors={data?.sectors ?? []}
        industries={data?.industries ?? []}
        onChange={handleFilterChange}
        scope={scope}
        scopes={scopes}
        onScope={pickScope}
        sort={tableSort}
        sortColumn={columnLabel}
        onSort={reorder}
      />
      </div>
      {conds.length === 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-sm text-muted-foreground">{t('scrNextTry')}</span>
          {TRIES.map((x) => (
            <button
              key={x.id}
              type="button"
              onClick={() => handleFilterChange({ ...EMPTY_FILTERS, ...x.filters }, x.sort)}
              className="hn-hit min-h-10 rounded-full bg-muted px-4 text-sm font-medium text-foreground transition-colors hover:bg-border"
            >
              {t(`scrNextTry_${x.id}`)}
            </button>
          ))}
        </div>
      )}

      {!loading && results.length > 0 && (
        <div className={cn('mt-10 space-y-8 transition-opacity duration-150 sm:mt-14 sm:space-y-10', isFetching && 'opacity-60')}>
          <BullFinding key={`${scope}|${qs}`} rows={results} conds={condIds} answer={answer} />
          <Figures rows={results} universe={data?.universeSize ?? total} conds={condIds} loading={false} />
        </div>
      )}

      {!loading && total === 0 ? (
        <div className="mt-10 max-w-2xl sm:mt-14">
          <p className="text-[15px] leading-relaxed text-(--body)">{ways.length ? t('scrNextNoneWays') : t('scrNextNoneHint')}</p>
          {ways.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {ways.map(({ c, count: n, keys }) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleFilterChange({ ...filters, ...Object.fromEntries(keys.map((k) => [k, ''])) })}
                  className="hn-hit min-h-10 rounded-full bg-muted px-4 text-left text-sm font-medium text-foreground transition-colors hover:bg-border"
                >
                  {t('scrNextNoneWay', { cond: t(c.key, c.values), count: n })}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
      <section aria-labelledby="scr-results" className="mt-10 sm:mt-14">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <h2 id="scr-results" className="font-(family-name:--font-display) text-2xl font-medium tracking-[-0.015em] text-foreground sm:text-[28px]">
            {loading ? <Skeleton className="w-48">&nbsp;</Skeleton> : t('scrNextResults', { count: total, n: count })}
          </h2>
          <ColumnChooser columns={screenerColumns} />
        </div>
        {loading ? (
          <div className="space-y-3">{Array.from({ length: 10 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
        ) : (
          <div className={isFetching ? 'opacity-60 transition-opacity duration-150' : 'transition-opacity duration-150'}>
            <ScreenerResults
              key={sort.n}
              data={results}
              livePrices={livePrices}
              visibleColumns={screenerColumns.visibleColumns}
              page={page}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(sz) => { setPageSize(sz); setPage(1); }}
              onVisibleRowsChange={setShown}
              initialSortKey={sort.by[0]}
              initialSortDir={sort.by[1]}
            />
          </div>
        )}
      </section>
      )}
    </div>
  );
}

export default function ScreenerNextPage() {
  return (
    <Suspense fallback={<div className="container mx-auto max-w-6xl px-4 pt-8"><Skeleton className="h-16 w-2/3" /></div>}>
      <ScreenerNext />
    </Suspense>
  );
}
