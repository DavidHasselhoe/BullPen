import { CompareToolNext } from '@/components/tools-next/compare/CompareToolNext';
import { getDisplayNames } from '@/lib/market-data/display-names';

export default async function CompareNextPage({ searchParams }: { searchParams: Promise<{ tickers?: string | string[] }> }) {
  const asked = String((await searchParams).tickers ?? '').toUpperCase().split(',').map((x) => x.trim());
  // Up to five different companies, as the picker allows.
  const tickers = [...new Set(asked.filter((x) => /^[A-Z0-9./\-]{1,15}$/.test(x)))].slice(0, 5);
  const names = await getDisplayNames(tickers).catch(() => new Map<string, string>());
  return <CompareToolNext picked={tickers.map((ticker) => ({ ticker, name: names.get(ticker) ?? ticker }))} />;
}
