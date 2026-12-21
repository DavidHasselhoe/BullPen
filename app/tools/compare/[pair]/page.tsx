import type { Metadata } from 'next';
import type { TFunction } from 'i18next';
import { BreadcrumbJsonLd } from '@/components/seo/JsonLd';
import { loadPair, pairForPage, resolvePair } from '@/lib/compare/pair-page';
import { buildVerdict } from '@/lib/compare/verdict';
import { relatedPairs } from '@/lib/compare/popular-pairs';
import { getRequestLocale, getServerT } from '@/lib/i18n/server';
import { ToolPage, ToolBackLink } from '@/components/tools/ToolHeader';
import { CompareResults } from '@/components/tools/compare/CompareResults';

/**
 * /tools/compare/aapl-vs-msft: a head-to-head rendered on the server, so the
 * verdict and the numbers are in the HTML Google reads, under a title people
 * search ("Apple vs Microsoft"). The interactive tool's ?tickers= URLs all
 * canonicalise to the empty picker and can never rank.
 *
 * Cost: cache only (fetchCompareCompany's cacheOnly), so a crawl never spends
 * TwelveData credits. Only S&P 500 / Nasdaq 100 tickers get a page, because
 * the nightly cron keeps their statements warm; anything else, or a pair with
 * nothing cached, goes to the live tool instead of rendering a thin page.
 * Curated pairs (lib/compare/popular-pairs.ts) are indexed and in the sitemap;
 * any other pair renders for people but is noindex.
 */
type Props = { params: Promise<{ pair: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { pair } = await params;
  const r = resolvePair(pair);
  if (!r) return {};
  const companies = await loadPair(r.a, r.b);
  if (!companies) return {};
  const serverT = await getServerT(await getRequestLocale(), `/tools/compare/${r.canonical}`);
  // buildVerdict uses bare 'tools' keys; the server t defaults to 'common'.
  const t = ((key: string, opts?: Record<string, unknown>) => serverT(key, { ns: 'tools', ...opts })) as unknown as TFunction;
  const [ca, cb] = companies;
  // The description is the first two verdict lines, so every page says something only it can say.
  const facts = buildVerdict(companies, t)
    .slice(0, 2)
    .map((row) => `${row.headline}.`)
    .join(' ');
  return {
    title: t('comparePairMetaTitle', { a: ca.name, b: cb.name, ta: ca.ticker, tb: cb.ticker }),
    description: t('comparePairMetaDescription', { a: ca.name, b: cb.name, facts }),
    alternates: { canonical: `/tools/compare/${r.canonical}` },
    ...(r.curated ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function ComparePairPage({ params }: Props) {
  const { pair } = await params;
  const { a, b, canonical, companies } = await pairForPage(pair);

  return (
    <ToolPage width="wide">
      <BreadcrumbJsonLd items={[{ name: 'Compare stocks', path: '/tools/compare' }, { name: `${companies[0].name} vs ${companies[1].name}`, path: `/tools/compare/${canonical}` }]} />
      <ToolBackLink />
      <CompareResults companies={companies} related={relatedPairs(a, b)} />
    </ToolPage>
  );
}
