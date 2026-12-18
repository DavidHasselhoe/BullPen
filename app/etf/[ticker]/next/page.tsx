/**
 * The ETF page in Paper and Night (direction A from the ETF board,
 * https://claude.ai/artifact/W83qB75Peg2iFNQoUdDq1P): the stock page's top,
 * with what the fund holds. Served at /etf/[ticker] in the /next preview.
 *
 * As the stock page, the price and the fund's holdings come in the first
 * render (no wait after hydration), with the JSON-LD that says which fund
 * this is and its facts as text under the page. The old client-only page had none of it.
 */

import { cookies } from 'next/headers';
import { HydrationBoundary, QueryClient, dehydrate } from '@tanstack/react-query';
import { BreadcrumbJsonLd, JsonLd } from '@/components/seo/JsonLd';
import { slugToSymbol } from '@/lib/assets/asset-type';
import { getFundInside } from '@/lib/etf/fund-inside';
import { secFundName } from '@/lib/etf/fund-name';
import { getRequestLocale, getServerT } from '@/lib/i18n/server';
import { getDisplayNames } from '@/lib/market-data/display-names';
import { buildSnapshot } from '@/lib/stock/snapshot';
import { runCacheOnly } from '@/lib/twelvedata/twelvedata-client';
import { getTickerCoverage } from '@/lib/stock/subpage-data';
import EtfPageNext from './EtfPageNext';
import { EtfSeo } from './EtfSeo';

export default async function EtfNextPage({ params }: { params: Promise<{ ticker: string }> }) {
  const ticker = (await params).ticker.toUpperCase();
  const queryClient = new QueryClient();
  // Signed out (a crawler, robots.ts lets them in on the known funds): cache-only, as
  // /api/stock serves a guest, so a cold fund costs one quote credit, not 51.
  const signedIn = (await cookies()).getAll().some((c) => c.name.startsWith('sb-'));
  const snapshot = () => buildSnapshot(slugToSymbol(ticker));
  // Same keys the client reads, so neither is fetched again after hydration. A failure only costs the prefetch.
  const [inside, name, coverage, locale] = await Promise.all([
    queryClient.fetchQuery({ queryKey: ['etf-inside', ticker], queryFn: () => getFundInside(ticker) }).catch(() => null),
    getDisplayNames([ticker]).then((m) => m.get(ticker)).catch(() => undefined),
    getTickerCoverage(ticker).catch(() => null),
    getRequestLocale(),
    queryClient.prefetchQuery({ queryKey: ['stock-snapshot', ticker], queryFn: () => (signedIn ? snapshot() : runCacheOnly(snapshot)) }),
  ]);
  // The market-data name ("Vanguard S&P 500 ETF") over the SEC series name, which is the whole fund for Vanguard.
  const fundName = name ?? (inside ? secFundName(inside.fundName) : undefined);
  const [t, th] = inside ? await Promise.all([getServerT(locale, `/etf/${ticker}`), getServerT(locale, '/holdings')]) : [null, null];

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <BreadcrumbJsonLd items={[{ name: 'Discover', path: '/discover' }, { name: fundName ? `${fundName} (${ticker})` : ticker, path: `/etf/${ticker}` }]} />
      {fundName && (
        <JsonLd
          data={{
            '@type': 'InvestmentFund',
            name: fundName,
            tickerSymbol: ticker,
            ...(inside?.fee != null ? { feesAndCommissionsSpecification: `Yearly fee ${inside.fee}% of the amount invested` } : {}),
          }}
        />
      )}
      <EtfPageNext initialName={name} dividends={coverage?.dividends.has(ticker) ?? false} />
      {inside && t && th && (
        <div className="sn-seo mx-auto max-w-[1104px] px-5 pb-16 sm:px-8">
          <EtfSeo ticker={ticker} name={fundName ?? ticker} inside={inside} locale={locale} t={t} th={th} />
        </div>
      )}
    </HydrationBoundary>
  );
}
