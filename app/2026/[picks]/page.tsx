import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { YearDeck } from '@/components/year/YearDeck';
import { getYearStory } from '@/lib/year/year-data';
import { parsePicks, picksSlug, YEAR_OPEN } from '@/lib/year/year-story';

type Props = { params: Promise<{ picks: string }> };

async function load(props: Props) {
  if (!YEAR_OPEN) notFound();
  const tickers = parsePicks(decodeURIComponent((await props.params).picks));
  const story = tickers && (await getYearStory(tickers.join(',')));
  return story ? { story, slug: picksSlug(tickers!) } : null;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const hit = await load(props);
  if (!hit) return {};
  const names = hit.story.companies.map((c) => c.name).join(', ');
  const title = '2026 in stocks';
  const description = `How the year went for ${names}.`;
  const images = [{ url: `/api/og/year/${hit.slug}`, width: 1200, height: 630, alt: `${title}: ${names}` }];
  return {
    title,
    description,
    alternates: { canonical: `/2026/${hit.slug}` },
    // Thousands of possible combinations, all thin. Not blocked in robots.txt: social sites must read the picture tag.
    robots: { index: false, follow: true },
    openGraph: { title, description, url: `/2026/${hit.slug}`, images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

export default async function YearPicksPage(props: Props) {
  const hit = await load(props);
  if (!hit) redirect('/2026');
  return <YearDeck story={hit.story} />;
}
