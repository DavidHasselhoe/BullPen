/** The look rule: production keeps the old look until the switch, a choice is kept after it. Run: npx tsx scripts/test-look.ts */
import assert from 'node:assert/strict';
import { isNewLook } from '../lib/look';

// Before the switch (production today): only people who opened /next.
assert.deepEqual([undefined, 'next', 'old', 'x'].map((c) => isNewLook(c, false)), [false, true, false, false]);
// After it: everyone but people who opened /next/off.
assert.deepEqual([undefined, 'next', 'old', 'x'].map((c) => isNewLook(c, true)), [true, true, false, true]);

// A missing or production environment must never switch anyone by accident.
async function defaultFor(env: Record<string, string | undefined>) {
  const saved = { ...process.env };
  Object.assign(process.env, env);
  for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k];
  delete require.cache[require.resolve('../lib/look')];
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('../lib/look') as typeof import('../lib/look');
  process.env = saved;
  return mod.NEW_LOOK_DEFAULT;
}
(async () => {
  assert.equal(await defaultFor({ VERCEL_ENV: 'production', NODE_ENV: 'production' }), false);
  assert.equal(await defaultFor({ VERCEL_ENV: undefined, NODE_ENV: 'production' }), false);
  assert.equal(await defaultFor({ VERCEL_ENV: 'preview', NODE_ENV: 'production' }), true);
  console.log('look rule: ok');
})();
