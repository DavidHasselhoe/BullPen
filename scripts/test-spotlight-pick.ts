/**
 * Checks pickSpotlight (lib/home/spotlight-pick.ts), the rule that picks Home's
 * "up close" stock. Run: npx tsx scripts/test-spotlight-pick.ts
 */
import assert from 'node:assert/strict';
import { pickSpotlight, type SpotlightEvent } from '@/lib/home/spotlight-pick';

const none = () => null;
const ev = (e: Partial<SpotlightEvent>): SpotlightEvent => ({ earnings: null, filed: null, ...e });

// Nothing to pick from, and one stock needs no reason.
assert.equal(pickSpotlight([], {}, none), null);
assert.deepEqual(pickSpotlight(['AVGO'], {}, none), { symbol: 'AVGO', reason: { kind: 'only' } });

// No news: the biggest holding.
assert.deepEqual(pickSpotlight(['NVDA', 'MU'], {}, none), { symbol: 'NVDA', reason: { kind: 'biggest' } });

// Earnings beat a filing and a move; the soonest report wins, ties go to the bigger holding.
const events = {
  NVDA: ev({ filed: { date: '2026-11-30', by: 'congress' } }),
  MU: ev({ earnings: '2026-12-08' }),
  AMD: ev({ earnings: '2026-12-08' }),
  TSM: ev({ earnings: '2026-12-04' }),
};
assert.deepEqual(pickSpotlight(['NVDA', 'MU', 'AMD'], events, () => 9), { symbol: 'MU', reason: { kind: 'earnings', date: '2026-12-08' } });
assert.equal(pickSpotlight(['NVDA', 'MU', 'TSM'], events, none)?.symbol, 'TSM');

// A filing beats a move; the newest filing wins.
const filings = {
  NVDA: ev({ filed: { date: '2026-11-20', by: 'fund' } }),
  MU: ev({ filed: { date: '2026-11-28', by: 'congress' } }),
};
assert.deepEqual(pickSpotlight(['NVDA', 'MU', 'AMD'], filings, () => 9), { symbol: 'MU', reason: { kind: 'congress', date: '2026-11-28' } });

// A move needs 3% either way; the biggest one wins.
const moves: Record<string, number> = { NVDA: 1.2, MU: -4.5, AMD: 3.1 };
assert.deepEqual(pickSpotlight(['NVDA', 'MU', 'AMD'], {}, (s) => moves[s] ?? null), { symbol: 'MU', reason: { kind: 'move', pct: -4.5 } });
assert.equal(pickSpotlight(['NVDA', 'MU'], {}, () => 2.9)?.reason.kind, 'biggest');

console.log('ok - pickSpotlight');
