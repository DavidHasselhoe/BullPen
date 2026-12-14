/**
 * Self-check for lib/holdings/day-move.ts. Run: npx tsx scripts/test-day-move.ts
 * The headline, the light behind it and Bull's note on My Holdings read from it.
 */
import assert from 'node:assert/strict';
import { dayMove, direction, lightStrength, movers } from '../lib/holdings/day-move';

const a = { id: 'a', quantity: 10, marketValue: 1100, dayChange: 10 };
const b = { id: 'b', quantity: 2, marketValue: 200, dayChange: -5 };
const unpriced = { id: 'c', quantity: 3, marketValue: undefined, dayChange: undefined };
const sold = { id: 'd', quantity: 0, marketValue: 0, dayChange: 99 };

const m = dayMove([a, b, unpriced, sold]);
assert.deepEqual([m.invested, m.day, m.valued, m.held], [1300, 90, 2, 3]);
assert.ok(Math.abs(m.pct - (90 / 1210) * 100) < 1e-9, 'percent is against the previous close, not today');
assert.equal(dayMove([]).pct, 0);

assert.equal(direction(-0.004), 'flat', 'shown as 0.00, so no down arrow');
assert.equal(direction(0.006), 'up');
assert.equal(direction(-0.04, 1), 'flat', 'one decimal rounds it to 0.0');
assert.equal(direction(-0.06, 1), 'down');

assert.equal(lightStrength(0.04), 0);
assert.equal(lightStrength(-3), 1);
assert.equal(lightStrength(9), 1, 'a huge day does not grow past full');
assert.ok(lightStrength(-1) === lightStrength(1) && lightStrength(1) > lightStrength(0.5));

const w = movers([b, a, unpriced, sold, { id: 'e', quantity: 1, marketValue: 5, dayChange: 0 }]);
assert.deepEqual([w.total, w.gained, w.lost, w.best?.id, w.worst?.id], [3, 1, 1, 'a', 'b']);
assert.equal(movers([a]).worst, undefined);
console.log('ok - day move, direction, light strength and movers');
