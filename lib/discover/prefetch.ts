import { QueryClient, dehydrate } from '@tanstack/react-query';
import { getCurrentUserId } from '@/lib/auth/server-session';
import { buildDiscoverFeed } from '@/lib/discover/feed';
import { getCurrentPick } from '@/lib/picks/current';
import { CURRENT_PICK_KEY, DISCOVER_FEED_KEY } from '@/lib/discover/query-keys';

/**
 * Discover's first screen, resolved on the server: the feed (index strip,
 * sectors, idea collections) and Bull's Weekly Pick, in the same shapes the
 * client's queryFns get from /api/discover/feed and /api/picks/current, so the
 * cache entries are interchangeable. Shared by the old page and the new one.
 *
 * A failed prefetch is not a failed page: dehydrate() only carries successful
 * queries, so the client fetches anything missing itself.
 */
export async function prefetchDiscover() {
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
  ]);
  return dehydrate(queryClient);
}
