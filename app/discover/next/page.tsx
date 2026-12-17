import { HydrationBoundary } from '@tanstack/react-query';
import { DiscoverNext } from '@/components/discover-next/DiscoverNext';
import { prefetchDiscover } from '@/lib/discover/prefetch';

/** The new Discover (direction A from the Discover board, 2026-12-17): the same server prefetch as the old page. */
export default async function DiscoverNextPage() {
  return (
    <HydrationBoundary state={await prefetchDiscover({ movers: true })}>
      <DiscoverNext />
    </HydrationBoundary>
  );
}
