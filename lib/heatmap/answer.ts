import { pctFromHigh, type ColorBy, type ColorInput } from './layout';

/** Where each metric's headline draws its line. The words beside the number say the same limits. */
export const NEAR_HIGH_PCT = 5;
export const HEALTHY_SCORE = 85;
export const FAIR_PE = 25;

/** How many stocks pass the metric's line, out of those that have the figure. Counted from the map, never written by a model. */
export function heatCount(mode: Exclude<ColorBy, 'today'>, stocks: ColorInput[]): { n: number; total: number } {
  const passes = stocks.flatMap((s): boolean[] => {
    switch (mode) {
      case 'high': {
        const d = pctFromHigh(s);
        return d == null ? [] : [d >= -NEAR_HIGH_PCT];
      }
      case 'health':
        // As shown on the tile: 84.6 prints as 85.
        return s.healthScore == null ? [] : [Math.round(s.healthScore) >= HEALTHY_SCORE];
      case 'yield':
        // No yield on file means it pays none.
        return [(s.dividendYield ?? 0) > 0];
      case 'pe':
        // A loss, or no figure, has no price per $1 of profit.
        return s.pe == null || s.pe <= 0 ? [] : [s.pe < FAIR_PE];
    }
  });
  return { n: passes.filter(Boolean).length, total: passes.length };
}

/** Which words go with a one-day move: "right now", "before the open", "today", or the weekday it is from. */
export function moveWhen(session: 'pre' | 'regular' | 'post' | 'closed', lastSessionDate: string, today: string): 'now' | 'pre' | 'today' | 'last' {
  if (session === 'regular') return 'now';
  if (session === 'pre') return 'pre';
  return lastSessionDate === today ? 'today' : 'last';
}
