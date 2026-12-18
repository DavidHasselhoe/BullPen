/**
 * The ETF page in Paper and Night (direction A from the ETF board,
 * https://claude.ai/artifact/W83qB75Peg2iFNQoUdDq1P): the stock page's top,
 * with what the fund holds. Served at /etf/[ticker] in the /next preview.
 *
 * As the stock page, the price and the fund's holdings come in the first
 * render (no wait after hydration), with the JSON-LD that says which fund
 * this is. The old client-only page had neither.
 */

import { HydrationBoundary, QueryClient, dehydrate } from '@tanstack/react-query';
import { BreadcrumbJsonLd, JsonLd } from '@/components/seo/JsonLd';
import { slugToSymbol } from '@/lib/assets/asset-type';
import { getFundInside } from '@/lib/etf/fund-inside';
import { secFundName } from '@/lib/etf/fund-name';
import { getDisplayNames } from '@/lib/market-data/display-names';
import { buildSnapshot } from '@/lib/stock/snapshot';
import EtfPageNext from './EtfPageNext';

export default async function EtfNextPage({ params }: { params: Promise<{ ticker: string }> }) {
  const ticker = (await params).ticker.toUpperCase();
  const queryClient = new QueryClient();
  // Same keys the client reads, so neither is fetched again after hydration. A failure only costs the prefetch.
  const [inside, name] = await Promise.all([
    queryClient.fetchQuery({ queryKey: ['etf-inside', ticker], queryFn: () => getFundInside(ticker) }).catch(() => null),
    getDisplayNames([ticker]).then((m) => m.get(ticker)).catch(() => undefined),
    queryClient.prefetchQuery({ queryKey: ['stock-snapshot', ticker], queryFn: () => buildSnapshot(slugToSymbol(ticker)) }),
  ]);
  // The market-data name ("Vanguard S&P 500 ETF") over the SEC series name, which is the whole fund for Vanguard.
  const fundName = name ?? (inside ? secFundName(inside.fundName) : undefined);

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
      <EtfPageNext initialName={name} />
    </HydrationBoundary>
  );
}
