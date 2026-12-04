import { SIGNIFICANT_TICKERS } from '@/lib/market-data/significant-tickers';

/**
 * What daily_closes keeps and /2026 can show: the S&P 500 and Nasdaq 100, plus
 * US-listed stocks and funds outside both that people here follow. A new name
 * needs scripts/backfill-daily-closes.ts --only=... once for its start of year.
 * A Set, because an extra can join an index later and a repeated ticker fails
 * the whole daily_closes upsert.
 */
export const YEAR_TICKERS: string[] = [...new Set([
  ...SIGNIFICANT_TICKERS,
  'AAMI', 'CCJ', 'CGNX', 'LB', 'LGND', 'OKLO', 'SII', 'SIMO', 'SMR', 'TLN', 'TSM', 'WPM',
  'QQQ', 'SPY', 'VOO', 'VTI', 'VUG',
])];
