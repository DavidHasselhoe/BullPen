// npx tsx scripts/test-screener-sentence.ts
import assert from 'node:assert/strict';
import { conditions, headlineKind, sortKeyOf } from '../lib/screener/sentence';

const keys = (f: Record<string, string>) => conditions(f).map((c) => c.key);

assert.deepEqual(keys({}), []);
assert.deepEqual(keys({ healthScoreMin: '85' }), ['scrNextCond_health_strong']);
assert.deepEqual(keys({ healthScoreMin: '70' }), ['scrNextCond_health_goodPlus']);
assert.deepEqual(keys({ healthScoreMin: '70', healthScoreMax: '84' }), ['scrNextCond_health_good']);
assert.deepEqual(keys({ healthScoreMin: '72' }), ['scrNextCond_health_min']);
assert.deepEqual(keys({ divYieldMin: '0.01' }), ['scrNextCond_divYield_any']);
assert.deepEqual(keys({ beta: '', betaMax: '0.8' }), ['scrNextCond_beta_calm']);

// Order follows the sentence, not the object, and a sector keeps its industry with it.
const c = conditions({ peMax: '25', sector: 'Technology', industry: 'Semiconductors', divYieldMin: '2.5' });
assert.deepEqual(c.map((x) => x.id), ['sector', 'industry', 'divYield', 'pe']);
assert.deepEqual(c[0].keys, ['sector', 'industry']);
assert.deepEqual(c[2].values, { min: '2.5%', max: '' });
assert.equal(c[3].key, 'scrNextCond_pe_max');
assert.deepEqual(conditions({ marketCapMin: '10', marketCapMax: '200' })[0].values, { min: '$10B', max: '$200B' });

assert.equal(headlineKind(0, 2), 'none');
assert.equal(headlineKind(1, 0), 'one');
assert.equal(headlineKind(500, 0), 'all');
assert.equal(headlineKind(66, 2), 'list');
assert.equal(headlineKind(16, 3), 'many');

assert.equal(sortKeyOf(['dividend_yield', 'desc']), 'scrNextSort_dividend_yield_desc');
assert.equal(sortKeyOf(['dividend_yield', 'asc']), null);

console.log('ok - screener sentence');
