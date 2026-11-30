/**
 * Signed-out /api/stock/* requests must never reach TwelveData
 * (lib/security/api-security.ts guestCacheOnly -> runCacheOnly -> tdFetch).
 * Makes no network call: inside runCacheOnly the client must throw before fetch.
 *
 *   npm run test-guest-cache-only
 */
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { getStockQuote, runCacheOnly, withRateLimitRetry, TwelveDataCacheOnlyError, TwelveDataRateLimitError } from '@/lib/twelvedata/twelvedata-client';
import { guestCacheOnly } from '@/lib/security/api-security';

async function main() {
  const realFetch = globalThis.fetch;
  let fetched = 0;
  globalThis.fetch = (async () => { fetched++; throw new Error('network must not be reached'); }) as typeof fetch;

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
    return guestCacheOnly(req, () => getStockQuote('AAPL').then(() => false, (e) => e instanceof TwelveDataCacheOnlyError));
  };
  assert.equal(await inScope('https://x.test/api/stock/AAPL/snapshot'), true);
  assert.equal(await inScope('https://x.test/api/stock/AAPL/snapshot', 'sb-abc-auth-token=1'), false);
  assert.equal(await inScope('https://x.test/api/screener'), false);

  // Only the two "not in scope" calls may reach fetch.
  assert.equal(fetched, 2);
  globalThis.fetch = realFetch;
  console.log('guest cache-only: ok');
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
