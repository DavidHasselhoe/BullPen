import assert from 'node:assert/strict';
import { sortHoldings } from '../lib/holdings/sort-holdings';

const rows = [
  { symbol: 'B', marketValue: 100, dayChangePercent: -1, unrealizedPL: 5 },
  { symbol: 'NONE' },
  { symbol: 'A', marketValue: 300, dayChangePercent: 0, unrealizedPL: -50 },
  { symbol: 'C', marketValue: 200, dayChangePercent: 2, unrealizedPL: 0 },
];
const order = (key: 'value' | 'today' | 'gain' | 'az', reversed = false) => sortHoldings(rows, { key, reversed }).map((r) => r.symbol).join(' ');

assert.equal(order('value'), 'A C B NONE');
assert.equal(order('value', true), 'B C A NONE');
assert.equal(order('today'), 'C A B NONE');
assert.equal(order('gain', true), 'A C B NONE');
assert.equal(order('az'), 'A B C NONE');
assert.equal(order('az', true), 'NONE C B A');
assert.equal(rows[0].symbol, 'B', 'the input is left as it was');
console.log('ok - holdings sort, both ways, unpriced last');
