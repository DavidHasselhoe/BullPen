/**
 * Chooses the one fact "Today on your stocks" shows. Pure.
 *
 * The novelty rule (docs/research/holdings-ai-insights-2026-12-08.md):
 *  - a key this user has seen is never picked again;
 *  - the type that led the user's last day never leads the next one, and no
 *    type is shown twice on the same day;
 *  - when nothing is left, the answer is a quiet day, never a re-worded old fact.
 *
 * Self-check: npx tsx lib/holdings/insights/picker.ts
 */

import type { Candidate, FactType } from './facts';

export interface PickContext {
  /** Keys this user has already been shown (any day). */
  seen: Set<string>;
  /** The type that led the user's most recent earlier day, if any. */
  lastLeadType: FactType | null;
  /** Types already shown today ("Another one" picks a different kind). */
  todayTypes: Set<FactType>;
}

export type Pick =
  | { kind: 'fact'; fact: Candidate }
  /** `next`: the nearest earnings date, even a seen one: a pointer, not a repeated fact. */
  | { kind: 'quiet'; next: { symbol: string; date: string } | null };

export function pickFact(candidates: Candidate[], ctx: PickContext): Pick {
  const fresh = candidates
    .filter((c) => !ctx.seen.has(c.key) && c.type !== ctx.lastLeadType && !ctx.todayTypes.has(c.type))
    .sort((a, b) => b.surprise - a.surprise || a.key.localeCompare(b.key));
  if (fresh[0]) return { kind: 'fact', fact: fresh[0] };
  const next = candidates
    .filter((c) => c.type === 'earnings_soon')
    .sort((a, b) => String(a.numbers.date).localeCompare(String(b.numbers.date)))[0];
  return { kind: 'quiet', next: next ? { symbol: String(next.numbers.symbol), date: String(next.numbers.date) } : null };
}

// Self-check: npx tsx lib/holdings/insights/picker.ts
if (process.argv[1]?.replace(/\\/g, '/').endsWith('insights/picker.ts')) {
  const assert = (ok: boolean, msg: string) => { if (!ok) throw new Error(msg); };
  const c = (type: FactType, key: string, surprise: number, numbers = {}): Candidate => ({ type, key, symbols: [], numbers, surprise });
  const pool = [
    c('twin_bet', 'twin_bet:AMD+NVDA:85', 9),
    c('congress_trade', 'congress_trade:MU:x:2026-12-01:buy', 8),
    c('vs_index', 'vs_index:2026-11', 4),
    c('earnings_soon', 'earnings_soon:NVDA:2026-12-10', 3, { symbol: 'NVDA', date: '2026-12-10' }),
  ];
  const none = { seen: new Set<string>(), lastLeadType: null, todayTypes: new Set<FactType>() };

  const first = pickFact(pool, none);
  assert(first.kind === 'fact' && first.fact.key === 'twin_bet:AMD+NVDA:85', 'the most surprising fresh fact leads');

  // Simulate two weeks of daily visits: no key may come back, no type may lead twice running.
  const seen = new Set<string>();
  let last: FactType | null = null;
  for (let day = 0; day < 14; day++) {
    const p = pickFact(pool, { seen, lastLeadType: last, todayTypes: new Set() });
    if (p.kind === 'quiet') {
      assert(day === pool.length, `quiet only once every fact is spent (day ${day})`);
      assert(p.next?.symbol === 'NVDA', 'a quiet day still points at the next earnings date');
      break;
    }
    assert(!seen.has(p.fact.key), `seen key came back: ${p.fact.key}`);
    assert(p.fact.type !== last, `type led two days running: ${p.fact.type}`);
    seen.add(p.fact.key);
    last = p.fact.type;
  }

  const skipYesterday = pickFact(pool, { ...none, lastLeadType: 'twin_bet' });
  assert(skipYesterday.kind === 'fact' && skipYesterday.fact.type !== 'twin_bet', "yesterday's type is skipped");
  const another = pickFact(pool, { ...none, todayTypes: new Set<FactType>(['twin_bet', 'congress_trade']) });
  assert(another.kind === 'fact' && another.fact.type === 'vs_index', "'Another one' picks a type not shown today");
  assert(pickFact([], none).kind === 'quiet', 'no candidates is a quiet day');
  console.log('holdings insight picker ok');
}
