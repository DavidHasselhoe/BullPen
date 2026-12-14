/**
 * The W50 results and W51 calendar posts (Dec 2026) went out with no logos:
 * resolveLogoUrl fetched our own /api/logo over HTTP, the firewall answered 429
 * to every non-browser request, and each logo silently became null.
 *
 *   npm run test-instagram-logos   (free: reads our own storage only)
 */
import { config } from 'dotenv';
config({ path: '.env.local' });
import assert from 'node:assert/strict';
import type { InstagramPostSlides } from '../lib/instagram/content/schema';

async function main() {
  const { resolveLogoUrl } = await import('../lib/instagram/content/shared');
  const { checkPublishable } = await import('../lib/instagram/content/publish-guard');

  // 1. Logos resolve even when our own site refuses us, as the firewall does.
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.includes('/api/logo/')) return new Response(null, { status: 429 });
    return realFetch(input, init);
  }) as typeof fetch;
  for (const symbol of ['MU', 'NKE', 'LULU']) {
    const url = await resolveLogoUrl(symbol);
    assert.ok(url?.includes('/company-logos/'), `${symbol}: expected a storage URL, got ${url}`);
  }
  globalThis.fetch = realFetch;

  // 2. A logo grid that is mostly initials is held back; one gap is not.
  const grid = (contentType: string, logos: (string | null)[]) =>
    ({ contentType, companies: logos.map((logoUrl, i) => ({ symbol: `T${i}`, logoUrl })) }) as unknown as InstagramPostSlides;
  for (const type of ['earnings_calendar', 'earnings_results']) {
    assert.equal(checkPublishable(grid(type, [null, null, null])).ok, false, `${type}: no logos must be blocked`);
    assert.equal(checkPublishable(grid(type, ['a', null, null])).ok, false, `${type}: mostly missing must be blocked`);
    assert.equal(checkPublishable(grid(type, ['a', 'b', null])).ok, true, `${type}: one missing is fine`);
  }
  console.log('ok: instagram logos');
}

main().then(() => process.exit(0), (err) => { console.error(err); process.exit(1); });
