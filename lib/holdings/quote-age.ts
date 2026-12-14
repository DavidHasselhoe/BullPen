import type { BatchQuote } from '@/lib/holdings/holding-quotes';

/** A stream that hasn't sent a price for this long has stopped, or nothing traded. Either way we ask again. */
const QUIET_MS = 2 * 60_000;

/** True when the live stream has gone silent while a market is open. `at` is when each tick arrived. */
export function streamQuiet(ticks: Iterable<{ at?: number }>, now: number): boolean {
  let last = 0;
  for (const t of ticks) last = Math.max(last, t.at ?? 0);
  return now - last > QUIET_MS;
}

/**
 * A refresh that misses a symbol keeps its last good price instead of blanking
 * it, marked `stale`. `asOf` says when a price was fetched; a stored price the
 * server couldn't date has none.
 */
export function keepLastGood(next: Record<string, BatchQuote>, prev: Record<string, BatchQuote> | undefined, now: number) {
  const out: Record<string, BatchQuote> = {};
  for (const [symbol, q] of Object.entries({ ...prev, ...next })) {
    const fresh = next[symbol];
    const old = prev?.[symbol];
    if (fresh && !fresh.stale) out[symbol] = { ...q, asOf: now };
    else if (fresh && (fresh.asOf ?? 0) >= (old?.asOf ?? 0)) out[symbol] = fresh;
    else out[symbol] = { ...old!, stale: true };
  }
  return out;
}

/** When the oldest of these prices is from, or null when one of them has no date: then no age is claimed. */
export function oldestPrice(times: (number | undefined)[]): number | null {
  return times.length > 0 && times.every((t) => t !== undefined) ? Math.min(...(times as number[])) : null;
}
