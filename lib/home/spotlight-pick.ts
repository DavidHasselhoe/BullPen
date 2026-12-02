/**
 * Which of a person's stocks Home shows up close today ("Your stock up
 * close"). Pure, so scripts/test-spotlight-pick.ts can check it.
 */

/** What /api/home/spotlight-events knows about one stock. */
export interface SpotlightEvent {
  /** Next earnings date within the week (YYYY-MM-DD). */
  earnings: string | null;
  /** The newest filing that named it in the last two weeks, and whose. */
  filed: { date: string; by: 'congress' | 'fund' } | null;
}

/** Why this stock is the one up close: shown under the section title. */
export type SpotlightReason =
  | { kind: 'earnings'; date: string }
  | { kind: 'congress' | 'fund'; date: string }
  | { kind: 'move'; pct: number }
  | { kind: 'biggest' }
  | { kind: 'only' };

/** A day's move this big makes a holding the stock up close. */
export const MOVER_PCT = 3;

/**
 * The holding with the freshest reason to look at it, so the section changes
 * with the news instead of showing the biggest holding forever: earnings this
 * week (soonest), then a filing that named it in the last two weeks (newest),
 * then a 3% move today (biggest), then the biggest holding. `symbols` is
 * biggest first, which breaks every tie.
 */
export function pickSpotlight(
  symbols: string[],
  events: Record<string, SpotlightEvent>,
  movePct: (symbol: string) => number | null,
): { symbol: string; reason: SpotlightReason } | null {
  if (symbols.length === 0) return null;
  if (symbols.length === 1) return { symbol: symbols[0], reason: { kind: 'only' } };
  // Array sort is stable, so equal dates keep the biggest holding first.
  const earnings = symbols.filter((s) => events[s]?.earnings).sort((a, b) => events[a].earnings!.localeCompare(events[b].earnings!))[0];
  if (earnings) return { symbol: earnings, reason: { kind: 'earnings', date: events[earnings].earnings! } };
  const filed = symbols.filter((s) => events[s]?.filed).sort((a, b) => events[b].filed!.date.localeCompare(events[a].filed!.date))[0];
  if (filed) return { symbol: filed, reason: { kind: events[filed].filed!.by, date: events[filed].filed!.date } };
  const mover = symbols
    .map((s) => ({ s, pct: movePct(s) }))
    .filter((m): m is { s: string; pct: number } => m.pct != null && Math.abs(m.pct) >= MOVER_PCT)
    .sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct))[0];
  if (mover) return { symbol: mover.s, reason: { kind: 'move', pct: mover.pct } };
  return { symbol: symbols[0], reason: { kind: 'biggest' } };
}
