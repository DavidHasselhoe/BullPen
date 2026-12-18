import type { MetadataRoute } from 'next';
import { SIGNIFICANT_TICKERS } from '@/lib/market-data/significant-tickers';
import { COMMODITIES, KNOWN_ETF_TICKERS, symbolToSlug } from '@/lib/assets/asset-type';

import { SITE_URL } from '@/lib/site';
/**
 * Served at /robots.txt.
 *
 * Strategy: let crawlers index the cheap, high-value marketing + content pages
 * (landing, academy, discover) for organic search reach, but keep them out of:
 *   - /api/           — internal endpoints; no reason for a crawler to hit them
 *   - /stock, /asset, — per-ticker pages whose render triggers credit-costing
 *     /etf              TwelveData fetches, with no natural cap on how many
 *                        obscure symbols a crawler could discover
 *   - /tools/deep-dive — auth-gated + AI-cost; nothing to index
 *   - /admin          — internal/sensitive
 *
 * Exception #1: /api/instagram/render/ must stay crawlable — it's the image_url
 * Meta's own Instagram Graph API servers fetch when publishing a carousel
 * (see app/api/instagram/render/[postId]/[slideIndex]/route.tsx), and a
 * blanket /api/ disallow blocked that fetch outright (found via a live
 * publish attempt failing with "Only photo or video can be accepted as media
 * type" — Meta's fetcher respects robots.txt same as any other crawler). The
 * more specific allow below wins over the broader /api/ disallow per the
 * standard longest-match-wins robots.txt precedence rule.
 *
 * Exception #2: SIGNIFICANT_TICKERS (S&P 500 + Nasdaq 100, lib/market-data/
 * significant-tickers.ts) are individually allow-listed under /stock/. These
 * are exactly the set app/api/cron/prefetch-market-data already refreshes
 * daily at 05:00 UTC regardless of crawler activity, so a crawl of this set
 * hits warm cache almost every time — near-zero incremental TwelveData cost —
 * while tryReserveOrganicCredits (lib/twelvedata/credit-budget.ts) still caps
 * any burst against the shared per-minute credit budget as a backstop. Every
 * ticker OUTSIDE this curated set stays genuinely blocked: those are cold
 * (uncached) fetches with no bound on how many a crawler could discover.
 * $ anchors each entry to the exact bare URL (no query string) so this can't
 * be used to crawl-allow an arbitrary query-stringed variant of the page.
 *
 * Exception #3: the fixed KNOWN_ETF_TICKERS list (lib/assets/asset-type.ts, ~200
 * funds, every peer in lib/etf/peers.ts included) is allowed under /etf/. A crawler
 * is a guest, so the snapshot skips the expensive endpoints and a visit costs about
 * one quote credit; the holdings come from free SEC filings. Other /etf/ tickers
 * stay blocked for the same open-ended-cost reason as /stock/.
 *
 * Note: robots.txt only steers well-behaved crawlers (Google/Bing/Meta).
 * Abuse protection lives in auth + rate limiting + caching, not here.
 */
export default function robots(): MetadataRoute.Robots {
  // The stock page itself ($: no query-string variants), and its subpages
  // (/dividends, /congress-trades, /fund-holders). A subpage with nothing to
  // show marks itself noindex, so the prefix does not open empty pages.
  const allowedStockPaths = [...SIGNIFICANT_TICKERS].flatMap((ticker) => [`/stock/${ticker}$`, `/stock/${ticker}/`]);
  // The six spot commodities: a fixed set, so no open-ended crawl cost, and
  // "gold price" is a search people make daily. Crypto and forex pairs stay out.
  // The fund page and its subpages, as for stocks above.
  const allowedEtfPaths = [...KNOWN_ETF_TICKERS].flatMap((ticker) => [`/etf/${ticker}$`, `/etf/${ticker}/`]);
  const allowedCommodityPaths = COMMODITIES.map((c) => `/asset/${symbolToSlug(c.ticker)}$`);

  return {
    rules: {
      userAgent: '*',
      // /api/og/: the pictures social sites fetch for a shared link, blocked like Exception #1 was.
      allow: ['/', '/api/instagram/render/', '/api/og/', ...allowedStockPaths, ...allowedEtfPaths, ...allowedCommodityPaths],
      // /users: member profiles carry real names. Opt-in visibility (lib/social/visibility.ts)
      // decides who can see them in the app; it is not consent to be indexed.
      // /login?, /register?: every stock subpage links /register?redirect=<page>, and the two
      // cross-link, so crawlers met two sign-in URLs per subpage (Search Console 11-05:
      // 60 "duplicate without canonical", all of them these) and spent crawl on them.
      // The bare paths stay crawlable and carry noindex instead: bullpen.no/robots.txt
      // redirects here, and a redirected robots.txt applies to the old host too, so blocking
      // bare /login froze bullpen.no/login in Google as the brand result (2026-11-27).
      disallow: ['/api/', '/stock/', '/asset/', '/etf/', '/tools/deep-dive/', '/admin/', '/users', '/invite/', '/lists/', '/login?', '/register?'],
    },
    host: SITE_URL,
    // Search Console reported "no referring sitemap" for /stock/TXN although
    // it's listed there; say where the sitemap is instead of relying on the
    // Search Console submission alone.
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
