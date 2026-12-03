/**
 * Assert-based check for isListedInUs, which decides whether a stock TwelveData
 * has no data for is gone. Exchange lists are what /stocks returned 2026-12-03.
 *   npx tsx scripts/test-delisted.ts
 */

import assert from 'node:assert/strict';
import { isListedInUs } from '../lib/market-data/screener-universe';

assert.equal(isListedInUs(['IEX']), false, 'KVUE, acquired: only the leftover IEX row');
assert.equal(isListedInUs(['TSXV', 'NEO', 'IEX']), false, 'RAMP, acquired');
assert.equal(isListedInUs(['SET']), false, 'EA now belongs to a Thai company');
assert.equal(isListedInUs([]), false, 'HES: no listing at all');
assert.equal(isListedInUs(['NYSE', 'IEX', 'BCBA']), true, 'TSM trades on the NYSE');
assert.equal(isListedInUs(['NASDAQ', 'IEX', 'XSTU']), true, 'ARM trades on Nasdaq');
console.log('ok - delisted stocks told apart from live ones');
