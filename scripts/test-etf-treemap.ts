/** npx tsx scripts/test-etf-treemap.ts: the ETF page's holdings map fills its box, with areas in proportion. */
import assert from 'node:assert/strict';
import { treemap } from '../lib/etf/treemap';

const values = [8.4, 5.5, 5.3, 5.2, 4.8, 4.4, 3.6, 3.5, 3.4, 3.1, 2, 1, 0.5, 0.2];
const box = { x: 0, y: 0, w: 900, h: 400 };
const rects = treemap(values, box);
const total = values.reduce((a, b) => a + b, 0);
assert.equal(rects.length, values.length);
rects.forEach((r, i) => {
  assert.ok(Math.abs((r.w * r.h) / (box.w * box.h) - values[i] / total) < 1e-9, `area ${i}`);
  assert.ok(r.x >= -1e-9 && r.y >= -1e-9 && r.x + r.w <= box.w + 1e-6 && r.y + r.h <= box.h + 1e-6, `inside ${i}`);
});
// No two boxes overlap.
for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
  const a = rects[i], b = rects[j];
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  assert.ok(ox <= 1e-6 || oy <= 1e-6, `overlap ${i} ${j}`);
}
assert.deepEqual(treemap([1, 2], { x: 0, y: 0, w: 0, h: 10 }).map((r) => r.w), [0, 0]);
console.log('ok - treemap fills the box in proportion, no overlaps');
