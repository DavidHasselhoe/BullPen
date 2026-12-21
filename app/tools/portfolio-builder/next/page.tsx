import { Suspense } from 'react';
import { PortfolioBuilderNext } from '@/components/tools-next/portfolio-builder/PortfolioBuilderNext';

// The old page keeps these on the page, not in a layout, so they are repeated here.
export const metadata = {
  title: 'Portfolio Builder',
  description: 'Type an investment thesis. Get a high-conviction thematic portfolio.',
};
// ?id= opens one build from its notification, so the page reads useSearchParams and sits behind a Suspense boundary.
export const dynamic = 'force-dynamic';

export default function PortfolioBuilderNextPage() {
  return (
    <Suspense>
      <PortfolioBuilderNext />
    </Suspense>
  );
}
