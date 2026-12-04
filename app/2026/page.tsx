import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { YearDeck } from '@/components/year/YearDeck';
import { YearPicker } from '@/components/year/YearPicker';
import { getMyYear } from '@/lib/year/my-year';
import { getYearCompanies } from '@/lib/year/year-data';
import { YEAR_OPEN } from '@/lib/year/year-story';

export const metadata: Metadata = {
  title: 'Your 2026 in stocks',
  description:
    'See how your stocks did in 2026: the best one, the biggest comeback, and how many beat the market.',
  alternates: { canonical: '/2026' },
};

/** Signed in: straight into their own slides. Signed out, no stocks yet, or ?pick: choose companies. */
export default async function YearPage({ searchParams }: { searchParams?: Promise<{ pick?: string }> }) {
  if (!YEAR_OPEN) notFound();
  // The CDN copy (app/cached-page) passes no searchParams.
  const my = (await searchParams)?.pick ? null : await getMyYear();
  if (my) return <YearDeck story={my.story} mine={my.mine} />;
  return <YearPicker companies={await getYearCompanies()} />;
}
