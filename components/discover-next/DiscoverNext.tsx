'use client';

// The new Discover in Paper and Night (direction A from the Discover board,
// 2026-12-17): the market's opening (headline, Bull's note, numbers line) over
// the old page's sections, which later phases remake. Served at /discover while
// the preview is on (middleware.ts).

import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useCommandPalette } from '@/components/command-palette/CommandPaletteProvider';
import { IdeasSection, IdeasSkeleton } from '@/components/discover/v2/IdeasSection';
import { LivePriceContext } from '@/components/discover/v2/LivePriceContext';
import { MarketMovers } from '@/components/discover/v2/MarketMovers';
import { SectorPerformance } from '@/components/discover/v2/SectorPerformance';
import { SessionPill } from '@/components/holdings-next/Headline';
import { ThemeButton } from '@/components/holdings-next/HeaderControls';
import { useCalm } from '@/components/holdings-next/first-visit';
import { SearchIcon } from '@/components/icons/search';
import { InstitutionalHoldingsSection } from '@/components/institutions/InstitutionalHoldingsSection';
import { CongressSection } from '@/components/congress/CongressSection';
import { OvernightNotice } from '@/components/market/OvernightNotice';
import { CURRENT_PICK_QUERY, WeeklyPickHero } from '@/components/picks/WeeklyPickHero';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { useLivePrices } from '@/hooks/use-live-prices';
import { useSearchShortcut } from '@/hooks/use-search-shortcut';
import { useIsOvernight, useTradingSession } from '@/hooks/use-trading-session';
import { MARKET_INDICES } from '@/lib/discover/discover-config';
import { useDiscoverFeed, useMarketMood, useMarketMovers } from './data';
import { MarketBullNote, MarketHeadline, MarketLedger, useIndexMoves } from './Opening';

export function DiscoverNext() {
  const { t } = useTranslation('discover');
  const { t: tPalette } = useTranslation('command-palette');
  const { open: openPalette } = useCommandPalette();
  const shortcut = useSearchShortcut();
  const { user } = useAuth();
  const session = useTradingSession();
  const overnight = useIsOvernight();

  const { data, isLoading, error, refetch } = useDiscoverFeed();
  const { data: pickData } = useQuery(CURRENT_PICK_QUERY);
  const { data: moversData } = useMarketMovers();
  const { data: mood, isLoading: moodLoading } = useMarketMood();
  const feed = data?.feed;

  // One SSE subscription for everything visible on load: the four indexes, the pick and the idea lists.
  const allSymbols = useMemo(() => {
    const set = new Set<string>(MARKET_INDICES.map((i) => i.symbol));
    if (pickData?.pick?.symbol) set.add(pickData.pick.symbol);
    if (feed) {
      for (const item of feed.collections.trending.items) set.add(item.symbol);
      for (const item of feed.collections.qualityDiscount) set.add(item.symbol);
      for (const item of feed.collections.near52High) set.add(item.symbol);
      for (const item of feed.collections.near52Low) set.add(item.symbol);
    }
    return [...set];
  }, [feed, pickData]);
  const livePrices = useLivePrices(allSymbols);

  const indices = feed?.indices ?? [];
  const sectors = feed?.sectors['1D'] ?? [];
  const { spyPct, pctOf, when, day, liveNow } = useIndexMoves(indices, livePrices, session);
  const calm = useCalm(spyPct != null, 'discover');
  const movers = moversData?.movers;
  const feedError = !isLoading && (error || !feed);

  return (
    <LivePriceContext.Provider value={livePrices}>
      <div className="container isolate mx-auto max-w-6xl px-4 pb-8 pt-5 sm:px-6 sm:pb-24 sm:pt-8 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-3 sm:gap-x-3">
          <div className="flex items-center gap-2 sm:gap-3">
            <h1 className="whitespace-nowrap text-[15px] font-semibold">{t('headerTitle')}</h1>
            <SessionPill session={session} overnight={overnight} live={liveNow} delayed={false} />
          </div>
          <div className="flex w-full items-center gap-1.5 sm:w-auto sm:gap-2">
            {/* The same palette as the nav search and the shortcut, so a lookup behaves the same everywhere. */}
            <button
              type="button"
              onClick={() => openPalette()}
              className="hn-hit flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-card px-3 text-left text-sm text-muted-foreground transition-colors hover:border-muted-foreground sm:w-72 sm:flex-none"
            >
              <SearchIcon className="h-4 w-4 shrink-0" aria-hidden />
              {/* clamp-ok: a one-line search placeholder; the field opens the full palette */}
              <span className="min-w-0 flex-1 truncate">{tPalette('searchPlaceholder')}</span>
              {shortcut && <kbd className="hidden shrink-0 rounded border border-border px-1.5 py-0.5 font-sans text-[11px] font-medium sm:inline">{shortcut}</kbd>}
            </button>
            {user && <ThemeButton />}
          </div>
        </div>

        {feedError ? (
          <div role="alert" className="pb-10 pt-10">
            <p className="hn-headline max-w-[880px] text-balance">{t('discoverClientLoadError')}</p>
            <Button variant="outline" onClick={() => void refetch()} className="mt-5 max-sm:min-h-11">{t('discoverRetry')}</Button>
          </div>
        ) : (
          <>
            <MarketHeadline pct={spyPct} when={when} day={day} indices={indices} pctOf={pctOf} sectors={sectors} liveNow={liveNow} calm={calm} />
            {overnight && <OvernightNotice className="-mt-4 mb-6 max-w-[70ch] text-sm" />}
            <MarketBullNote gainers={movers?.gainers ?? []} losers={movers?.losers ?? []} sectors={sectors} mood={mood} when={when} calm={calm} />
            <MarketLedger indices={indices} pctOf={pctOf} mood={mood} moodLoading={moodLoading} isLoading={isLoading} />
          </>
        )}

        {/* The old page's sections, until the next phases remake them. */}
        <div className="mt-12 sm:mt-16">
          <WeeklyPickHero />
          <MarketMovers />
          {feed && <SectorPerformance sectors={feed.sectors} />}
          {feed || !isLoading ? <IdeasSection collections={feed?.collections} /> : <IdeasSkeleton />}
          <InstitutionalHoldingsSection preview />
          <CongressSection preview />
        </div>
      </div>
    </LivePriceContext.Provider>
  );
}
