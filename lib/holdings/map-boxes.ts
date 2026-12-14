import { squarify, type Rect } from '@/lib/heatmap/layout';
import type { HoldingWithPrice } from '@/components/holdings/types';
import { dayMove } from './day-move';

/** Below this area (56 by 56) a box can't be read or tapped: several are folded into one, a lone one is drawn at this size. */
const MIN_AREA = 56 * 56;

type MapHolding = Pick<HoldingWithPrice, 'id' | 'quantity' | 'marketValue' | 'dayChange' | 'dayChangePercent'>;

export type MapItem<T> =
  | { kind: 'holding'; id: string; value: number; change?: number; pct?: number; holding: T }
  | { kind: 'cash'; id: 'cash'; value: number; change?: undefined; pct?: undefined }
  | { kind: 'rest'; id: 'rest'; value: number; change?: number; pct?: number; count: number };

export type MapBox<T> = Rect & { item: MapItem<T> };

/** Holdings and cash as boxes sized by value. Everything too small to read is folded into one box. */
export function mapBoxes<T extends MapHolding>(holdings: T[], cash: number, w: number, h: number): MapBox<T>[] {
  if (w <= 0 || h <= 0) return [];
  const priced = holdings.filter((x) => (x.marketValue ?? 0) > 0);
  const total = priced.reduce((s, x) => s + x.marketValue!, cash);
  const small = priced.filter((x) => (x.marketValue! / total) * w * h < MIN_AREA);
  const folded = new Set(small.length > 1 ? small : []);

  const items = priced.filter((x) => !folded.has(x)).map((x): MapItem<T> => ({
    kind: 'holding', id: x.id, holding: x, value: x.marketValue!, pct: x.dayChangePercent,
    change: x.dayChange !== undefined && x.quantity != null ? x.dayChange * x.quantity : undefined,
  }));
  if (folded.size > 0) {
    const move = dayMove([...folded]);
    items.push({ kind: 'rest', id: 'rest', value: move.invested, change: move.day, pct: move.pct, count: folded.size });
  }
  if (cash > 0) items.push({ kind: 'cash', id: 'cash', value: cash });
  const floor = (total * MIN_AREA) / (w * h);
  return squarify(items, (i) => Math.max(i.value, floor), { x: 0, y: 0, w, h });
}

/** How much of the gain or loss colour is mixed into a box, in percent: 6 for a still day, 36 from a 4% move. */
export const boxTint = (pct: number) => 6 + Math.min(Math.abs(pct) / 4, 1) * 30;
