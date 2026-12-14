/** npx tsx scripts/test-performance-line.ts: the holdings chart's line and the map's boxes. */
import assert from 'node:assert/strict';
import { availableRanges, lineHoldings, performanceLine, thin, withBenchmark, type LineHolding } from '../lib/holdings/performance-line';
import { boxTint, mapBoxes } from '../lib/holdings/map-boxes';

const DAY = 86_400;
const now = Date.UTC(2026, 11, 14, 15) / 1000;
const iso = (daysAgo: number) => new Date((now - daysAgo * DAY) * 1000).toISOString();
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);
const held = (symbol: string, over: Partial<LineHolding> = {}): LineHolding => ({
  symbol, quantity: 10, avg_price: 50, date_purchased: iso(400), created_at: iso(400), trading_currency: 'USD', ...over,
});
const base = { sales: [], rates: null, fxRate: 1, now };
const week = [6, 4, 2].map((d) => now - d * DAY);

// Owned before the range: measured from the range's first close, and it ends on the live price.
let line = performanceLine({ ...base, range: '1W', holdings: [held('A', { currentPriceNative: 120 })], closes: { A: { t: week, c: [100, 110, 90] } } });
assert.deepEqual(line.map((p) => p.pl), [0, 100, -100, 200]);
near(line[3].pct, 20);
assert.equal(line[3].time, now);

// Bought inside the range: measured from what was paid, and nothing is drawn before that day.
line = performanceLine({ ...base, range: '1W', holdings: [held('A', { avg_price: 80, date_purchased: iso(5), currentPriceNative: 88 })], closes: { A: { t: week, c: [100, 110, 90] } } });
assert.equal(line.length, 3);
near(line[2].pl, 80);
near(line[2].pct, 10);

// A weekend with only crypto trading keeps counting the stock at its last close.
line = performanceLine({ ...base, range: '1W', holdings: [held('A'), held('BTC/USD', { quantity: 1 })], closes: { A: { t: [week[0]], c: [100] }, 'BTC/USD': { t: week, c: [1000, 1000, 1100] } } });
near(line[2].pl, 100);
near(line[2].pct, 5);

// Sold inside the range, owned before it: the gain counts from the range's start, not from the purchase.
const sale = { symbol: 'A', sale_date: iso(3), quantity_sold: 10, realized_pl: 600, sale_price: 110, avg_cost_basis: 50, trading_currency: 'USD' };
line = performanceLine({ ...base, range: '1W', sales: [sale], holdings: [held('A', { quantity: 0 })], closes: { A: { t: week, c: [100, 110, 90] } } });
near(line.at(-1)!.pl, 100);
near(line.at(-1)!.pct, 10);

// Sold and then removed from the list: still part of the all-time line.
const removed = lineHoldings([held('B')], [sale]);
assert.deepEqual(removed.map((h) => [h.symbol, h.quantity]), [['B', 10], ['A', 0]]);

// All time ends exactly on the "Total gain" figure.
const liveTotal = { unrealized: 1, realized: 2, total: 3, invested: 30, pct: 10 };
line = performanceLine({ ...base, range: 'MAX', liveTotal, holdings: [held('A')], closes: { A: { t: week, c: [100, 110, 90] } } });
assert.deepEqual([line.at(-1)!.pl, line.at(-1)!.pct], [3, 10]);

// 3Y is cut out of the longer history it is fetched from.
const years = [4, 2, 1].map((y) => now - y * 365 * DAY);
line = performanceLine({ ...base, range: '3Y', holdings: [held('A', { date_purchased: iso(2000), currentPriceNative: 300 })], closes: { A: { t: years, c: [10, 100, 200] } } });
assert.equal(line.length, 3);
near(line[2].pct, 200);

// No prices at all: no line, rather than a flat one.
assert.deepEqual(performanceLine({ ...base, range: '1W', holdings: [held('A')], closes: { A: null } }), []);

assert.deepEqual(availableRanges([held('A', { date_purchased: iso(3) })], now), ['1W', 'MAX']);
assert.deepEqual(availableRanges([held('A', { date_purchased: iso(200) })], now), ['1W', '1M', '6M', 'MAX']);
assert.ok(availableRanges([held('A', { date_purchased: iso(3700) })], now).includes('10Y'));

const compared = withBenchmark([{ time: week[1], pl: 0, pct: 0 }, { time: now, pl: 1, pct: 1 }], { t: week, c: [400, 500, 550] });
near(compared[0].spy!, 0);
near(compared[1].spy!, 10);
// It ends on the S&P 500's live price when there is one, like the holdings do.
near(withBenchmark([{ time: week[1], pl: 0, pct: 0 }, { time: now, pl: 1, pct: 1 }], { t: week, c: [400, 500, 550] }, 600)[1].spy!, 20);

assert.deepEqual(thin([0, 1, 2, 3, 4, 5, 6, 7, 8], 5), [0, 2, 4, 6, 8]);
assert.equal(thin([1, 2, 3], 10).length, 3);

// The map: areas follow value, nothing overflows, and boxes too small to read are folded together.
const row = (id: string, marketValue: number, dayChange = 1) => ({ id, marketValue, dayChange, quantity: 10, dayChangePercent: 1 });
const boxes = mapBoxes([row('a', 600), row('b', 300)], 100, 1000, 300);
assert.equal(boxes.length, 3);
near(boxes.reduce((s, b) => s + b.w * b.h, 0), 300_000);
near(boxes[0].w * boxes[0].h, 180_000);
assert.ok(boxes.every((b) => b.x + b.w <= 1000.001 && b.y + b.h <= 300.001));
const many = mapBoxes([row('a', 10_000), ...Array.from({ length: 12 }, (_, i) => row(`s${i}`, 20, -1))], 0, 324, 302);
assert.deepEqual(many.map((b) => b.item.kind), ['holding', 'rest']);
const rest = many[1].item;
assert.ok(rest.kind === 'rest' && rest.count === 12 && rest.change === -120);
// One lone small holding stays its own box, big enough to tap.
const lone = mapBoxes([row('a', 10_000), row('b', 5)], 0, 324, 302);
assert.ok(lone[1].item.id === 'b' && lone[1].w * lone[1].h > 2_900);
assert.equal(mapBoxes([{ ...row('a', 0), marketValue: undefined as unknown as number }], 0, 100, 100).length, 0);
near(boxTint(0), 6);
near(boxTint(-9), 36);

console.log('ok - performance line, ranges, benchmark and map boxes');
