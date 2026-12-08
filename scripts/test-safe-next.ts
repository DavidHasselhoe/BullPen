/** safeNext keeps ?next on this site. Run: npx tsx scripts/test-safe-next.ts */
import assert from 'node:assert/strict';
import { safeNext } from '../lib/auth/auth';

assert.equal(safeNext('/stock/AAPL?resume=watch:AAPL'), '/stock/AAPL?resume=watch:AAPL');
assert.equal(safeNext('/dashboard#x'), '/dashboard#x');
for (const bad of ['//evil.com', '/\\evil.com', '/\t/evil.com', '/\n/evil.com', 'https://evil.com', 'evil.com', '', null]) {
  assert.equal(safeNext(bad), null, String(bad));
}
console.log('safeNext ok');
