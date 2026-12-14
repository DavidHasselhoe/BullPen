import { formatCurrency, type CurrencyCode } from '@/lib/currency/currency-conversion';
import { displayCompanyName } from '@/lib/market-data/company-name';
import { direction, type Direction } from '@/lib/holdings/day-move';
import type { HoldingWithPrice } from '@/components/holdings/types';

/** Gain/loss colour. Always paired with an arrow or sign (Never-Color-Alone). */
export const tone = (n: number) => (n >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400');
export const arrow = (n: number) => (n >= 0 ? '▲' : '▼');

/** The same pair by direction, with a flat case: no arrow and no colour for a number shown as 0.00. */
export const glyph = (d: Direction) => ({ up: '▲', down: '▼', flat: '' })[d];
export const toneClass = (d: Direction) => ({ up: 'text-(--gain-text)', down: 'text-(--loss-text)', flat: 'text-foreground' })[d];

export const money = (v: number, currency: CurrencyCode, round = false) =>
  formatCurrency(v, currency, round ? { round: true } : undefined);

const sign = (d: Direction) => ({ up: '+', down: '-', flat: '' })[d];

/** Signed by the number as shown, so a move under half a cent reads "$0.00", not "-$0.00". */
export const signedMoney = (v: number, currency: CurrencyCode, round = false) =>
  `${sign(direction(v, round ? 0 : 2))}${money(Math.abs(v), currency, round)}`;

export const signedPct = (v: number, round = false) =>
  `${sign(direction(v, round ? 1 : 2))}${Math.abs(v).toFixed(round ? 1 : 2)}%`;

/** Shares or coins as they are: six decimals, so 0.0351 BTC never reads "0.04", or "0" with rounding on. */
export const shareCount = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 6 });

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
