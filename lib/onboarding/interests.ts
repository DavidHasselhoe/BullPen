/**
 * Onboarding's "What are you into?" chips and the pick-step lists they open.
 *
 * Hand-checked, hand-edited lists of well-known names, like STARTER_STOCKS and
 * the theme baskets: no model picks, no screen. Shown as "Popular in ..." and
 * never as "for you" or "recommended": a list of familiar names in an area the
 * person named is not a personal recommendation (MiFID II Art. 9; plan section
 * 5 of docs/research/learning-path-plan-2026-12-08.md). Funds come from the
 * core retail ETFs in lib/search/index-rank.ts.
 */
import type { StockPick } from './pending-onboarding';

export interface Interest {
  id: string;
  /** Chip text. */
  label: string;
  /** Heading over its list on the pick step. */
  listLabel: string;
  picks: StockPick[];
}

export const INTERESTS: Interest[] = [
  {
    id: 'tech',
    label: 'Tech and AI',
    listLabel: 'Popular in tech and AI',
    picks: [
      { ticker: 'NVDA', name: 'NVIDIA' },
      { ticker: 'MSFT', name: 'Microsoft' },
      { ticker: 'AAPL', name: 'Apple' },
      { ticker: 'GOOGL', name: 'Alphabet' },
      { ticker: 'AVGO', name: 'Broadcom' },
      { ticker: 'AMD', name: 'AMD' },
    ],
  },
  {
    id: 'brands',
    label: 'Brands I use',
    listLabel: 'Well-known brands',
    picks: [
      { ticker: 'AMZN', name: 'Amazon' },
      { ticker: 'NKE', name: 'Nike' },
      { ticker: 'SBUX', name: 'Starbucks' },
      { ticker: 'NFLX', name: 'Netflix' },
      { ticker: 'DIS', name: 'Disney' },
      { ticker: 'MCD', name: "McDonald's" },
    ],
  },
  {
    id: 'index_funds',
    label: 'Index funds and ETFs',
    listLabel: 'Popular index funds',
    picks: [
      { ticker: 'VOO', name: 'Vanguard S&P 500 ETF' },
      { ticker: 'VTI', name: 'Vanguard Total Stock Market ETF' },
      { ticker: 'QQQ', name: 'Invesco QQQ Trust' },
      { ticker: 'SCHD', name: 'Schwab U.S. Dividend Equity ETF' },
      { ticker: 'VT', name: 'Vanguard Total World Stock ETF' },
    ],
  },
  {
    id: 'dividends',
    label: 'Dividends',
    listLabel: 'Well-known dividend payers',
    picks: [
      { ticker: 'KO', name: 'Coca-Cola' },
      { ticker: 'JNJ', name: 'Johnson & Johnson' },
      { ticker: 'PG', name: 'Procter & Gamble' },
      { ticker: 'PEP', name: 'PepsiCo' },
      { ticker: 'O', name: 'Realty Income' },
      { ticker: 'XOM', name: 'Exxon Mobil' },
    ],
  },
  {
    id: 'healthcare',
    label: 'Healthcare',
    listLabel: 'Popular in healthcare',
    picks: [
      { ticker: 'LLY', name: 'Eli Lilly' },
      { ticker: 'UNH', name: 'UnitedHealth' },
      { ticker: 'JNJ', name: 'Johnson & Johnson' },
      { ticker: 'ABBV', name: 'AbbVie' },
      { ticker: 'ISRG', name: 'Intuitive Surgical' },
    ],
  },
  {
    id: 'banks',
    label: 'Banks and finance',
    listLabel: 'Popular in banks and finance',
    picks: [
      { ticker: 'JPM', name: 'JPMorgan Chase' },
      { ticker: 'V', name: 'Visa' },
      { ticker: 'MA', name: 'Mastercard' },
      { ticker: 'BAC', name: 'Bank of America' },
      { ticker: 'BRK.B', name: 'Berkshire Hathaway' },
    ],
  },
  {
    id: 'energy',
    label: 'Energy',
    listLabel: 'Popular in energy',
    picks: [
      { ticker: 'XOM', name: 'Exxon Mobil' },
      { ticker: 'CVX', name: 'Chevron' },
      { ticker: 'NEE', name: 'NextEra Energy' },
      { ticker: 'CEG', name: 'Constellation Energy' },
      { ticker: 'VST', name: 'Vistra' },
    ],
  },
];

export const INTEREST_BY_ID = new Map(INTERESTS.map((i) => [i.id, i]));

/** Known interest ids, deduped, in pick order. */
export function sanitizeInterests(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((v): v is string => typeof v === 'string' && INTEREST_BY_ID.has(v)))];
}
