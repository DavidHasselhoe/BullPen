/** safeNext keeps ?next on this site. Run: npx tsx scripts/test-safe-next.ts */
import assert from 'node:assert/strict';
import { safeNext } from '../lib/auth/auth';

assert.equal(safeNext('/stock/AAPL?resume=watch:AAPL'), '/stock/AAPL?resume=watch:AAPL');
assert.equal(safeNext('/dashboard#x'), '/dashboard#x');
for (const bad of ['//evil.com', '/\\evil.com', '/\t/evil.com', '/\n/evil.com', 'https://evil.com', 'evil.com', '', null]) {
  assert.equal(safeNext(bad), null, String(bad));
}
// Dot segments normalise to `//evil.com`: what comes back must be the raw path, which the browser keeps on this site.
for (const dotted of ['/.//evil.com', '/..//evil.com', '/a/..//evil.com', '/%2e//evil.com']) {
  const out = safeNext(dotted);
  assert.ok(out && !/^\/[/\\]/.test(out), dotted);
  assert.equal(new URL(out, 'https://bullpeninvest.com').origin, 'https://bullpeninvest.com', dotted);
}
console.log('safeNext ok');
