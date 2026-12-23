/** What a broker sync writes, removes and leaves alone: npm run test-brokerage-sync */
import assert from 'node:assert/strict';
import { planSync, type BrokerPosition, type ExistingHolding } from '../lib/snaptrade/plan-sync';
import { syncNote } from '../lib/snaptrade/sync-note';

const pos = (s: string, units: number, price: number | null = 10): BrokerPosition => ({ symbol: { symbol: { symbol: s, description: s } }, units, average_purchase_price: price });
const has = (symbol: string, quantity: number | null, source = 'snaptrade', account: string | null = source === 'snaptrade' ? 'A' : null): ExistingHolding => ({ symbol, quantity, source, brokerage_account_id: account });

// Sold everything at the broker, including the last position.
assert.deepEqual(planSync([{ id: 'A', positions: [pos('KO', 5)] }], [has('AAPL', 3), has('KO', 5)]).sold, ['AAPL']);
assert.deepEqual(planSync([{ id: 'A', positions: [] }], [has('AAPL', 3)]).sold, ['AAPL']);
// Already at 0: not sold a second time.
assert.deepEqual(planSync([{ id: 'A', positions: [] }], [has('AAPL', 0)]).sold, []);

// One account could not be read: nothing removed or lowered, raises still saved.
let p = planSync([{ id: 'A', positions: [pos('KO', 2), pos('MSFT', 9)] }, { id: 'B', positions: null }], [has('AAPL', 3), has('KO', 5), has('MSFT', 4)]);
assert.deepEqual(p.sold, []);
assert.deepEqual(p.rows.map((r) => r.symbol), ['MSFT']);

// No accounts, or the stock came from a broker since disconnected: kept.
assert.deepEqual(planSync([], [has('AAPL', 3)]).sold, []);
assert.deepEqual(planSync([{ id: 'A', positions: [] }], [has('AAPL', 3, 'snaptrade', 'OLD')]).sold, []);

// Typed in by hand: never overwritten or removed, with or without a share count.
p = planSync([{ id: 'A', positions: [pos('AAPL', 100), pos('KO', 1)] }], [has('AAPL', 3, 'manual'), has('KO', null, 'manual'), has('TSLA', 2, 'manual')]);
assert.deepEqual(p, { rows: [], sold: [], kept: ['AAPL', 'KO'] });
// A typed-in one already sold gives way to the broker's.
assert.equal(planSync([{ id: 'A', positions: [pos('AAPL', 100)] }], [has('AAPL', 0, 'manual')]).rows[0].quantity, 100);

// Same stock in two accounts adds up; an unknown price is not $0; units already include the fraction.
p = planSync([{ id: 'A', positions: [pos('aapl', 1, 10)] }, { id: 'B', positions: [pos('AAPL', 3, 20)] }], []);
assert.deepEqual([p.rows.length, p.rows[0].quantity, p.rows[0].avg_price], [1, 4, 17.5]);
assert.equal(planSync([{ id: 'A', positions: [pos('AAPL', 1, 10)] }, { id: 'B', positions: [pos('AAPL', 3, null)] }], []).rows[0].avg_price, null);
assert.equal(planSync([{ id: 'A', positions: [{ ...pos('AAPL', 1.5), fractional_units: 0.5 }] }], []).rows[0].quantity, 1.5);

assert.equal(syncNote({ success: true, synced: 1, accounts: 1, sold: [], kept: [], failedAccounts: 0 }), null);
assert.match(syncNote({ success: true, synced: 0, accounts: 1, sold: ['AAPL', 'KO'] })!, /^AAPL and KO are no longer at your broker/);
console.log('✓ broker sync: sold stocks go, typed-in holdings stay, a failed account removes nothing');
