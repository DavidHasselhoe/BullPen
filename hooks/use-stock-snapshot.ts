/**
 * useStockSnapshot — fires ONE batch request (/api/stock/[ticker]/snapshot)
 * that hits TwelveData /batch for quote + statistics + earnings in a single
 * round-trip, then seeds each component's individual query cache so they
 * render immediately without making their own API calls. The earnings in the
 * response are not seeded: the earnings card has its own route, and the server
 * fetches them to fill the cache the watchlist and Deep Dive read.
 */

import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { StockQuote } from '@/lib/finnhub/finnhub-client';
import type { CompanyStatistics } from '@/lib/twelvedata/twelvedata-client';

export interface SnapshotResponse {
  success: boolean;
  symbol: string;
  quote: {
    price: number; change: number; changePercent: number;
    high: number; low: number; open: number; previousClose: number;
  } | null;
  /** True only when Twelve Data positively confirmed this symbol doesn't exist. */
  quoteConfirmedInvalid?: boolean;
  /** When the quote was fetched (ms), for the price panel's "as of". */
  quoteAt?: number | null;
  statistics: CompanyStatistics | null;
  statsFetchedAt: string | null;
  instrumentType: string | null;
}

/** The snapshot's quote in the shape useStockQuote returns. */
export const quoteFromSnapshot = (quote: NonNullable<SnapshotResponse['quote']>, quoteAt?: number | null): StockQuote => ({
  c: quote.price,
  d: quote.change,
  dp: quote.changePercent,
  h: quote.high,
  l: quote.low,
  o: quote.open,
  pc: quote.previousClose,
  t: Math.floor((quoteAt ?? Date.now()) / 1000),
});

export function useStockSnapshot(ticker: string | null) {
  const queryClient = useQueryClient();

  const query = useQuery<SnapshotResponse>({
    queryKey: ['stock-snapshot', ticker],
    queryFn: async () => {
      const res = await fetch(`/api/stock/${ticker}/snapshot`);
      // Thrown, not returned: a failed refetch keeps the snapshot already shown
      // (the server-rendered one) instead of replacing it with an error body.
      if (!res.ok) throw Object.assign(new Error(`snapshot ${res.status}`), { status: res.status });
      return res.json();
    },
    enabled: !!ticker,
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });

  // Seed individual component caches so they skip their own requests
  useEffect(() => {
    if (!query.data?.success || !ticker) return;
    const { quote, quoteAt, statistics, statsFetchedAt } = query.data;

    // StockQuoteCard — useStockQuote uses ['stock-quote', ticker]
    if (quote) {
      const mapped = quoteFromSnapshot(quote, quoteAt);
      // A newer snapshot (the client's refetch of a server-rendered one) replaces an older quote.
      queryClient.setQueryData<StockQuote>(['stock-quote', ticker], (old) => (old && old.t >= mapped.t ? old : mapped));
    }

    // StatisticsGrid — uses ['stock-statistics', ticker]
    if (statistics) {
      queryClient.setQueryData(
        ['stock-statistics', ticker],
        (old: unknown) => old ?? { success: true, stats: statistics, fetchedAt: statsFetchedAt }
      );
    }

  }, [query.data, ticker, queryClient]);

  return query;
}
