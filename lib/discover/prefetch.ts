import { QueryClient, dehydrate } from '@tanstack/react-query';
import { getCurrentUserId } from '@/lib/auth/server-session';
import { buildDiscoverFeed } from '@/lib/discover/feed';
import { getCurrentPick } from '@/lib/picks/current';
import { CURRENT_PICK_KEY, DISCOVER_FEED_KEY } from '@/lib/discover/query-keys';
import { getIndexMovers, getPremarketMovers, moversRollingOver } from '@/lib/market-data/index-movers';
import { isPreMarketET } from '@/lib/market-data/trading-day';

/**
 * Discover's first screen, resolved on the server: the feed (index strip,
 * sectors, idea collections) and Bull's Weekly Pick, in the same shapes the
 * client's queryFns get from /api/discover/feed and /api/picks/current, so the
 * cache entries are interchangeable. Shared by the old page and the new one.
 *
 * A failed prefetch is not a failed page: dehydrate() only carries successful
 * queries, so the client fetches anything missing itself.
 *
 * `movers`: the new Discover's first screen also needs the day's movers (Bull's
 * note is built from them), in /api/market/movers' shape. Fetched on the client
 * they arrived after the first paint and the note grew, shifting the page (CLS 0.13).
 */
export async function prefetchDiscover({ movers = false }: { movers?: boolean } = {}) {
  const userId = await getCurrentUserId().catch(() => null);
  const queryClient = new QueryClient();
  await Promise.all([
    queryClient.prefetchQuery({
      queryKey: DISCOVER_FEED_KEY,
      queryFn: async () => ({ success: true, feed: await buildDiscoverFeed(userId) }),
    }),
    queryClient.prefetchQuery({
      queryKey: CURRENT_PICK_KEY,
      queryFn: () => getCurrentPick(userId ? { userId } : null),
    }),
    movers &&
      queryClient.prefetchQuery({
        queryKey: ['market-movers'],
        queryFn: async () => {
          const [list, premarket] = await Promise.all([getIndexMovers(), getPremarketMovers()]);
          // Nothing cached yet: leave it to the client, which polls until the first list is built.
          if (!list) throw new Error('movers not ready');
          return { success: true, movers: list, premarket, premarketPending: premarket === null && isPreMarketET(), moversPending: moversRollingOver(list) };
        },
      }),
  ]);
  return dehydrate(queryClient);
}
