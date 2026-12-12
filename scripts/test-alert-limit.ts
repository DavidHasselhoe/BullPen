/**
 * The free plan's 5-stock alert limit holds when an alert is resumed, not only
 * when it is created. Runs the real routes against an in-memory user_alerts
 * table: no database, no credits.
 *
 *   npm run test-alert-limit
 */
import assert from 'node:assert/strict';
import { signInAsTestUser } from './lib/signed-in-stub';

Object.assign(process.env, {
  NODE_ENV: 'development', // no rate limiting
  NEXT_PUBLIC_SUPABASE_URL: 'https://supabase.test',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test',
  SUPABASE_SERVICE_ROLE_KEY: 'test',
});
signInAsTestUser();

type Row = { id: string; user_id: string; symbol: string; is_active: boolean };
let rows: Row[] = [];
let accountTier = 1;

// Just enough PostgREST: eq filters on user_alerts, plus the tier lookup.
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input instanceof Request ? input.url : input));
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
  if (url.pathname === '/auth/v1/user') return json({ id: 'user-1', aud: 'authenticated' });
  if (url.pathname === '/rest/v1/users') return json([{ account_tier: accountTier, role: 'user', pro_bonus_until: null }]);
  assert.equal(url.pathname, '/rest/v1/user_alerts', `unexpected request: ${url}`);
  const filters = [...url.searchParams].filter(([, v]) => v.startsWith('eq.'));
  const hits = rows.filter((r) => filters.every(([k, v]) => String(r[k as keyof Row]) === v.slice(3)));
  if (init?.method === 'PATCH') {
    const patch = JSON.parse(String(init.body));
    hits.forEach((r) => Object.assign(r, patch));
    return new Response(null, { status: 204 });
  }
  if (init?.method === 'POST') return json({ ...JSON.parse(String(init.body)), id: 'new', created_at: '', trigger_count: 0 }, 201);
  return json(hits);
}) as typeof fetch;

async function main() {
  const { NextRequest } = await import('next/server');
  const { POST } = await import('@/app/api/alerts/route');
  const { PATCH } = await import('@/app/api/alerts/[id]/route');

  const setActive = (id: string, isActive: boolean) =>
    PATCH(new NextRequest(`https://x.test/api/alerts/${id}`, { method: 'PATCH', body: JSON.stringify({ isActive }) }), { params: Promise.resolve({ id }) });
  const create = (symbol: string) =>
    POST(new NextRequest('https://x.test/api/alerts', { method: 'POST', body: JSON.stringify({ symbol, alertType: 'price_above', threshold: 10 }) }));
  const row = (id: string, symbol: string, is_active: boolean, user_id = 'user-1'): Row => ({ id, user_id, symbol, is_active });
  const active = (id: string) => rows.find((r) => r.id === id)!.is_active;
  const reset = () => {
    accountTier = 1;
    rows = [...['A', 'B', 'C', 'D', 'E'].map((s) => row(s, s, true)), row('paused', 'F', false), row('paused-A', 'A', false), row('theirs', 'G', false, 'user-2')];
  };

  reset();
  const refused = await setActive('paused', true);
  assert.equal(refused.status, 402, 'a free user at the limit resumed a 6th stock');
  assert.equal((await refused.json()).code, 'free_limit_reached');
  assert.equal(active('paused'), false);
  assert.equal((await create('F')).status, 402, 'a free user at the limit created an alert on a 6th stock');
  console.log('  PASS  at the limit, a 6th stock can be neither resumed nor created');

  assert.equal((await setActive('paused-A', true)).status, 200);
  assert.equal(active('paused-A'), true, 'a second condition on an active stock takes no slot');
  assert.equal((await create('A')).status, 201);
  console.log('  PASS  another alert on an active stock is fine');

  reset();
  assert.equal((await setActive('E', false)).status, 200, 'pausing is never limited');
  assert.equal((await setActive('paused', true)).status, 200, 'a freed slot can be used');
  assert.equal(active('paused'), true);
  assert.equal((await setActive('E', true)).status, 402, 'the pause, add, resume way around the limit is open');
  console.log('  PASS  pausing frees one slot, not two');

  reset();
  accountTier = 3;
  assert.equal((await setActive('paused', true)).status, 200, 'Pro must not be capped');
  console.log('  PASS  Pro has no limit');

  assert.equal((await setActive('theirs', true)).status, 404);
  assert.equal(active('theirs'), false, "resumed another user's alert");
  console.log("  PASS  another user's alert is out of reach");
  console.log('\nThe alert limit holds.');
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
