/** The /api/holdings/insight payload, shared by the route and the card. */

import type { FactNumbers, FactType } from './facts';

export type InsightCard =
  /** `asOf` (ISO): when the numbers were true, set only when they come from the live price. */
  | { kind: 'fact'; type: FactType; symbols: string[]; numbers: FactNumbers; asOf?: string }
  /** Free, outside the weekly look: which kind of fact is waiting, not what it says. */
  | { kind: 'locked'; type: FactType; symbolCount: number }
  | { kind: 'quiet'; next: { symbol: string; date: string } | null }
  /** No open US stock positions to read. */
  | { kind: 'empty' };

export interface InsightResponse {
  success: true;
  pro: boolean;
  /** Today's cards in the order shown; the last is the one on screen. */
  cards: InsightCard[];
  /** Facts stored today (what "Another one" counts against). */
  shownToday: number;
  /** "Another one" found nothing new left today. */
  exhausted?: boolean;
}
