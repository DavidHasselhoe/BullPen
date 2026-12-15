import { HydrationBoundary } from '@tanstack/react-query';
import { prefetchHome } from '@/lib/dashboard/prefetch';
import HomeNext from './HomeNext';

/** The new Home (direction B from the Home board, 2026-12-15): the same prefetch as app/dashboard/page.tsx. */
export default async function DashboardNextPage() {
  const { state, welcome, indices } = await prefetchHome();
  return (
    <HydrationBoundary state={state}>
      <HomeNext initialWelcome={welcome} indices={indices} />
    </HydrationBoundary>
  );
}
