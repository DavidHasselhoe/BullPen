'use client';

import { useQuery } from '@tanstack/react-query';
import type { DiscoverFeed } from '@/lib/discover/discover-config';
import { DISCOVER_FEED_KEY } from '@/lib/discover/query-keys';
import type { IndexMovers, PremarketMovers } from '@/lib/market-data/index-movers';
import type { MarketMoodData } from '@/lib/market/mood';

/** The server-prefetched feed (lib/discover/prefetch.ts): indexes, sectors, idea lists. */
export function useDiscoverFeed() {
  return useQuery<{ success: boolean; feed?: DiscoverFeed }>({
    queryKey: DISCOVER_FEED_KEY,
    queryFn: async () => {
      const res = await fetch('/api/discover/feed');
      if (!res.ok) throw new Error(`Feed failed: ${res.status}`);
      return res.json();
    },
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
}

export type MoversResponse = { success: boolean; movers?: IndexMovers; premarket?: PremarketMovers | null; premarketPending?: boolean; moversPending?: boolean };

/** S&P 500 and Nasdaq-100 movers. Same key as the old MarketMovers, so one request serves both. */
export function useMarketMovers() {
  return useQuery<MoversResponse>({
    queryKey: ['market-movers'],
    queryFn: async () => {
      const res = await fetch('/api/market/movers');
      if (!res.ok) throw new Error(`Movers failed: ${res.status}`);
      return res.json();
    },
    staleTime: 3 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    // While a list is still being built ask every 30 seconds, otherwise every 5 minutes.
    refetchInterval: (q) => {
      const d = q.state.data;
      return d?.movers && !d.premarketPending && !d.moversPending ? 5 * 60 * 1000 : 30 * 1000;
    },
    refetchOnWindowFocus: false,
  });
}

/** The Fear and Greed composite, CDN-cached for 15 minutes. Same key as the old MoodCompact. */
export function useMarketMood() {
  return useQuery<MarketMoodData>({
    queryKey: ['market-mood'],
    queryFn: async () => {
      const res = await fetch('/api/market/mood');
      if (!res.ok) throw new Error(`Mood failed: ${res.status}`);
      return res.json();
    },
    staleTime: 15 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: false,
  });
}
