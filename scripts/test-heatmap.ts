/**
 * Checks the heatmap layout and colour scale: run with `npx tsx scripts/test-heatmap.ts`.
 */
import assert from 'node:assert/strict';
import { squarify, colorScore, heatFill, baseDate } from '../lib/heatmap/layout';
import { heatCount, moveWhen } from '../lib/heatmap/answer';
import { isTradingDay, previousTradingDay } from '../lib/market-data/trading-day';

const rect = { x: 10, y: 20, w: 400, h: 300 };
const values = [500, 300, 120, 80, 40, 40, 10, 5, 0, -3];
const cells = squarify(values, (v) => v, rect);

// Non-positive values are dropped; areas are proportional; everything stays inside.
assert.equal(cells.length, 8);
const total = values.filter((v) => v > 0).reduce((a, b) => a + b, 0);
for (const c of cells) {
  assert.ok(Math.abs((c.w * c.h) / (rect.w * rect.h) - c.item / total) < 1e-9, `area of ${c.item}`);
  assert.ok(c.x >= rect.x - 1e-9 && c.y >= rect.y - 1e-9, 'inside top-left');
  assert.ok(c.x + c.w <= rect.x + rect.w + 1e-6 && c.y + c.h <= rect.y + rect.h + 1e-6, 'inside bottom-right');
}
// No two cells overlap.
for (const a of cells)
  for (const b of cells) {
    if (a === b) continue;
    const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    assert.ok(ox <= 1e-6 || oy <= 1e-6, `${a.item} overlaps ${b.item}`);
  }
assert.deepEqual(
  squarify([], (v: number) => v, rect),
  []
);

// Colour: a tiny move stays near neutral, sign picks the hue, unrated stays null.
assert.equal(colorScore('today', { change: -0.05, price: 1 }), -0.05 / 3);
assert.equal(colorScore('today', { change: 9, price: 1 }), 1);
assert.equal(colorScore('health', { change: 0, price: 1, healthScore: null }), null);
assert.equal(colorScore('health', { change: 0, price: 1, healthScore: 0 }), -1);
assert.equal(colorScore('pe', { change: 0, price: 1, pe: -4 }), null);
assert.equal(colorScore('yield', { change: 0, price: 1, dividendYield: null }), 0);
assert.equal(colorScore('high', { change: 0, price: 100, week52High: 100 }), 1);
assert.ok(Math.abs(colorScore('high', { change: 0, price: 85, week52High: 100 })!) < 1e-9);
assert.ok(heatFill(0.01).endsWith(' 163)') && heatFill(-0.01).endsWith(' 25)'));
assert.notEqual(heatFill(-0.02), heatFill(-0.3));

console.log('heatmap layout + colour: ok');

// Timeframe bases: holidays skipped, YTD from the last session of last year.
assert.equal(baseDate('1W', '2026-12-02'), '2026-11-24'); // Thanksgiving (11-26) is not a session
assert.equal(baseDate('1M', '2026-12-02'), '2026-11-02');
assert.equal(baseDate('YTD', '2026-12-02'), '2025-12-31');
assert.equal(baseDate('YTD', '2027-01-04'), '2026-12-31');
assert.equal(baseDate('1W', '2026-12-05'), '2026-11-27'); // Saturday: measured from Friday's session
assert.equal(previousTradingDay('2026-11-27'), '2026-11-25');
assert.ok(!isTradingDay('2026-12-25') && isTradingDay('2026-12-24'));

console.log('timeframes: ok');
assert.equal(colorScore('today', { change: 1, price: 1, move: 15 }, 'YTD'), 0.5);
assert.equal(colorScore('today', { change: 1, price: 1, move: null }, '1W'), null);

// The new page's headline: counted over the stocks that have the figure.
const s = (x: object) => ({ change: 0, price: 100, ...x });
assert.deepEqual(heatCount('high', [s({ week52High: 105 }), s({ week52High: 120 }), s({ week52High: null })]), { n: 1, total: 2 });
assert.deepEqual(heatCount('health', [s({ healthScore: 84.6 }), s({ healthScore: 60 }), s({ healthScore: null })]), { n: 1, total: 2 });
assert.deepEqual(heatCount('yield', [s({ dividendYield: 0.02 }), s({ dividendYield: null })]), { n: 1, total: 2 });
assert.deepEqual(heatCount('pe', [s({ pe: 24 }), s({ pe: 25 }), s({ pe: -3 })]), { n: 1, total: 2 });
assert.equal(moveWhen('regular', '2026-12-21', '2026-12-21'), 'now');
assert.equal(moveWhen('closed', '2026-12-18', '2026-12-20'), 'last');
assert.equal(moveWhen('closed', '2026-12-21', '2026-12-21'), 'today');
console.log('heatmap answer: ok');
