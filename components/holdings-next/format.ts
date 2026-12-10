import { formatCurrency, formatPercent, type CurrencyCode } from '@/lib/currency/currency-conversion';
import { displayCompanyName } from '@/lib/market-data/company-name';
import type { HoldingWithPrice } from '@/components/holdings/types';

/** Gain/loss colour. Always paired with an arrow or sign (Never-Color-Alone). */
export const tone = (n: number) => (n >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400');
export const arrow = (n: number) => (n >= 0 ? '▲' : '▼');

export const money = (v: number, currency: CurrencyCode, round = false) =>
  formatCurrency(v, currency, round ? { round: true } : undefined);

export const signedMoney = (v: number, currency: CurrencyCode, round = false) =>
  `${v >= 0 ? '+' : '-'}${money(Math.abs(v), currency, round)}`;

export const signedPct = (v: number, round = false) => formatPercent(v, round);

export const holdingName = (h: Pick<HoldingWithPrice, 'display_name' | 'company_name' | 'symbol'>) =>
  h.display_name || displayCompanyName(h.company_name || h.symbol, h.symbol);

/** This position's move today in the display currency (dayChange is per share). */
export const positionDayChange = (h: HoldingWithPrice) =>
  h.dayChange !== undefined && h.quantity != null ? h.dayChange * h.quantity : undefined;

/** A per-share price in the listing's own currency: "$298.40", or "EUR 120.00". */
export function listingPrice(value: number, tradingCurrency: string | null, round = false) {
  const code = tradingCurrency ?? 'USD';
  const digits = round ? 0 : 2;
  return code === 'USD'
    ? formatCurrency(value, 'USD', round ? { round: true } : undefined)
    : `${code} ${value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}
