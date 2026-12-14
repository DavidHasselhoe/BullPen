import type { HoldingWithPrice } from '@/components/holdings/types';

export type SortKey = 'value' | 'today' | 'gain' | 'az';
/** `reversed` turns the natural order around: biggest first for numbers, A first for names. */
export interface Sort { key: SortKey; reversed: boolean }

type Row = Pick<HoldingWithPrice, 'symbol' | 'marketValue' | 'dayChangePercent' | 'unrealizedPL'>;

const FIELD = { value: 'marketValue', today: 'dayChangePercent', gain: 'unrealizedPL' } as const;

/** A holding with no number for the column goes last either way round, never among the zeros. */
export function sortHoldings<T extends Row>(rows: T[], { key, reversed }: Sort): T[] {
  const turn = reversed ? -1 : 1;
  return [...rows].sort((a, b) => {
    const az = a.symbol.localeCompare(b.symbol);
    if (key === 'az') return az * turn;
    const x = a[FIELD[key]], y = b[FIELD[key]];
    if (x === undefined || y === undefined) return x === y ? az : x === undefined ? 1 : -1;
    return (y - x) * turn || az;
  });
}
