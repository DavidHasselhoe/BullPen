import type { MetadataRoute } from 'next';
import { canonicalGlossaryTerms, glossarySlug } from '@/lib/finance/glossary';
import { createServerClient } from '@/lib/supabase/client';
import { SIGNIFICANT_TICKERS } from '@/lib/market-data/significant-tickers';
import { COMMODITIES, symbolToSlug } from '@/lib/assets/asset-type';
import { SITE_URL } from '@/lib/site';
import { POPULAR_PAIRS, pairSlug } from '@/lib/compare/popular-pairs';
import { getSignificantSubpageCoverage, MIN_CONGRESS_TRADES, MIN_FUND_HOLDERS } from '@/lib/stock/subpage-data';
import { loadCongressMembers, MIN_MEMBER_TRADES } from '@/lib/congress/member-data';
import { loadFundSummaries } from '@/lib/institutions/fund-summaries';
import { THEME_DISPLAY_ORDER } from '@/lib/discover/theme-config';
import { SECTOR_PAGE_KEYS } from '@/lib/market-data/stock-directory';
import { listPublicLessonPaths } from '@/lib/academy/public-course';
import changelog from '@/content/changelog.json';
import { YEAR_LIVE } from '@/lib/year/year-story';

/**
 * Served at /sitemap.xml.
 *
 * Lists the public, indexable marketing/content pages only — mirrors the
 * intent already documented in app/robots.ts (landing, academy, discover,
 * plus the standalone marketing/legal pages). Auth-gated or personal app
 * routes (dashboard, holdings, watchlist, login, register, etc.) are
 * intentionally excluded: they require a session and aren't unique
 * indexable content for an anonymous searcher.
 */
// Rebuilt daily. As a build-time static file, a new weekly pick only reached
// the sitemap on the next deploy (found 2026-09-28: live stopped at 09-21).
export const revalidate = 86400;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const BASE_URL = SITE_URL;

  // One entry per published pick: real, permanent content (the thesis and its
  // result never change after publication). Read first: the newest date is
  // also /picks' lastModified.
  const supabase = createServerClient();
  const { data: pickRows } = await supabase
    .from('ai_stock_picks')
    .select('pick_date')
    .order('pick_date', { ascending: false });
  const pickDates = (pickRows ?? []).map((row) => (row as { pick_date: string }).pick_date);

  const routes: { path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency']; lastModified?: string }[] = [
    { path: '/', priority: 1.0, changeFrequency: 'daily' },
    { path: '/upgrade', priority: 0.9, changeFrequency: 'monthly' },
    { path: '/academy', priority: 0.8, changeFrequency: 'weekly' },
    { path: '/discover', priority: 0.8, changeFrequency: 'daily' },
    // Bull's Weekly Pick track record — public (see app/api/picks/*), and the
    // whole point of a track record is that it's checkable without signing up.
    { path: '/picks', priority: 0.7, changeFrequency: 'weekly', lastModified: pickDates[0] },
    { path: '/about', priority: 0.6, changeFrequency: 'monthly' },
    // One comparison page, a test (12-17). No other 'BullPen vs X' pages unless it earns it.
    { path: '/alternatives/simply-wall-st', priority: 0.5, changeFrequency: 'monthly' },
    { path: '/help', priority: 0.6, changeFrequency: 'monthly' },
    { path: '/glossary', priority: 0.6, changeFrequency: 'monthly' },
    { path: '/stocks', priority: 0.7, changeFrequency: 'weekly' },
    ...(YEAR_LIVE ? [{ path: '/2026', priority: 0.6, changeFrequency: 'daily' as const }] : []),
    ...SECTOR_PAGE_KEYS.map((key) => ({ path: `/stocks/${key}`, priority: 0.6, changeFrequency: 'daily' as const })),
    // Spot commodities, the only /asset pages robots.ts lets crawlers in.
    ...COMMODITIES.map((c) => ({ path: `/asset/${symbolToSlug(c.ticker)}`, priority: 0.6, changeFrequency: 'daily' as const })),
    { path: '/discover/indexes/sp500', priority: 0.7, changeFrequency: 'weekly' },
    { path: '/discover/indexes/nasdaq100', priority: 0.7, changeFrequency: 'weekly' },
    { path: '/discover/indexes/dow30', priority: 0.6, changeFrequency: 'weekly' },
    { path: '/tools/economy', priority: 0.6, changeFrequency: 'weekly' },
    // The tools people search for by name ("dividend calculator", "S&P 500 heatmap").
    // Ask Bull, alerts, If You Bought Here and the portfolio builder are app
    // screens for signed-in use, and Market Mood is a single gauge: left out.
    { path: '/tools', priority: 0.6, changeFrequency: 'monthly' },
    ...['screener', 'dividend', 'heatmap', 'calendar'].map((slug) => ({ path: `/tools/${slug}`, priority: 0.5, changeFrequency: 'weekly' as const })),
    // Investing Ideas baskets: a curated company list each, linked on the server.
    ...THEME_DISPLAY_ORDER.map((theme) => ({ path: `/discover/ideas/${theme.slug}`, priority: 0.5, changeFrequency: 'monthly' as const })),
    ...['fed-rate', 'cpi', 'jobs', 'pce', 'gdp', 'jobless-claims'].map((slug) => ({ path: `/tools/economy/${slug}`, priority: 0.6, changeFrequency: 'weekly' as const })),
    // Curated head-to-heads, server-rendered from cache only (app/tools/compare/[pair]).
    ...POPULAR_PAIRS.map(([a, b]) => ({ path: `/tools/compare/${pairSlug(a, b)}`, priority: 0.5, changeFrequency: 'weekly' as const })),
    { path: '/changelog', priority: 0.5, changeFrequency: 'weekly', lastModified: changelog[0]?.date },
    { path: '/roadmap', priority: 0.5, changeFrequency: 'weekly' },
    { path: '/contact', priority: 0.5, changeFrequency: 'yearly' },
    { path: '/privacy', priority: 0.3, changeFrequency: 'yearly' },
    { path: '/disclosures', priority: 0.3, changeFrequency: 'yearly' },
    { path: '/security', priority: 0.3, changeFrequency: 'yearly' },
    { path: '/dmca', priority: 0.3, changeFrequency: 'yearly' },
  ];

  // lastModified only where a real date is known (newest pick, changelog
  // entry, 13F filing). It was once new Date() on every URL, and Google
  // ignores a lastmod that is always today; pages whose numbers move daily
  // (stocks, compare) carry none rather than a made-up one.
  const staticEntries = routes.map((route) => ({
    url: `${BASE_URL}${route.path}`,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
    ...(route.lastModified ? { lastModified: route.lastModified } : {}),
  }));

  // One entry per canonical glossary term (definition aliases are excluded —
  // see canonicalGlossaryTerms()) — real, static, zero-API-cost content, so
  // it's safe to fully index unlike /stock and /asset (see robots.ts).
  const glossaryEntries = canonicalGlossaryTerms().map((term) => ({
    url: `${BASE_URL}/glossary/${glossarySlug(term)}`,
    changeFrequency: 'yearly' as const,
    priority: 0.4,
  }));

  const pickEntries = pickDates.map((date) => ({
    url: `${BASE_URL}/picks/${date}`,
    changeFrequency: 'weekly' as const,
    priority: 0.5,
  }));

  // The curated crawl-allow set from robots.ts (S&P 500 + Nasdaq 100) —
  // everything else under /stock/ stays both disallowed and un-sitemapped.
  // Live price data, so 'daily' and a moderate priority (below the static
  // content pages above, which change far less often but matter more).
  const stockEntries = [...SIGNIFICANT_TICKERS].map((ticker) => ({
    url: `${BASE_URL}/stock/${ticker}`,
    changeFrequency: 'daily' as const,
    priority: 0.6,
  }));

  // Stock subpages, only where there is enough to show. A page with one or
  // two rows is still linked from its stock page, just not offered here: on
  // 2026-10-15 Search Console had 155 subpages "crawled, not indexed", and a
  // sitemap of thin pages spends the crawl a young domain gets on them.
  const coverage = await getSignificantSubpageCoverage().catch(() => null);
  const subpageEntries = coverage
    ? [...SIGNIFICANT_TICKERS].flatMap((ticker) => [
        ...(coverage.dividends.has(ticker) ? [`/stock/${ticker}/dividends`] : []),
        ...((coverage.congress.get(ticker) ?? 0) >= MIN_CONGRESS_TRADES ? [`/stock/${ticker}/congress-trades`] : []),
        ...((coverage.funds.get(ticker) ?? 0) >= MIN_FUND_HOLDERS ? [`/stock/${ticker}/fund-holders`] : []),
      ]).map((path) => ({
        url: `${BASE_URL}${path}`,
        changeFrequency: 'weekly' as const,
        priority: 0.5,
      }))
    : [];

  // Washington Trading and 13F pages: searched by name ("Pelosi stock trades",
  // "Berkshire 13F"). Members below MIN_MEMBER_TRADES render noindex, so they
  // are left out here on the same count; funds only once a filing is parsed.
  const [members, funds, academyPaths] = await Promise.all([
    loadCongressMembers().catch(() => []),
    loadFundSummaries().catch(() => []),
    // Free courses and their text lessons, readable signed out since 2026-11-30.
    listPublicLessonPaths().catch(() => []),
  ]);
  const academyEntries = academyPaths.map((path) => ({ url: `${BASE_URL}${path}`, changeFrequency: 'monthly' as const, priority: 0.5 }));
  // A fund page changes when a new 13F is parsed, so its filing date is a real
  // lastmod. A member's newest trade date is not (trades are disclosed weeks
  // later), so politician pages carry none.
  const filedDates = funds.map((f) => f.lastFiledDate).filter((d): d is string => !!d).sort();
  const discoverEntries: Array<{ path: string; lastModified?: string }> = [
    { path: '/discover/politicians' },
    { path: '/discover/institutions', lastModified: filedDates.at(-1) },
    ...members.filter((m) => m.tradeCount >= MIN_MEMBER_TRADES).map((m) => ({ path: `/discover/politicians/${m.slug}` })),
    ...funds.filter((f) => f.lastFiledDate).map((f) => ({ path: `/discover/institutions/${f.slug}`, lastModified: f.lastFiledDate! })),
  ];
  const discoverSitemap = discoverEntries.map(({ path, lastModified }) => ({
    url: `${BASE_URL}${path}`,
    changeFrequency: 'weekly' as const,
    priority: 0.6,
    ...(lastModified ? { lastModified } : {}),
  }));

  return [...staticEntries, ...glossaryEntries, ...pickEntries, ...stockEntries, ...subpageEntries, ...discoverSitemap, ...academyEntries];
}
