import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDisplayNames } from '@/lib/market-data/display-names';
import { getRequestLocale, getServerT } from '@/lib/i18n/server';
import { THEME_DISPLAY_ORDER, THEME_BY_SLUG } from '@/lib/discover/theme-config';
import { ThemeDetailClient } from '@/components/discover/v2/ThemeDetailClient';

import { SITE_URL } from '@/lib/site';
const BASE_URL = SITE_URL;

export function generateStaticParams() {
  return THEME_DISPLAY_ORDER.map((theme) => ({ slug: theme.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const theme = THEME_BY_SLUG.get(slug);
  if (!theme) return {};

  return {
    title: theme.title,
    description: theme.description,
    alternates: { canonical: `${BASE_URL}/discover/ideas/${slug}` },
  };
}

export default async function ThemeIdeaPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const theme = THEME_BY_SLUG.get(slug);
  if (!theme) notFound();

  const [names, t] = await Promise.all([
    getDisplayNames(theme.tickers).catch(() => new Map<string, string>()),
    getRequestLocale().then((l) => getServerT(l, `/discover/ideas/${slug}`)),
  ]);

  return (
    <>
      <ThemeDetailClient slug={slug} />
      {/* The table above loads in the browser from /api/screener, which robots.txt
          blocks, so search engines saw a title and one paragraph. These links put
          the basket's companies in the first HTML and lead to their stock pages. */}
      <section aria-labelledby="idea-companies-heading" className="sp-page sp-idea mx-auto max-w-6xl px-4 pb-12">
        <h2 id="idea-companies-heading" className="sp-h text-sm font-medium text-foreground">
          {t('discover:ideasThemeCompaniesCount', { count: theme.tickers.length })}
        </h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {theme.tickers.map((ticker) => (
            <li key={ticker}>
              <Link
                href={`/stock/${ticker}`}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border/60 px-3 text-xs text-muted-foreground transition-colors hover:border-border hover:text-foreground"
              >
                {names.get(ticker) ?? ticker} <span className="font-mono">{ticker}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
