import type { HoldingWithPrice } from '@/components/holdings/types';

type Priced = Pick<HoldingWithPrice, 'quantity' | 'marketValue' | 'dayChange'>;

export interface DayMove {
  /** Value of every priced holding, display currency, cash excluded. */
  invested: number;
  /** Today's change in the same currency. */
  day: number;
  /** Change against what the holdings were worth at the previous close. */
  pct: number;
  valued: number;
  held: number;
}

export function dayMove(holdings: Priced[]): DayMove {
  let invested = 0, day = 0, valued = 0, held = 0;
  for (const h of holdings) {
    if (h.quantity == null || h.quantity <= 0) continue;
    held++;
    if (h.marketValue === undefined || h.marketValue <= 0) continue;
    invested += h.marketValue;
    valued++;
    day += (h.dayChange ?? 0) * h.quantity;
  }
  const before = invested - day;
  return { invested, day, pct: before > 0 ? (day / before) * 100 : 0, valued, held };
}

export type Direction = 'up' | 'down' | 'flat';

/** Direction of the number as shown: -0.004 reads "0.00", so it is flat, not down. */
export function direction(value: number, digits = 2): Direction {
  const shown = Number(value.toFixed(digits));
  return shown > 0 ? 'up' : shown < 0 ? 'down' : 'flat';
}

/** 0 to 1: how strong the light behind the headline is. Nothing under 0.05%, full at 3%. */
export function lightStrength(pct: number): number {
  const abs = Math.abs(pct);
  return abs < 0.05 ? 0 : Math.min(abs / 3, 1) ** 0.8;
}

/** Who moved the portfolio, in money: what Bull's note says when no stored insight is open. */
export function movers<T extends Pick<HoldingWithPrice, 'quantity' | 'dayChange'>>(holdings: T[]) {
  const rows = holdings
    .filter((h) => h.dayChange !== undefined && h.quantity != null && h.quantity > 0)
    .map((h) => ({ h, change: h.dayChange! * h.quantity! }))
    .sort((a, b) => b.change - a.change);
  const gained = rows.filter((r) => direction(r.change) === 'up');
  const lost = rows.filter((r) => direction(r.change) === 'down');
  return { total: rows.length, gained: gained.length, lost: lost.length, best: gained[0]?.h, worst: lost.at(-1)?.h };
}
