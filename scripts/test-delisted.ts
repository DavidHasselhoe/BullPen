/**
 * Assert-based check for isListedInUs, which decides whether a stock TwelveData
 * has no data for is gone. Exchange lists are what /stocks returned 2026-12-03.
 *   npx tsx scripts/test-delisted.ts
 */

import assert from 'node:assert/strict';
import { isListedInUs } from '../lib/market-data/screener-universe';
import { isUniverseListing } from '../lib/search/refresh-index';

assert.equal(isListedInUs(['IEX']), false, 'KVUE, acquired: only the leftover IEX row');
assert.equal(isListedInUs(['TSXV', 'NEO', 'IEX']), false, 'RAMP, acquired');
assert.equal(isListedInUs(['SET']), false, 'EA now belongs to a Thai company');
assert.equal(isListedInUs([]), false, 'HES: no listing at all');
assert.equal(isListedInUs(['NYSE', 'IEX', 'BCBA']), true, 'TSM trades on the NYSE');
assert.equal(isListedInUs(['NASDAQ', 'IEX', 'XSTU']), true, 'ARM trades on Nasdaq');
// Which of TwelveData's listings join the screener universe.
assert.equal(isUniverseListing('GLPI', 'NASDAQ'), true, 'a REIT');
assert.equal(isUniverseListing('GOOGL', 'NASDAQ'), true, 'a five-letter share class');
assert.equal(isUniverseListing('BIDWR', 'NASDAQ'), false, 'rights filed as common stock');
assert.equal(isUniverseListing('ACR-D', 'NYSE'), false, 'preferred share');
assert.equal(isUniverseListing('SATS', 'NASDAQ'), false, 'known wrong-company symbol');

console.log('ok - delisted stocks told apart from live ones');
