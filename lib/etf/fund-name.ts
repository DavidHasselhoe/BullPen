import type { FundHolding } from '@/lib/etf/fund-inside';
import { displayCompanyName } from '@/lib/market-data/company-name';

/** A fund's SEC series name, readable: "Invesco QQQ Trust, Series 1" -> "Invesco QQQ Trust", "VANGUARD 500 INDEX FUND" -> "Vanguard 500 Index Fund". */
export function secFundName(raw: string): string {
  const name = raw.replace(/,?\s+Series\s+\d+$/i, '').replace(/\(R\)/g, '').replace(/\s{2,}/g, ' ').trim();
  return name === name.toUpperCase() ? name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : name;
}

/** A holding's readable name: the SEC's "NVIDIA Corp" and "Goldman Sachs Group Inc/The" as "NVIDIA" and "Goldman Sachs". Other assets (cash, swaps) as filed. */
export function holdingName(h: Pick<FundHolding, 'name' | 'kind' | 'tickers'>): string {
  return h.kind === 'other' ? h.name : displayCompanyName(h.name.replace(/\/The$/i, ''), h.tickers[0]);
}
