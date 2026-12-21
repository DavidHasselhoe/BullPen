import { BreadcrumbJsonLd } from '@/components/seo/JsonLd';
import { CompareResultsNext } from '@/components/tools-next/compare/CompareResultsNext';
import { pairForPage } from '@/lib/compare/pair-page';
import { relatedPairs } from '@/lib/compare/popular-pairs';
import { getDisplayNames } from '@/lib/market-data/display-names';

/** Same title, description and canonical as the old page. */
export { generateMetadata } from '../page';

export default async function ComparePairNextPage({ params }: { params: Promise<{ pair: string }> }) {
  const { a, b, canonical, companies } = await pairForPage((await params).pair);
  const pairs = relatedPairs(a, b);
  const names = await getDisplayNames(pairs.flat()).catch(() => new Map<string, string>());
  const title = `${companies[0].name} vs ${companies[1].name}`;
  return (
    <>
      <BreadcrumbJsonLd items={[{ name: 'Compare stocks', path: '/tools/compare' }, { name: title, path: `/tools/compare/${canonical}` }]} />
      <CompareResultsNext companies={companies} related={pairs.map((p) => p.map((ticker) => ({ ticker, name: names.get(ticker) ?? ticker })))} />
    </>
  );
}
