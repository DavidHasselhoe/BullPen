/**
 * Checks the since-date return math Bull uses (lib/holdings/period-return.ts).
 *   npm run test-period-return
 */
import assert from 'node:assert/strict';
import { flowsSince, priceFlows, totals, type HoldingHistory, type Flows, type ReturnRow } from '@/lib/holdings/period-return';

const base: HoldingHistory = { ticker: 'X', quantity: 10, avgPrice: 100, datePurchased: null, foreign: false, lots: [], sales: [] };
const start = '2026-01-01';
const flows = (h: Partial<HoldingHistory>) => flowsSince({ ...base, ...h }, start);
const row = (f: ReturnType<typeof flowsSince>, startPrice: number | null, now: number | null) =>
  priceFlows(f as Flows, startPrice, now, 'start') as ReturnRow;

// Held all year: plain price change.
let r = row(flows({ lots: [{ date: '2025-05-01', quantity: 10, price: 80 }] }), 100, 120);
assert.equal(r.sharesAtStart, 10);
assert.equal(r.gain, 200);
assert.equal(r.returnPct, 20);

// Bought during the year: counts from its own buy price.
r = row(flows({ lots: [{ date: '2026-03-01', quantity: 10, price: 50 }] }), null, 60);
assert.equal(r.sharesAtStart, 0);
assert.equal(r.gain, 100);
assert.equal(r.returnPct, 20);

// Half sold during the year: the sale's cash counts, the rest at today's price.
r = row(flows({ quantity: 5, lots: [{ date: '2025-05-01', quantity: 10, price: 80 }], sales: [{ date: '2026-06-01', quantity: 5, price: 110 }] }), 100, 120);
assert.equal(r.sharesAtStart, 10);
assert.equal(r.gain, 5 * 120 + 5 * 110 - 1000);

// No lots: the typed purchase date stands in as one buy of every share.
r = row(flows({ datePurchased: '2026-02-01', avgPrice: 40 }), null, 50);
assert.equal(r.bought, 400);
assert.equal(r.returnPct, 25);
assert.equal(row(flows({ datePurchased: '2025-02-01' }), 90, 99).sharesAtStart, 10);

// Left out, never guessed.
assert.ok('reason' in flows({})!);                                                       // no date at all
assert.ok('reason' in flows({ lots: [{ date: '2025-01-01', quantity: 6, price: 1 }] })!); // lots don't add up
assert.ok('reason' in flows({ foreign: true, datePurchased: '2025-01-01' })!);
assert.ok('reason' in priceFlows(flows({ datePurchased: '2025-01-01' }) as Flows, null, 10, 'start'));
// Sold out before the period: not part of it at all.
assert.equal(flows({ quantity: 0, lots: [{ date: '2025-01-01', quantity: 3, price: 1 }], sales: [{ date: '2025-06-01', quantity: 3, price: 2 }] }), null);

// Portfolio total weights by money at work.
const a = row(flows({ datePurchased: '2025-01-01' }), 100, 110);  // +100 on 1000
const b = row(flows({ datePurchased: '2026-05-01', avgPrice: 10 }), null, 5); // -50 on 100
assert.equal(totals([a, b]).gain, 50);
assert.equal(Math.round(totals([a, b]).returnPct! * 100) / 100, 4.55);

console.log('✓ period return math');
