/**
 * The stock page for signed-out English visitors, served from Vercel's CDN.
 *
 * Never linked or visited directly: middleware.ts rewrites /stock/<ticker> here
 * for a GET with no Supabase session cookie whose locale resolves to English
 * (crawlers, first visits), and redirects any direct request back to
 * /stock/<ticker>. Everyone else still gets the per-request render at
 * app/stock/[ticker].
 *
 * Why it exists: the root layout reads headers() and cookies(), so every page
 * renders per request. A stock page is ~819KB uncompressed (the inlined
 * stylesheet alone is ~650KB, see next.config.ts inlineCss) and crawlers walk
 * ~600 of them; that traffic took the Hobby plan past its 10GB Fast Origin
 * Transfer quota on 2026-11-13. Here the page renders at most once per ticker
 * per REVALIDATE window and the CDN serves the rest.
 *
 * force-static makes headers()/cookies() return empty, which is exactly a
 * signed-out English request: the layout falls back to 'en' and no session.
 * It also leaves the layout unable to see the path, so the stock namespace it
 * would have preloaded is added here by NamespaceBundle.
 *
 * Prices in the cached HTML are up to 30 minutes old. The client refetches the
 * snapshot once it is stale and the live price stream takes over within
 * seconds, so what a visitor watches is current. 30 minutes, not 5 (2026-11-26):
 * each regeneration is an ~820KB ISR write plus a function run, and crawlers
 * re-requested hot tickers often enough to make ISR Writes a top Vercel line.
 */

import StockPage from '@/app/stock/[ticker]/page';
import StockNextLayout from '@/app/stock/[ticker]/next/layout';
import { NamespaceBundle } from '@/components/i18n/NamespaceBundle';
import stockEn from '@/lib/i18n/locales/en/stock.json';
import alertsEn from '@/lib/i18n/locales/en/alerts.json';
import watchlistEn from '@/lib/i18n/locales/en/watchlist.json';
import holdingsEn from '@/lib/i18n/locales/en/holdings.json';
import { NEW_LOOK_DEFAULT } from '@/lib/look';

export { generateMetadata } from '@/app/stock/[ticker]/layout';

export const dynamic = 'force-static';
export const revalidate = 1800;

/** Empty: nothing is built at deploy time (that would buy ~600 snapshots), every ticker renders on first visit. */
export function generateStaticParams() {
  return [];
}

export default function CachedStockPage({ params }: { params: Promise<{ ticker: string }> }) {
  const page = <StockPage params={params} requireSnapshot next={NEW_LOOK_DEFAULT} />;
  return (
    // The same namespaces namespacesForPath gives /stock: the header's Alert
    // and Watch buttons need 'alerts' and 'watchlist' on first paint.
    <NamespaceBundle locale="en" ns="stock" resources={stockEn}>
      <NamespaceBundle locale="en" ns="alerts" resources={alertsEn}>
        <NamespaceBundle locale="en" ns="watchlist" resources={watchlistEn}>
          {/* requireSnapshot: a snapshot that throws keeps a background regeneration
              serving the last good copy. One that comes back with no quote at all
              renders without it (the client fetches the price), not a 500. */}
          {/* The new page's ledger help buttons take their copy from 'holdings'. */}
          {NEW_LOOK_DEFAULT
            ? <NamespaceBundle locale="en" ns="holdings" resources={holdingsEn}><StockNextLayout>{page}</StockNextLayout></NamespaceBundle>
            : page}
        </NamespaceBundle>
      </NamespaceBundle>
    </NamespaceBundle>
  );
}
