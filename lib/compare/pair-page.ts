import { cache } from 'react';
import { notFound, permanentRedirect, redirect } from 'next/navigation';
import { SIGNIFICANT_TICKERS } from '@/lib/market-data/significant-tickers';
import { fetchCompareCompany } from './fetch-compare-company';
import { curatedOrder, pairSlug, parsePairSlug } from './popular-pairs';

/** Both companies from cache, or null. A crawl never spends TwelveData credits. */
export const loadPair = cache(async (a: string, b: string) => {
  const [ca, cb] = await Promise.all([
    fetchCompareCompany(a, { cacheOnly: true }).catch(() => null),
    fetchCompareCompany(b, { cacheOnly: true }).catch(() => null),
  ]);
  return ca && cb ? [ca, cb] : null;
});

export function resolvePair(slug: string) {
  const parsed = parsePairSlug(slug);
  if (!parsed) return null;
  const curated = curatedOrder(parsed[0], parsed[1]);
  const [a, b] = curated ?? parsed;
  return { a, b, curated: !!curated, canonical: pairSlug(a, b) };
}

/** The pair a page shows. Anything it can't show is sent on: one URL per pair, and the live tool for the rest. */
export async function pairForPage(slug: string) {
  const r = resolvePair(slug);
  if (!r) notFound();
  // One URL per pair: lower case, in the curated order.
  if (decodeURIComponent(slug) !== r.canonical) permanentRedirect(`/tools/compare/${r.canonical}`);
  if (!SIGNIFICANT_TICKERS.has(r.a) || !SIGNIFICANT_TICKERS.has(r.b)) redirect(`/tools/compare?tickers=${r.a},${r.b}`);
  const companies = await loadPair(r.a, r.b);
  if (!companies) redirect(`/tools/compare?tickers=${r.a},${r.b}`);
  return { ...r, companies };
}
