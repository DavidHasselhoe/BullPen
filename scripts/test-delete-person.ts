/** Checks the PostHog deletion request without sending one: npx tsx scripts/test-delete-person.ts */
import assert from 'node:assert';
import { deletePostHogPerson } from '../lib/analytics/delete-person';

async function main() {
  const calls: { url: string; init: RequestInit }[] = [];
  let status = 202;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(null, { status });
  }) as typeof fetch;
  console.error = () => {};

  delete process.env.POSTHOG_PERSONAL_API_KEY;
  assert.equal(await deletePostHogPerson('u1'), false, 'no key: reports a miss');
  assert.equal(calls.length, 0, 'no key: sends nothing');

  process.env.POSTHOG_PERSONAL_API_KEY = 'test';
  assert.equal(await deletePostHogPerson('u1'), true);
  assert.ok(calls[0].url.endsWith('/persons/bulk_delete/'));
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { distinct_ids: ['u1'], delete_events: true, delete_recordings: true });

  status = 403;
  assert.equal(await deletePostHogPerson('u1'), false, 'refused: reports a miss, does not throw');
  console.log('delete-person ok');
}
main();
