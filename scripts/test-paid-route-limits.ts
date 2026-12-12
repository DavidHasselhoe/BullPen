/**
 * Routes that buy TwelveData credits or a model call from a caller-supplied
 * ticker stop when the shared budget (or the user's own limit) is used up.
 * Runs the real route handlers with every outside call stubbed: free, and the
 * real credit bucket is never touched.
 *
 *   npm run test-paid-route-limits
 */
import assert from 'node:assert/strict';
import Module from 'node:module';

Object.assign(process.env, {
  NODE_ENV: 'test', // checkRateLimit is skipped in development
  UPSTASH_REDIS_REST_URL: 'https://redis.test',
  UPSTASH_REDIS_REST_TOKEN: 'test',
  NEXT_PUBLIC_SUPABASE_URL: 'https://supabase.test',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test',
  SUPABASE_SERVICE_ROLE_KEY: 'test',
  TWELVE_DATA_API_KEY: 'test',
  ANTHROPIC_API_KEY: 'test',
});

// A script has no request cookies, so hand the real session check a signed-in one
// (the Supabase stub below answers its user lookup).
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
const expires = Math.floor(Date.now() / 1000) + 3600;
const session = JSON.stringify({
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'user-1', exp: expires })}.c2ln`,
  refresh_token: 'test', token_type: 'bearer', expires_in: 3600, expires_at: expires, user: { id: 'user-1' },
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mod = Module as any;
const realLoad = mod._load;
mod._load = function (request: string, ...rest: unknown[]) {
  if (request === 'next/headers') return { cookies: async () => ({ getAll: () => [{ name: 'sb-supabase-auth-token', value: session }], set: () => {} }) };
  return realLoad.call(this, request, ...rest);
};

let creditsUsed = 0; // the shared minute bucket
let limiterAllows = true;
const paid = { twelvedata: 0, anthropic: 0 };

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
  if (url.startsWith('https://redis.test')) {
    const one = (cmd: unknown[]): unknown => {
      const op = String(cmd[0]).toLowerCase();
      if (op === 'incrby') return (creditsUsed += Number(cmd[2]));
      if (op === 'decrby') return (creditsUsed -= Number(cmd[2]));
      if (op === 'evalsha' || op === 'eval') return /* [used, limit] */ limiterAllows ? [1, 20] : [999, 20];
      return null;
    };
    const body = JSON.parse(String(init?.body ?? '[]'));
    return json(Array.isArray(body[0]) ? body.map((c: unknown[]) => ({ result: one(c) })) : { result: one(body) });
  }
  if (url.includes('twelvedata.com')) { paid.twelvedata++; return json({ status: 'error', code: 404, message: 'symbol invalid' }, 404); }
  if (url.includes('anthropic.com')) { paid.anthropic++; return json({ error: { type: 'invalid_request_error', message: 'stub' } }, 400); }
  if (url.startsWith('https://supabase.test/auth/v1/user')) return json({ id: 'user-1', aud: 'authenticated' });
  if (url.startsWith('https://supabase.test')) return json([]);
  return new Response(null, { status: 404 });
}) as typeof fetch;

async function main() {
  const { NextRequest } = await import('next/server');
  const logo = (await import('@/app/api/logo/[ticker]/route')).GET;
  const holdings = (await import('@/app/api/holdings/sparklines/route')).GET;
  const watchlist = (await import('@/app/api/watchlist/sparklines/route')).GET;
  const competitors = (await import('@/app/api/stock/[ticker]/competitors/route')).GET;

  const req = (path: string) => new NextRequest(`https://x.test${path}`, { headers: { cookie: 'sb-test-auth-token=1' } });
  const ctx = (ticker: string) => ({ params: Promise.resolve({ ticker }) });
  const run = async (call: () => Promise<Response>) => {
    paid.twelvedata = 0; paid.anthropic = 0;
    const res = await call();
    return { res, ...paid };
  };

  const creditRoutes: [string, number, () => Promise<Response>][] = [
    ['logo', 1, () => logo(req('/api/logo/ZZZZ'), ctx('ZZZZ'))],
    ['holdings sparklines', 2, () => holdings(req('/api/holdings/sparklines?symbols=AAPL,MSFT'))],
    ['watchlist sparklines', 2, () => watchlist(req('/api/watchlist/sparklines?symbols=AAPL,MSFT'))],
  ];
  for (const [name, cost, call] of creditRoutes) {
    creditsUsed = 0;
    const open = await run(call);
    assert.ok(open.twelvedata > 0, `${name}: never reached TwelveData with credits free`);
    assert.equal(creditsUsed, cost, `${name}: reserved ${creditsUsed}, expected ${cost}`);

    creditsUsed = 580; // ORGANIC_CREDIT_CEILING
    const full = await run(call);
    assert.equal(full.twelvedata, 0, `${name}: called TwelveData with the budget full`);
    assert.equal(full.res.headers.get('cache-control'), 'no-store', `${name}: a refused answer must not be cached`);
    assert.equal(creditsUsed, 580, `${name}: a refused reservation was not given back`);
    console.log(`  PASS  ${name}`);
  }

  creditsUsed = 0;
  const long = await run(() => logo(req('/api/logo/x'), ctx('A'.repeat(16))));
  assert.equal(long.res.status, 404);
  assert.equal(long.twelvedata + creditsUsed, 0, 'logo: an overlong ticker spent a credit');
  console.log('  PASS  logo refuses overlong tickers');

  const peers = () => competitors(req('/api/stock/ZZZZ/competitors'), ctx('ZZZZ'));
  const realError = console.error;
  console.error = () => {}; // the stubbed model call fails, and the route logs that
  assert.ok((await run(peers)).anthropic > 0, 'competitors: never reached the model while allowed');
  console.error = realError;
  // Only the per-user check may refuse: the per-path one answers 429 before the handler.
  let checks = 0;
  const realEval = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).startsWith('https://redis.test') && /"eval(sha)?"/i.test(String(init?.body))) {
      limiterAllows = !/competitors:user-1/.test(String(init?.body));
      checks++;
    }
    return realEval(input, init);
  }) as typeof fetch;
  const refused = await run(peers);
  assert.ok(checks >= 2, 'competitors: the per-user limit was not checked');
  assert.equal(refused.res.status, 200);
  assert.deepEqual(await refused.res.json(), { competitors: [] });
  assert.equal(refused.anthropic + refused.twelvedata, 0, 'competitors: spent money past the user limit');
  console.log('  PASS  competitors');

  globalThis.fetch = realEval;
  limiterAllows = false;
  const blocked = await peers();
  const wait = Number(blocked.headers.get('retry-after'));
  assert.equal(blocked.status, 429);
  assert.ok(wait >= 0 && wait <= 60, `Retry-After should be seconds within the minute, got ${wait}`);
  console.log('  PASS  a rate-limited answer says when to retry');
  console.log('\nAll paid-route limits hold.');
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
