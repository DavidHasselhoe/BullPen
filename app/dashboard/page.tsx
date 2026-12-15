/**
 * Dashboard shell.
 *
 * The dashboard itself stays a client component: it is almost entirely
 * interactive, per-user and live. This server component adds what is needed
 * above the fold (lib/dashboard/prefetch.ts says what and why).
 *
 * loading.tsx streams the shell so this never costs a blank screen.
 */

import { HydrationBoundary } from '@tanstack/react-query';
import { prefetchHome } from '@/lib/dashboard/prefetch';
import DashboardClient from './DashboardClient';

export default async function DashboardPage() {
  const { state, welcome, indices } = await prefetchHome();
  return (
    <HydrationBoundary state={state}>
      <DashboardClient initialWelcome={welcome} indices={indices} />
    </HydrationBoundary>
  );
}
