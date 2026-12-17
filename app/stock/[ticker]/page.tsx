/**
 * Stock page shell.
 *
 * The page itself is a client component (StockPageClient) — it has to be, since
 * nearly everything on it is interactive. What this server component adds is the
 * snapshot: price, statistics and earnings, fetched here and handed to the client
 * already resolved.
 *
 * Before this, the browser downloaded the page, hydrated (~950ms in production),
 * and only then asked for the snapshot, which took another 1.3-1.8s. Prices
 * appeared somewhere north of two seconds after the page did. Now they are in
 * the first render, and the client's useStockSnapshot finds them already in the
 * query cache instead of fetching.
 *
 * loading.tsx keeps this from costing anything visible: the shell streams
 * immediately while this waits on the snapshot.
 */

import { HydrationBoundary, QueryClient, dehydrate } from '@tanstack/react-query';
import { buildSnapshot, type StockSnapshot } from '@/lib/stock/snapshot';
import { slugToSymbol } from '@/lib/assets/asset-type';
import { getSectorPeers } from '@/lib/market-data/stock-directory';
import { SectorPeers } from '@/components/stock/SectorPeers';
import { StockGlance } from '@/components/stock/StockGlance';
import { getGlanceExtras } from '@/lib/stock/glance-extras';
import { getDisplayNames } from '@/lib/market-data/display-names';
import { getRequestLocale, getServerT } from '@/lib/i18n/server';
import { getTickerCoverage } from '@/lib/stock/subpage-data';
import { indexMemberships } from '@/lib/market-data/index-membership';
import { getIndexBadgeFacts } from '@/lib/market-data/index-events';
import { pairsFor, pairSlug } from '@/lib/compare/popular-pairs';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { peekWhyToday, whyTodaySessionDate } from '@/lib/ai/why-today';
import { WhyMovedSummary } from '@/components/stock/WhyMovedSummary';
import { getLastPrices } from '@/lib/market-data/last-price-cache';
import { BreadcrumbJsonLd, JsonLd } from '@/components/seo/JsonLd';
import StockPageClient from './StockPageClient';
import StockPageNext from './next/StockPageNext';

export default async function StockPage({
  params,
  requireSnapshot = false,
  next = false,
}: {
  params: Promise<{ ticker: string }>;
  /** Rethrow a snapshot that throws instead of rendering without it (the CDN-cached copy, app/cached-stock). */
  requireSnapshot?: boolean;
  /** The Paper and Night remake (./next, served at this address in the /next preview). Removed at the switch. */
  next?: boolean;
}) {
  const { ticker: rawTicker } = await params;
  // Must match the key useStockSnapshot builds on the client, which upper-cases
  // the route param before using it — a mismatch would silently prefetch into a
  // key nothing reads.
  const ticker = rawTicker.toUpperCase();

  const queryClient = new QueryClient();
  // Started now, awaited after the snapshot: neither waits on the other, and
  // a failure only costs the row, never the page.
  const peersPromise = getSectorPeers(ticker).catch(() => null);
  const namePromise = getDisplayNames([ticker]).then((m) => m.get(ticker)).catch(() => undefined);
  const localePromise = getRequestLocale();
  // Which subpages have something to show for this ticker; only those are linked.
  const coveragePromise = getTickerCoverage(ticker).catch(() => null);
  const indices = indexMemberships(ticker);
  // "Joined in the week of" and fund weight for the index badges' tooltips.
  const indexFactsPromise = indices.length > 0 ? getIndexBadgeFacts(ticker).catch(() => ({})) : Promise.resolve({});
  // Head-to-heads with their own indexable page (/tools/compare/aapl-vs-msft). Linked from
  // here, the most crawled pages on the site, so search engines find them.
  const pairs = pairsFor(ticker);
  const pairNamesPromise = pairs.length > 0 ? getDisplayNames(pairs.flat()).catch(() => new Map<string, string>()) : Promise.resolve(new Map<string, string>());
  // Health Score and company description for the glance: cache reads only.
  const extrasPromise = localePromise.then((l) => getGlanceExtras(ticker, l)).catch(() => null);
  // fetchQuery, not prefetchQuery: prefetchQuery swallows errors, so the
  // requireSnapshot rethrow below never fired and the CDN cached a copy with no
  // price for 30 minutes.
  try {
    const snap = await queryClient.fetchQuery({
      queryKey: ['stock-snapshot', ticker],
      queryFn: () => buildSnapshot(slugToSymbol(ticker)),
    });
    // No quote at all (refused by the credit budget and none kept in the last
    // week): render without the snapshot and let the client fetch it, rather
    // than throw. The throw was meant to keep a regeneration serving the last
    // good copy, but a regeneration almost always finds the week-old last
    // quote; what it really did was 500 every first render of a cold ticker
    // during a bot burst (14 real tickers, 2026-12-10 11:16 UTC), and an
    // uncached 500 re-renders and re-spends on every retry.
    if (requireSnapshot && !snap.quote && !snap.quoteConfirmedInvalid) queryClient.removeQueries({ queryKey: ['stock-snapshot', ticker] });
  } catch (err) {
    if (requireSnapshot) throw err;
    // A failed prefetch is not a failed page: the client hook will ask for it
    // itself, exactly as it did before this existed.
  }

  const [peers, name, locale, coverage, indexFacts, pairNames, extras] = await Promise.all([peersPromise, namePromise, localePromise, coveragePromise, indexFactsPromise, pairNamesPromise, extrasPromise]);
  const snapshot = queryClient.getQueryData<StockSnapshot>(['stock-snapshot', ticker]);
  const t = snapshot || coverage || pairs.length > 0 ? await getServerT(locale, `/stock/${ticker}`) : null;
  // Today's Why Today answer, if one is already cached (never generated here).
  // Signed-in readers get it in the price panel; in the CDN copy (app/cached-stock)
  // cookies() is empty, which is the signed-out case this is for.
  const signedIn = (await cookies()).getAll().some((c) => c.name.startsWith('sb-'));
  // The move a visitor sees: the live last price (pre- and after-hours included),
  // which is what the answer explains. The snapshot's quote is the regular
  // session, so before the open it still showed Friday's +0.8% while NVDA's
  // cached answer explained Monday's -2.3% pre-market fall, and read as stale.
  const movePct = signedIn ? undefined
    : (await getLastPrices([ticker]).catch(() => null))?.get(ticker)?.changePercent ?? snapshot?.quote?.changePercent;
  const why = !signedIn && t && movePct != null ? await peekWhyToday(ticker, movePct, locale).catch(() => null) : null;
  const Client = next ? StockPageNext : StockPageClient;

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <BreadcrumbJsonLd items={[{ name: 'Stocks', path: '/stocks' }, { name: name ? `${name} (${ticker})` : ticker, path: `/stock/${ticker}` }]} />
      {/* Which company this page is about, by name and ticker, for search and AI answer engines. */}
      {name && <JsonLd data={{ '@type': 'Corporation', name, tickerSymbol: ticker, ...(extras?.description ? { description: extras.description } : {}) }} />}
      {/* The name comes from the server so the heading is in the first HTML
          too: the header used to wait for a browser-side company fetch. */}
      <Client
        initialName={name}
        delisted={snapshot?.quoteConfirmedInvalid === true}
        indices={indices}
        indexFacts={indexFacts}
        subpages={coverage ? { dividends: coverage.dividends.has(ticker), congress: coverage.congress.has(ticker), funds: coverage.funds.has(ticker) } : undefined}
      />
      {(peers || t) && (
        // Lines up with the main column: lg:px-8 plus the 160px nav and 32px gap at xl.
        <div className={next ? 'sn-seo mx-auto max-w-[1104px] px-5 pb-16 sm:px-8' : 'mx-auto max-w-[1520px] px-4 pb-12 sm:px-6 lg:px-8 xl:pl-[224px]'}>
          {why && t && movePct != null && (
            <WhyMovedSummary name={name ?? ticker} text={why.text} changePct={movePct} sessionDate={whyTodaySessionDate(ticker)} locale={locale} t={t} />
          )}
          {snapshot && t && <StockGlance ticker={ticker} name={name ?? ticker} snapshot={snapshot} locale={locale} t={t} extras={extras} />}
          {/* The new page links these under "Go deeper", in its own first HTML. */}
          {!next && t && coverage && (coverage.dividends.has(ticker) || coverage.congress.has(ticker) || coverage.funds.has(ticker)) && (
            <section aria-labelledby="stock-more-heading" className="mt-12 border-t border-border/50 pt-8">
              <h2 id="stock-more-heading" className="text-lg font-semibold tracking-tight text-foreground">{t('stock:subpagesHeading', { name: name ?? ticker })}</h2>
              <ul className="mt-4 grid gap-2 sm:grid-cols-3">
                {[
                  { show: coverage.dividends.has(ticker), href: `/stock/${ticker}/dividends`, label: t('stock:subnavDividends'), desc: t('stock:subpagesDividendsDesc') },
                  { show: coverage.congress.has(ticker), href: `/stock/${ticker}/congress-trades`, label: t('stock:subnavCongress'), desc: t('stock:subpagesCongressDesc') },
                  { show: coverage.funds.has(ticker), href: `/stock/${ticker}/fund-holders`, label: t('stock:subnavFunds'), desc: t('stock:subpagesFundsDesc') },
                ].filter((l) => l.show).map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="block rounded-xl border bg-card/50 px-4 py-3 transition-colors hover:border-foreground/20 hover:bg-card">
                      <span className="block text-sm font-medium text-foreground">{l.label}</span>
                      <span className="block text-xs text-muted-foreground">{l.desc}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {t && pairs.length > 0 && (
            <section aria-labelledby="stock-compare-heading" className="mt-12 border-t border-border/50 pt-8">
              <h2 id="stock-compare-heading" className="text-lg font-semibold tracking-tight text-foreground">{t('stock:compareWithHeading', { name: name ?? ticker })}</h2>
              <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {pairs.map(([a, b]) => (
                  <li key={`${a}-${b}`}>
                    <Link href={`/tools/compare/${pairSlug(a, b)}`} className="block rounded-xl border bg-card/50 px-4 py-3 transition-colors hover:border-foreground/20 hover:bg-card">
                      <span className="block text-sm font-medium text-foreground">
                        {t('stock:compareWithPair', { a: pairNames.get(a) ?? a, b: pairNames.get(b) ?? b })}
                      </span>
                      <span className="block font-mono text-xs text-muted-foreground">{t('stock:compareWithTickers', { a, b })}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {peers && <SectorPeers sector={peers.sector} peers={peers.peers} />}
        </div>
      )}
    </HydrationBoundary>
  );
}
