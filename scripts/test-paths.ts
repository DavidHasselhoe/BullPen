/**
 * npm run test-paths
 *
 * Checks the Home learning paths (lib/path/paths.ts) against what they point
 * at: every Academy slug is a published free course, every href is a real
 * route, every step has an English label and hint, no UI string has an em or
 * en dash (CLAUDE.md), and path assignment follows the plan. Reads Supabase
 * for the course check when the env is there; skips that part otherwise.
 */
import { existsSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { assignPath, GOALS, nextPath, PATHS, sanitizeGoals, stepKeys, visibleSteps } from '../lib/path/paths';
import { INTERESTS, sanitizeInterests } from '../lib/onboarding/interests';

const en = (ns: string) => JSON.parse(readFileSync(`lib/i18n/locales/en/${ns}.json`, 'utf8')) as Record<string, string>;
const discover = en('discover');
const ai = en('ai');
const DASH = /[–—]/;

// Strings exist and read like the rest of the app.
for (const path of PATHS) {
  for (const step of path.steps) {
    const { label, hint } = stepKeys(step.id);
    assert.ok(discover[label], `missing en discover.${label}`);
    assert.ok(discover[hint], `missing en discover.${hint}`);
    assert.ok(!DASH.test(discover[label]) && !DASH.test(discover[hint]), `dash in ${label}`);
    if (step.action.kind === 'bull') {
      assert.ok(ai[step.action.promptKey], `missing en ai.${step.action.promptKey}`);
      assert.ok(ai[step.action.fallbackKey], `missing en ai.${step.action.fallbackKey}`);
      assert.ok(!ai[step.action.fallbackKey].includes('{{'), `fallback ${step.action.fallbackKey} needs no stock`);
    }
    // Every href is a page in app/.
    if (step.action.kind === 'href') {
      const route = step.action.href.split(/[?#]/)[0];
      const dir = route.startsWith('/academy/') ? 'app/academy/[courseSlug]' : `app${route}`;
      assert.ok(existsSync(`${dir}/page.tsx`), `no page for ${step.action.href}`);
    }
  }
  // A step id means the same thing in every path that has it (one stamp).
  for (const other of PATHS) {
    for (const s of path.steps) {
      const twin = other.steps.find((o) => o.id === s.id);
      if (twin) assert.deepEqual(twin.signal, s.signal, `step ${s.id} differs between ${path.id} and ${other.id}`);
    }
  }
}
for (const s of [...GOALS.flatMap((g) => [g.label, g.sub]), ...INTERESTS.flatMap((i) => [i.label, i.listLabel])]) {
  assert.ok(!DASH.test(s), `dash in onboarding copy: ${s}`);
}
for (const [k, v] of Object.entries(discover)) if (k.startsWith('path')) assert.ok(!DASH.test(v), `dash in discover.${k}`);

// Assignment: first goal, else the level's default, else Keep up.
assert.deepEqual(assignPath(['dividends', 'learn'], 'advanced'), { id: 'dividends', source: 'goal' });
assert.deepEqual(assignPath([], 'beginner'), { id: 'learn', source: 'default' });
assert.deepEqual(assignPath(undefined, 'intermediate'), { id: 'keep_up', source: 'default' });
assert.deepEqual(assignPath(undefined, 'advanced'), { id: 'research', source: 'default' });
assert.deepEqual(assignPath(undefined, null), { id: 'keep_up', source: 'default' });
assert.deepEqual(sanitizeGoals(['learn', 'nope', 'learn', 'research', 'dividends']), ['learn', 'research']);
assert.deepEqual(sanitizeInterests(['tech', 'tech', 'x', 'energy']), ['tech', 'energy']);

// The next path: second goal first, then the ladder, never one already finished.
assert.equal(nextPath('learn', ['learn', 'dividends'], ['learn']), 'dividends');
assert.equal(nextPath('learn', ['learn'], ['learn']), 'keep_up');
assert.equal(nextPath('dividends', undefined, ['dividends']), 'research');
assert.equal(nextPath('research', undefined, ['research']), null);
assert.equal(nextPath('keep_up', undefined, ['research', 'keep_up']), null);

// "Add what you own" is for people who said they invest.
const keepUp = PATHS.find((p) => p.id === 'keep_up')!;
assert.ok(visibleSteps(keepUp, 'yes').some((s) => s.id === 'add_holdings'));
assert.ok(!visibleSteps(keepUp, 'not_yet').some((s) => s.id === 'add_holdings'));
assert.ok(!visibleSteps(keepUp, undefined).some((s) => s.id === 'add_holdings'));

async function checkCourses() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return console.log('skip: no Supabase env, course slugs not checked');
  const slugs = [...new Set(PATHS.flatMap((p) => [p.course, ...p.steps.flatMap((s) => ('slug' in s.signal ? [s.signal.slug] : []))]))];
  const res = await fetch(`${url}/rest/v1/academy_courses?select=slug,title,requires_pro,is_published&slug=in.(${slugs.join(',')})`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  const rows = (await res.json()) as { slug: string; title: string; requires_pro: boolean; is_published: boolean }[];
  for (const slug of slugs) {
    const row = rows.find((r) => r.slug === slug);
    assert.ok(row, `course ${slug} does not exist`);
    assert.ok(row.is_published && !row.requires_pro, `course ${slug} must be published and free`);
  }
  // A step quotes its course by name, in English in every locale: Academy shows titles in English only.
  for (const s of PATHS.flatMap((p) => p.steps)) {
    if (!('slug' in s.signal)) continue;
    const title = rows.find((r) => r.slug === (s.signal as { slug: string }).slug)!.title;
    for (const l of ['en', 'de', 'es', 'fr', 'ja', 'no', 'zh']) {
      const label = JSON.parse(readFileSync(`lib/i18n/locales/${l}/discover.json`, 'utf8'))[stepKeys(s.id).label] as string;
      assert.ok(label.includes(title), `${l} ${s.id} should quote "${title}": ${label}`);
    }
  }
  console.log(`courses ok (${slugs.length})`);
}

checkCourses().then(() => console.log('test-paths: all checks passed'));
