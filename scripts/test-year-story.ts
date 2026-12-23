/**
 * Checks the maths and wording rules behind "Your 2026 in stocks" (lib/year/year-story.ts).
 * Run: npm run test-year-story
 */
import assert from 'node:assert/strict';
import { buildYearStory, favoriteSector, parsePicks, picksSlug, type YearSeries } from '../lib/year/year-story';

const series = (ticker: string, closes: number[]): YearSeries => ({
  ticker,
  name: ticker,
  closes: closes.map((close, i) => ({ date: `2026-01-${String(i + 1).padStart(2, '0')}`, close })),
});

// 100 -> 130 (+30%), 100 -> 80 -> 110 (a real comeback), 100 -> 95 (-5%).
const up = series('UP', [100, 101, 130]);
const back = series('BACK', [100, 80, 110]);
const down = series('DOWN', [100, 96, 95]);
const market = 9;

const s = buildYearStory([down, back, up], market);
assert.deepEqual(s.companies.map((c) => c.ticker), ['UP', 'BACK', 'DOWN'], 'best first');
assert.equal(Math.round(s.companies[0].pct), 30);
assert.deepEqual(s.market, { pct: 9, beat: ['UP', 'BACK'] }, '+30 and +10 beat +9, -5 does not');
assert.equal(buildYearStory([up], null).market, null, 'no market number, no claim');
assert.deepEqual([s.companies[0].first, s.companies[0].last], [100, 130], 'one share, start and now');
assert.equal(s.comeback?.ticker, 'BACK');
assert.equal(s.comeback?.low, 80);
assert.equal(Math.round(s.comeback!.rise), 38, '80 -> 110');

// Fell 20%, climbed 15% off the low, still below the start: not a comeback.
assert.equal(buildYearStory([up, series('HALF', [100, 80, 92]), down], market).comeback, null);
// A 5% dip is an ordinary wobble, not a comeback.
assert.equal(buildYearStory([up, series('DIP', [100, 95, 120]), down], market).comeback, null);
// Everything fell: the first is the one that fell least.
const bad = buildYearStory([down, series('WORSE', [100, 60]), series('WORST', [100, 40])], market);
assert.equal(bad.companies[0].ticker, 'DOWN');
assert.ok(bad.companies[0].last < bad.companies[0].first);
// A favorite needs two of a kind and no tie.
const stocks = (...sectors: (string | null)[]) => sectors.map((sector, i) => ({ ticker: `T${i}`, sector }));
assert.deepEqual(favoriteSector(stocks('Tech', 'Energy', 'Tech', null, null, null)), { sector: 'Tech', tickers: ['T0', 'T2'] });
assert.equal(favoriteSector(stocks('Tech', 'Energy', 'Tech', 'Energy')), null);
assert.equal(favoriteSector(stocks('Tech')), null);
assert.equal(favoriteSector([]), null);
// The line always ends on the real last close, however much it is thinned out.
const long = series('LONG', Array.from({ length: 28 }, (_, i) => 100 + i));
assert.equal(buildYearStory([long, down, back], market).best.line.at(-1), 127);

// One wrong close between two normal ones (LB, 2026-06-22) is not a comeback.
assert.equal(buildYearStory([up, series('GLITCH', [100, 110, 35, 111, 112]), down], market).comeback, null);

// URLs: one address per set, dots survive, junk and duplicates do not.
assert.equal(picksSlug(['NKE', 'AAPL', 'BRK.B']), 'aapl-brk.b-nke');
assert.deepEqual(parsePicks('aapl-brk.b-nke'), ['AAPL', 'BRK.B', 'NKE']);
assert.deepEqual(parsePicks('nke-AAPL-nke-ko'), ['AAPL', 'KO', 'NKE']);
assert.deepEqual(parsePicks('aapl'), ['AAPL'], 'one owned stock can be shared');
assert.equal(parsePicks(''), null);
assert.equal(parsePicks('a-b-c-d-e-f'), null, 'over 5');
assert.equal(parsePicks('aapl-<script>-ko'), null);

console.log('year story: all checks passed');
