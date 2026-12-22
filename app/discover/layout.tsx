import type { Metadata } from 'next';
import '@/components/discover-next/subpages.css';

// DiscoverPage (./page.tsx) is a client component, so metadata has to live
// here — Next.js only reads `export const metadata` from server components.
export const metadata: Metadata = {
  // A plain string would stop the root "%s | BullPen" template for every page
  // under /discover, which is why some of them hardcoded the suffix and others
  // (index lists, Investing Ideas) shipped without the brand. The default is
  // bare: the root template still applies to it.
  title: { default: 'Discover', template: '%s | BullPen' },
  description: 'Browse trending stocks, top movers, and new opportunities across the market.',
  alternates: { canonical: '/discover' },
};

export default function DiscoverLayout({ children }: { children: React.ReactNode }) {
  return children;
}
