/**
 * Signed-out /api/stock/* requests read cache, plus one paid door:
 * (lib/security/api-security.ts guestCacheOnly -> runCacheOnly -> tdFetch,
 * and spendAsGuest in lib/twelvedata/twelvedata-client.ts).
 * Makes no TwelveData call: its fetch is stubbed, so a call that gets through only counts.
 *
 *   npm run test-guest-cache-only
 *
 * Without Upstash env (the default here) the per-minute lock fails open, so the
 * "second call refused" case runs only when UPSTASH_REDIS_REST_URL is set.
 */
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { getStockQuote, runCacheOnly, spendAsGuest, isCacheOnly, withRateLimitRetry, TwelveDataCacheOnlyError, TwelveDataRateLimitError } from '@/lib/twelvedata/twelvedata-client';
import { guestCacheOnly } from '@/lib/security/api-security';

async function main() {
  const realFetch = globalThis.fetch;
  let fetched = 0;
  // Only TwelveData is stubbed: Upstash (the lock and the credit bucket) talks over fetch too.
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!String(input instanceof Request ? input.url : input).includes('twelvedata.com')) return realFetch(input, init);
    fetched++;
    throw new Error('network must not be reached');
  }) as typeof fetch;
  const reached = (p: Promise<unknown>) => p.then(() => true, (e) => !(e instanceof TwelveDataCacheOnlyError));

  // 1. Inside the scope, a TwelveData call throws the cache-only error, a rate-limit error for existing fallbacks.
  const err = await runCacheOnly(() => getStockQuote('AAPL')).catch((e) => e);
  assert.ok(err instanceof TwelveDataCacheOnlyError, `expected TwelveDataCacheOnlyError, got ${err}`);
  assert.ok(err instanceof TwelveDataRateLimitError);

  // 2. withRateLimitRetry does not sit out its 9 s wait for it.
  const started = Date.now();
  await runCacheOnly(() => withRateLimitRetry(() => getStockQuote('AAPL'))).catch(() => {});
  assert.ok(Date.now() - started < 1000, 'cache-only error was retried after a wait');

  // 3. The request gate: signed out on /api/stock is cache-only; signed in, or another route, is not.
  const inScope = async (url: string, cookie?: string) => {
    const req = new NextRequest(url, cookie ? { headers: { cookie } } : undefined);
    return guestCacheOnly(req, async () => isCacheOnly());
  };
  assert.equal(await inScope('https://x.test/api/stock/AAPL/snapshot'), true);
  assert.equal(await inScope('https://x.test/api/stock/AAPL/snapshot', 'sb-abc-auth-token=1'), false);
  assert.equal(await inScope('https://x.test/api/screener'), false);
  assert.equal(fetched, 0);

  // 4. The paid door: inside the scope, spendAsGuest opens TwelveData for its own call only.
  const key = `test:${process.pid}:${Date.now()}`;
  assert.equal(await runCacheOnly(() => reached(spendAsGuest(key, () => getStockQuote('AAPL')))), true, 'first guest call was refused');
  assert.equal(fetched, 1);
  assert.equal(await runCacheOnly(async () => { await spendAsGuest(`${key}:b`, async () => {}).catch(() => {}); return reached(getStockQuote('AAPL')); }), false, 'the door stayed open after its call');
  // Outside the scope it just runs.
  assert.equal(await reached(spendAsGuest(key, () => getStockQuote('AAPL'))), true);
  fetched = 0;

  // 5. Same key twice in a minute: the second guest reads cache (needs Redis for the shared lock).
  if (process.env.UPSTASH_REDIS_REST_URL) {
    assert.equal(await runCacheOnly(() => reached(spendAsGuest(key, () => getStockQuote('AAPL')))), false, 'a second call in the same minute got through');
    assert.equal(fetched, 0);
  } else {
    console.log('  (no Upstash env: per-minute lock not exercised)');
  }

  globalThis.fetch = realFetch;
  console.log('guest cache-only: ok');
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
