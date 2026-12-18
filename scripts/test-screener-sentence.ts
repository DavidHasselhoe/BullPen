// npx tsx scripts/test-screener-sentence.ts
import assert from 'node:assert/strict';
import { conditions, headlineKind, sortKeyOf } from '../lib/screener/sentence';
import { figures, median, watchOuts, type Fmt, type InsightRow } from '../lib/screener/insights';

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
assert.equal(headlineKind(2, 0), 'both');
assert.equal(headlineKind(66, 2), 'list');
assert.equal(headlineKind(16, 3), 'many');

assert.equal(sortKeyOf(['dividend_yield', 'desc']), 'scrNextSort_dividend_yield_desc');
assert.equal(sortKeyOf(['dividend_yield', 'asc']), null);

// Phase 2: figures and Bull's watch-outs, worked out from the rows.
const f: Fmt = {
  pct: (v, d = 1) => `${v.toFixed(d)}%`,
  signed: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`,
  num: (v, d = 1) => v.toFixed(d),
  cap: (v) => `$${(v / 1e9).toFixed(0)}B`,
  list: (n) => n.join(', '),
  name: (r) => r.name,
};
const more = (n: number) => `${n} more`;
const row = (ticker: string, o: Partial<InsightRow>): InsightRow => ({
  ticker, name: ticker, sector: 'Industrials', market_cap: 1e10, pe_ratio: 20, pb_ratio: 3, beta: 1,
  dividend_yield: null, payout_ratio: null, profit_margin: 0.1, revenue_growth_yoy: 5, health_score: 75, ...o,
});

assert.equal(median([]), null);
assert.equal(median([3, 1, 2]), 2);
assert.equal(median([4, 1, 3, 2]), 2.5);

// A dividend screen: count, typical pay, typical health, biggest group.
const div = [
  row('O', { sector: 'Real Estate', dividend_yield: 0.055, payout_ratio: 2.2, market_cap: 5e10 }),
  row('PSA', { sector: 'Real Estate', dividend_yield: 0.04, payout_ratio: 1.1, market_cap: 4e10 }),
  row('BX', { sector: 'Financial Services', dividend_yield: 0.03, payout_ratio: 1.3, market_cap: 1.5e11 }),
  row('KO', { sector: 'Consumer Defensive', dividend_yield: 0.03, payout_ratio: 0.7, health_score: 90 }),
];
const figs = figures(div, 500, ['health', 'divYield'], f);
assert.deepEqual(figs.map((x) => x.id), ['match', 'pay', 'health', 'group']);
assert.equal(figs[0].value, '4');
assert.equal(figs[1].value, '3.5%'); // median of 5.5, 4, 3, 3
assert.equal(figs[2].sub.key, 'scrNextHealthWord_good');
assert.deepEqual(figs[3].sub.values, { count: 2, total: '4' });
const notes = watchOuts(div, ['health', 'divYield'], f, more);
assert.equal(notes[0].key, 'scrNextNote_payoutMixed');
assert.deepEqual(notes[0].values, { count: 3, trusts: 2, example: 'O', rest: 1, names: 'BX' });

// A sector screen names its biggest company, and nothing warns about the sector it asked for.
const tech = Array.from({ length: 9 }, (_, i) => row(`T${i}`, { sector: 'Technology', market_cap: (i + 1) * 1e10 }));
assert.deepEqual(figures(tech, 500, ['sector'], f).map((x) => x.id), ['match', 'health', 'biggest', 'pe']);
assert.equal(watchOuts(tech, ['sector'], f, more).length, 0);
assert.equal(watchOuts(tech, [], f, more)[0].key, 'scrNextNote_oneSector');

// Size is not health; losing P/E values never make "cheapest"; empty in, empty out.
const big = Array.from({ length: 12 }, (_, i) => row(`B${i}`, { sector: i % 2 ? 'A' : 'B', market_cap: (20 - i) * 1e11, health_score: i === 7 ? 61 : 80, pe_ratio: i === 7 ? 418 : 30 }));
assert.deepEqual(watchOuts(big, [], f, more)[0], { key: 'scrNextNote_bigWeakPe', values: { name: 'B7', rank: 8, health: 61, pe: '418' } });
assert.equal(watchOuts(big, ['health'], f, more).length, 0);
const boom = [row('SNDK', { pe_ratio: 5.9, revenue_growth_yoy: 378 }), row('X', { pe_ratio: -3 }), row('Y', {})];
assert.equal(watchOuts(boom, ['pe'], f, more)[0].key, 'scrNextNote_boom');
assert.equal(figures(boom, 500, ['pe'], f)[1].value, '12.9'); // median of 5.9 and 20; the loss-maker is left out
assert.deepEqual(figures([], 500, [], f), []);
assert.deepEqual(watchOuts([], [], f, more), []);

console.log('ok - screener sentence');
