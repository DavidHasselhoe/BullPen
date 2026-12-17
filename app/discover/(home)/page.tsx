/**
 * Discover shell.
 *
 * The page itself is a client component (DiscoverPageClient). What this server
 * component adds is the first screen's data: the feed (index strip, sectors,
 * idea collections) and Bull's Weekly Pick, fetched here and handed to the
 * client's query cache already resolved (lib/discover/prefetch.ts).
 *
 * Before this (Lighthouse mobile, 2026-10-21: 58/100, LCP 5.8s), the browser
 * downloaded and ran the JS, only then asked for the feed, and every section
 * waited behind it. Now the feed and pick are in the first render; the
 * sections that fetch their own data start as soon as they mount.
 *
 * loading.tsx streams the skeleton while this waits. It sits in this (home)
 * route group so it covers /discover only: at app/discover it would also
 * stand in for /discover/institutions and the other subpages.
 */

import { HydrationBoundary } from '@tanstack/react-query';
import { prefetchDiscover } from '@/lib/discover/prefetch';
import DiscoverPageClient from './DiscoverPageClient';

export default async function DiscoverPage() {
  return (
    <HydrationBoundary state={await prefetchDiscover()}>
      <DiscoverPageClient />
    </HydrationBoundary>
  );
}
