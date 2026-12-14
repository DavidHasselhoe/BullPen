/**
 * Self-check for lib/holdings/quote-age.ts. Run: npx tsx scripts/test-quote-age.ts
 * My Holdings decides from it when prices are "Delayed" and how old to say they are.
 */
import assert from 'node:assert/strict';
import { keepLastGood, oldestPrice, streamQuiet } from '../lib/holdings/quote-age';

const q = (price: number, rest = {}) => ({ price, change: 0, changePercent: 0, ...rest });

const first = keepLastGood({ A: q(1), B: q(2) }, undefined, 1000);
assert.deepEqual(first, { A: q(1, { asOf: 1000 }), B: q(2, { asOf: 1000 }) });

assert.deepEqual(keepLastGood({}, first, 2000), { A: q(1, { asOf: 1000, stale: true }), B: q(2, { asOf: 1000, stale: true }) }, 'a failed refresh keeps every price and its age');
assert.deepEqual(keepLastGood({ A: q(5) }, first, 2000), { A: q(5, { asOf: 2000 }), B: q(2, { asOf: 1000, stale: true }) });

assert.equal(keepLastGood({ A: q(9, { stale: true, asOf: 1500 }) }, first, 2000).A.price, 9, 'a newer stored price wins');
assert.equal(keepLastGood({ A: q(9, { stale: true, asOf: 500 }) }, first, 2000).A.price, 1, 'an older one does not');
assert.equal(keepLastGood({ A: q(9, { stale: true }) }, first, 2000).A.price, 1, 'nor does one without a date');
assert.equal(keepLastGood({ A: q(9, { stale: true }) }, undefined, 2000).A.asOf, undefined, 'no age is made up');

assert.equal(oldestPrice([3000, 1000, 2000]), 1000);
assert.equal(oldestPrice([3000, undefined]), null);
assert.equal(oldestPrice([]), null);

assert.equal(streamQuiet([{ at: 0 }, { at: 100_000 }], 200_000), false);
assert.equal(streamQuiet([{ at: 100_000 }], 221_000), true);
assert.equal(streamQuiet([], 221_000), true, 'no stream at all');

console.log('quote-age ok');
