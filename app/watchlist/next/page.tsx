'use client';

// The new Watchlist (direction A from the Watchlist board, 2026-12-17): today on
// the list first, as on Holdings and Home. Lives beside app/watchlist until the
// switch. ponytail: the price and list plumbing is copied from app/watchlist/page.tsx;
// when this replaces /watchlist, it becomes that page.

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { WatchlistPreview } from '@/components/billing/GatePreviews';
import { ThemeButton } from '@/components/holdings-next/HeaderControls';
import { SessionPill } from '@/components/holdings-next/Headline';
import { Segment } from '@/components/holdings-next/HeaderControls';
import { useCalm } from '@/components/holdings-next/first-visit';
import { textLink } from '@/components/holdings-next/UpCard';
import { WatchlistIcon } from '@/components/icons/watchlist';
import { OvernightNotice } from '@/components/market/OvernightNotice';
import { AuthGate } from '@/components/ui/AuthGate';
import { Skeleton } from '@/components/ui/skeleton';
import { ListEvents } from '@/components/watchlist/ListEvents';
import { buyBelowAlert } from '@/components/watchlist/StockPlan';
import { WatchlistTable } from '@/components/watchlist/WatchlistTable';
import { WatchlistTemplatesDialog } from '@/components/watchlist/WatchlistTemplatesDialog';
import { AddStock, type Pick } from '@/components/watchlist-next/AddStock';
import { SinceAddedCard, type PickRow } from '@/components/watchlist-next/SinceAddedCard';
import { StockTiles } from '@/components/watchlist-next/StockTiles';
import { ListMenu, ListTabs } from '@/components/watchlist-next/ListControls';
import { ListBullNote, ListHeadline, ListLedger, type Quote, type When } from '@/components/watchlist-next/ListOpening';
import { useAlerts } from '@/hooks/use-alerts';
import { useAuth } from '@/hooks/use-auth';
import { useLivePrices } from '@/hooks/use-live-prices';
import { useThrottle } from '@/hooks/use-throttle';
import { useIsOvernight, useTradingSession } from '@/hooks/use-trading-session';
import { useAddToWatchlist, useCreateWatchlistList, useRemoveFromWatchlist, useSinceAdded, useWatchlist, useWatchlistItems, useWatchlistLists } from '@/hooks/use-watchlist';
import { useWatchlistEnhanced } from '@/hooks/use-watchlist-enhanced';
import { displayCompanyName } from '@/lib/market-data/company-name';
import { listScore, pickReturn, todaySummary } from '@/lib/watchlist/scorecard';
import { chunk, cn } from '@/lib/utils';

type View = 'grid' | 'table';
const VIEWS = ['grid', 'table'] as const;

export default function WatchlistNextPage() {
  const { t } = useTranslation('watchlist');
  const { isAuthenticated } = useAuth();
  const session = useTradingSession();
  const overnight = useIsOvernight();
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [view, setView] = useState<View>(() => {
    if (typeof window === 'undefined') return 'grid';
    return localStorage.getItem('watchlist-view') === 'table' ? 'table' : 'grid';
  });
  const pickView = (v: View) => { setView(v); localStorage.setItem('watchlist-view', v); };

  const [selectedListId, setSelectedListId] = useState<string | null>(null);
  const { data: watchlist } = useWatchlist();
  const { data: lists, isLoading: listsLoading } = useWatchlistLists();
  const activeListId = selectedListId ?? lists?.[0]?.id ?? null;
  const activeList = lists?.find((l) => l.id === activeListId) ?? null;
  const { data: listItems, isLoading: listItemsLoading } = useWatchlistItems(activeListId);
  const addMutation = useAddToWatchlist();
  const removeMutation = useRemoveFromWatchlist();
  const createListMutation = useCreateWatchlistList();
  const [addFailed, setAddFailed] = useState(false);
  const [removed, setRemoved] = useState<{ symbol: string; company_name: string; listId: string | null } | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (undoTimer.current) clearTimeout(undoTimer.current); }, []);

  const items = activeListId ? (listItems ?? []) : [];
  const itemsLoading = listsLoading || (!!activeListId && listItemsLoading);

  // A stock in two lists is two rows; prices and charts are per stock. SPY rides along for the S&P 500 comparison.
  const allSymbols = [...new Set((watchlist ?? []).map((w) => w.symbol))];
  const priceSymbols = [...new Set([...allSymbols, 'SPY'])];
  const livePrices = useThrottle(useLivePrices(priceSymbols), 3000);
  const { data: enhancedData } = useWatchlistEnhanced(allSymbols);

  const { data: sparklinesResult } = useQuery({
    queryKey: ['watchlist-sparklines', allSymbols.join(',')],
    queryFn: async (): Promise<{ sparklines: Record<string, number[]>; previousSession: string[] }> => {
      if (allSymbols.length === 0) return { sparklines: {}, previousSession: [] };
      const parts = await Promise.all(chunk(allSymbols, 20).map(async (c) => {
        const res = await fetch(`/api/watchlist/sparklines?symbols=${encodeURIComponent(c.join(','))}`);
        return res.ok ? res.json() : null;
      }));
      return {
        sparklines: Object.assign({}, ...parts.map((d) => d?.sparklines ?? {})),
        previousSession: parts.flatMap((d) => d?.previousSession ?? []),
      };
    },
    enabled: allSymbols.length > 0,
    staleTime: 2 * 60_000,
    refetchInterval: 5 * 60_000,
  });

  // Prices before live ticks arrive, with extended hours outside the regular session.
  const prepost = session !== 'regular';
  const { data: seedQuotes, isLoading: seedLoading } = useQuery({
    queryKey: ['watchlist-seed-quotes', priceSymbols.join(','), prepost],
    queryFn: async (): Promise<Record<string, Quote>> => {
      if (allSymbols.length === 0) return {};
      const res = await fetch('/api/quotes/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbols: priceSymbols, prepost }),
      });
      if (!res.ok) return {};
      return (await res.json()).quotes ?? {};
    },
    enabled: allSymbols.length > 0,
    staleTime: 5 * 60_000,
    refetchInterval: false,
  });

  // A live tick before prevClose is seeded carries no change: fall back to the seed.
  const quoteOf = (symbol: string): Quote | null => {
    const live = livePrices.get(symbol);
    const seed = seedQuotes?.[symbol];
    return live
      ? { price: live.price, change: live.change ?? seed?.change ?? 0, changePercent: live.changePercent ?? seed?.changePercent ?? 0 }
      : seed ?? null;
  };
  const quotes = Object.fromEntries(items.map((i) => [i.symbol, quoteOf(i.symbol)]));

  const { alerts } = useAlerts();
  const buyBelow = (s: string) => buyBelowAlert(alerts, s)?.threshold ?? null;

  const { data: sinceAddedEntries, isLoading: sinceAddedLoading } = useSinceAdded(activeListId);
  const spyPrice = quoteOf('SPY')?.price;
  const sinceAdded: Record<string, number | null> = {};
  const pickRows: PickRow[] = [];
  const waiting: string[] = [];
  for (const e of sinceAddedEntries ?? []) {
    if (e.removedAt) continue;
    const r = pickReturn(e, quotes[e.symbol]?.price, spyPrice);
    sinceAdded[e.symbol] = r?.pct ?? null;
    const item = items.find((i) => i.symbol === e.symbol);
    if (r) pickRows.push({ symbol: e.symbol, name: item?.display_name || displayCompanyName(item?.company_name || e.symbol, e.symbol), ...r });
    // Added today: measured from today's close.
    else if (e.startClose == null) waiting.push(e.symbol);
  }
  const counted = pickRows.length;
  const ahead = pickRows.filter((r) => r.pct > r.benchPct).length;
  const today = todaySummary(items.flatMap((i) => (quotes[i.symbol] ? [{ symbol: i.symbol, changePercent: quotes[i.symbol]!.changePercent }] : [])));
  const score = listScore(sinceAddedEntries ?? [], (s) => quotes[s]?.price, spyPrice);
  const when: When = session === 'regular' || session === 'after-hours' ? 'today' : session === 'pre-market' ? 'open' : 'last';
  const pricesLoading = itemsLoading || (items.length > 0 && seedLoading && livePrices.size === 0);
  const calm = useCalm(!!today, 'watchlist');

  // A grade picked in the numbers narrows the stocks below. Tied to its list, and it lapses once nothing has that grade.
  const [gradePick, setGradePick] = useState<{ listId: string | null; grade: string } | null>(null);
  const gradeOf = (s: string) => enhancedData?.[s]?.healthScore?.grade;
  const gradeMatches = gradePick && gradePick.listId === activeListId ? items.filter((i) => gradeOf(i.symbol) === gradePick.grade) : [];
  const gradeFilter = gradeMatches.length > 0 ? gradePick!.grade : null;
  const shownItems = gradeFilter ? gradeMatches : items;

  const watched = new Set(items.map((i) => i.symbol));
  const handleAdd = async (pick: Pick) => {
    setAddFailed(false);
    let listId = activeListId ?? undefined;
    try {
      // No list yet: make "Watchlist 1", since every row needs one.
      if (!listId) {
        const res = await createListMutation.mutateAsync({ name: 'Watchlist 1', color: null });
        if (!res.success || !res.list) throw new Error(res.error ?? 'create failed');
        listId = res.list.id;
        setSelectedListId(res.list.id);
      }
      await addMutation.mutateAsync({ symbol: pick.ticker, company_name: pick.name, listId });
    } catch {
      setAddFailed(true);
    }
  };
  // One click removes, and the bar below offers it back.
  const handleRemove = (symbol: string) => {
    const item = items.find((i) => i.symbol === symbol);
    removeMutation.mutate({ symbol, listId: activeListId });
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setRemoved({ symbol, company_name: item?.company_name ?? symbol, listId: activeListId });
    undoTimer.current = setTimeout(() => setRemoved(null), 6000);
  };
  const undoRemove = () => {
    if (!removed) return;
    addMutation.mutate({ symbol: removed.symbol, company_name: removed.company_name, listId: removed.listId ?? undefined, restore: true });
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setRemoved(null);
  };

  if (!isAuthenticated) {
    return (
      <AuthGate
        source="watchlist"
        preview={<WatchlistPreview />}
        icon={<WatchlistIcon className="h-7 w-7" />}
        title={t('watchlistSignInTitle')}
        description={t('watchlistSignInDescription')}
      />
    );
  }

  const named = items.map((i) => ({ symbol: i.symbol, name: i.display_name || displayCompanyName(i.company_name || i.symbol, i.symbol), logoUrl: i.logo_url ?? null }));

  return (
    <div className="container isolate mx-auto max-w-6xl px-4 pb-8 pt-5 sm:px-6 sm:pb-24 sm:pt-8 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-3 sm:gap-x-3">
        <div className="flex items-center gap-2 sm:gap-3">
          <h1 className="whitespace-nowrap text-[15px] font-semibold">{t('watchlistPageTitle')}</h1>
          {items.length > 0 && <SessionPill session={session} overnight={overnight} live={livePrices.size > 0} delayed={false} />}
        </div>
        <div className="flex w-full items-center gap-1.5 sm:w-auto sm:gap-2">
          <AddStock watched={watched} onAdd={handleAdd} />
          <ThemeButton />
          <ListMenu list={activeList} canShare={items.length > 0} onTemplates={() => setTemplatesOpen(true)} onDeleted={() => setSelectedListId(null)} />
        </div>
      </div>
      {addFailed && <p role="alert" className="mt-3 text-sm text-destructive">{t('wlNextAddFailed')}</p>}

      {lists && lists.length > 0 && (
        <div className="mt-5 sm:mt-6"><ListTabs lists={lists} activeId={activeListId} onSelect={setSelectedListId} /></div>
      )}

      {items.length > 0 && (
        <>
          <ListHeadline today={today} when={when} calm={calm} isLoading={pricesLoading} count={items.length} />
          {overnight && <OvernightNotice className="-mt-4 mb-6 max-w-[70ch] text-sm" />}
          {!pricesLoading && (
            <ListBullNote
              listName={activeList?.name ?? ''}
              items={named}
              quotes={quotes}
              seed={seedQuotes}
              buyBelow={buyBelow}
              beating={counted ? { ahead, counted } : null}
              calm={calm}
            />
          )}
          <ListLedger
            today={today}
            when={when}
            score={score}
            scoreLoading={sinceAddedLoading}
            allNew={(sinceAddedEntries ?? []).every((e) => e.startClose == null && !e.removedAt)}
            grades={items.flatMap((i) => gradeOf(i.symbol) ?? [])}
            gradeFilter={gradeFilter}
            onGrade={(grade) => setGradePick(grade ? { listId: activeListId, grade } : null)}
            isLoading={pricesLoading}
          />
        </>
      )}

      <div className="mt-10 flex flex-col gap-8 sm:mt-12">
        {itemsLoading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-6 py-16 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/illustrations/bull-shrug.webp" alt="" aria-hidden className="h-auto w-36 select-none opacity-90 dark:opacity-80 dark:invert" />
            <div>
              <p className="font-(family-name:--font-display) text-2xl font-medium text-foreground">{t('watchlistEmptyTitle')}</p>
              <p className="mt-1 text-sm text-muted-foreground">{t('watchlistEmptySubtitle')}</p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {[{ ticker: 'AAPL', name: 'Apple Inc.' }, { ticker: 'MSFT', name: 'Microsoft Corp.' }, { ticker: 'TSLA', name: 'Tesla Inc.' }, { ticker: 'NVDA', name: 'NVIDIA Corp.' }].map((s) => (
                <button
                  key={s.ticker}
                  type="button"
                  onClick={() => handleAdd(s)}
                  disabled={addMutation.isPending}
                  className="hn-hit h-9 rounded-full border border-border px-3.5 font-mono text-xs font-medium text-foreground transition-colors hover:border-muted-foreground disabled:opacity-40"
                >
                  + {s.ticker}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setTemplatesOpen(true)} className={textLink}>{t('watchlistStartFromTemplate')}</button>
            <Link href="/discover" className="text-xs text-muted-foreground transition-colors hover:text-foreground">{t('watchlistBrowseHotPicks')}</Link>
          </div>
        ) : (
          <>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-(family-name:--font-display) text-[21px] font-medium leading-tight tracking-[-0.02em] sm:text-2xl dark:font-semibold">
                  {t(when === 'last' ? 'wlNextStocksLast' : 'wlNextStocksToday')}
                </h2>
                <Segment label={t('wlNextView')} options={VIEWS} names={{ grid: t('wlNextTiles'), table: t('wlNextTable') }} value={view} onChange={pickView} />
              </div>
              {gradeFilter && (
                <p role="status" className="mt-2 flex flex-wrap items-center gap-x-2 text-sm text-(--body)">
                  {t('watchlistGradeFilterStatus', { count: shownItems.length, total: items.length, grade: gradeFilter })}
                  <button type="button" onClick={() => setGradePick(null)} className={textLink}>{t('watchlistGradeFilterClear')}</button>
                </p>
              )}
            </div>
            {view === 'table' ? (
              <WatchlistTable
                items={shownItems}
                quotes={quotes}
                sinceAdded={sinceAdded}
                enhancedData={enhancedData}
                onRemove={handleRemove}
                isRemoving={(sym) => removeMutation.isPending && removeMutation.variables?.symbol === sym}
                buyBelow={buyBelow}
              />
            ) : (
              <StockTiles
                items={named.filter((n) => shownItems.some((i) => i.symbol === n.symbol)).map((n) => ({ ...n, company_name: items.find((i) => i.symbol === n.symbol)?.company_name ?? n.name }))}
                quotes={quotes}
                seed={seedQuotes}
                enhanced={enhancedData}
                sinceAdded={sinceAdded}
                buyBelow={buyBelow}
                sparklines={sparklinesResult?.sparklines}
                previousSession={sparklinesResult?.previousSession}
                onRemove={handleRemove}
              />
            )}
            {/* The events card hides itself on a quiet week; the bars then take the row. */}
            <div className="grid items-start gap-5 lg:grid-cols-2 lg:[&>*:only-child]:col-span-2">
              <SinceAddedCard key={`since-${activeListId}`} listId={activeListId!} picks={pickRows} waiting={waiting} />
              <ListEvents key={`events-${activeListId}`} listId={activeListId!} symbols={items.map((i) => i.symbol)} paper />
            </div>
            <p className="border-t border-border pt-6 text-sm text-(--body)">
              {t('wlNextGrow')}{' '}
              <button type="button" onClick={() => setTemplatesOpen(true)} className={textLink}>{t('wlNextTemplates')}</button>
            </p>
          </>
        )}
      </div>

      {removed && (
        <div role="status" className={cn('fixed bottom-24 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full border border-border bg-popover px-4 py-2 text-sm shadow-lg md:bottom-8')}>
          <span className="text-foreground">{t('watchlistRemovedToast', { symbol: removed.symbol })}</span>
          <button type="button" onClick={undoRemove} className={textLink}>{t('watchlistUndo')}</button>
        </div>
      )}
      <WatchlistTemplatesDialog open={templatesOpen} onOpenChange={setTemplatesOpen} onCreated={setSelectedListId} />
    </div>
  );
}
