/**
 * Guards the TwelveData credit-budget invariant.
 *
 * Run: npm run test-credit-budget
 *
 * Background: the app has now had four separate production incidents where
 * TwelveData's account-wide 610 credits/min cap was blown for hours at a
 * time. Every one of them had the same shape, and every one of them looked
 * correctly guarded on inspection:
 *
 *   A call site reserves against lib/twelvedata/credit-budget.ts, but the
 *   amount it needs is larger than CRON_CREDIT_SHARE. That reservation can
 *   never be granted, so waitForCronCreditBudget times out — and its
 *   documented behaviour on timeout is to proceed anyway. The call fires
 *   unreserved, the bucket never records it, and the guard has silently
 *   degraded into nothing but added latency.
 *
 * Rounds 1-3 tuned batch sizes, TTLs and concurrency without ever checking
 * that the reservations were arithmetically satisfiable. These assertions
 * encode that check so the next violation fails here instead of on the
 * TwelveData dashboard.
 *
 * Constants are parsed out of the source rather than imported because the
 * route modules pull in Next.js server-only dependencies that can't load in a
 * bare tsx process.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '..');

let failures = 0;

function check(label: string, ok: boolean, detail: string) {
  if (ok) {
    console.log(`  PASS  ${label}`);
  } else {
    failures++;
    console.error(`  FAIL  ${label}\n        ${detail}`);
  }
}

function read(rel: string): string {
  return readFileSync(join(ROOT, rel), 'utf8');
}

/** Pull `const NAME = <number>;` out of a source file. */
function constant(src: string, name: string, file: string): number {
  const m = src.match(new RegExp(`const\\s+${name}\\s*=\\s*([0-9_]+)`));
  if (!m) {
    throw new Error(`could not find constant ${name} in ${file} — did it get renamed?`);
  }
  return Number(m[1].replace(/_/g, ''));
}

const budgetSrc = read('lib/twelvedata/credit-budget.ts');
const screenerSrc = read('lib/market-data/screener-stats.ts');
const prefetchSrc = read('app/api/cron/prefetch-market-data/route.ts');
const calendarDaysSrc = read('lib/market-data/calendar-days.ts');
const calendarCronSrc = read('app/api/cron/prefetch-calendar/route.ts');

const SHARE = constant(budgetSrc, 'CRON_CREDIT_SHARE', 'credit-budget.ts');

console.log(`\nCRON_CREDIT_SHARE = ${SHARE}\n`);

// ── 1. Every reservation must be arithmetically satisfiable ──────────────────
console.log('Reservations fit inside the shared budget:');

const reservations: { label: string; cost: number; where: string }[] = [
  {
    label: 'screener-stats /statistics chunk',
    cost:
      constant(screenerSrc, 'CHUNK_SIZE', 'screener-stats.ts') *
      constant(screenerSrc, 'CREDITS_PER_STATS_SYMBOL', 'screener-stats.ts'),
    where: 'lib/market-data/screener-stats.ts',
  },
  {
    label: 'prefetch phase=stats batch',
    cost:
      constant(prefetchSrc, 'STATS_BATCH_SIZE', 'prefetch-market-data') *
      constant(prefetchSrc, 'CREDITS_PER_SYMBOL', 'prefetch-market-data'),
    where: 'app/api/cron/prefetch-market-data/route.ts',
  },
  {
    label: 'prefetch phase=financials batch',
    cost:
      constant(prefetchSrc, 'FINANCIALS_BATCH_SIZE', 'prefetch-market-data') *
      constant(prefetchSrc, 'CREDITS_PER_FINANCIALS_SYMBOL', 'prefetch-market-data'),
    where: 'app/api/cron/prefetch-market-data/route.ts',
  },
  {
    label: 'prefetch-calendar warm batch',
    cost:
      constant(calendarCronSrc, 'UNITS_PER_BATCH', 'prefetch-calendar') *
      constant(calendarDaysSrc, 'CALENDAR_CREDITS_PER_REQUEST', 'calendar-days.ts'),
    where: 'app/api/cron/prefetch-calendar/route.ts',
  },
  {
    label: 'calendar interactive live fill',
    cost:
      constant(calendarDaysSrc, 'MAX_LIVE_DAYS_PER_REQUEST', 'calendar-days.ts') *
      constant(calendarDaysSrc, 'CALENDAR_CREDITS_PER_REQUEST', 'calendar-days.ts'),
    where: 'lib/market-data/calendar-days.ts',
  },
];

for (const r of reservations) {
  check(
    `${r.label} = ${r.cost} credits`,
    r.cost <= SHARE,
    `${r.cost} > CRON_CREDIT_SHARE (${SHARE}), so this reservation can never be granted. ` +
      `waitForCronCreditBudget will time out and fire unreserved every single time. ` +
      `Split the work in ${r.where} into units of <= ${SHARE} credits.`
  );
}

// ── 2. The shared budget must leave real headroom under the plan cap ─────────
console.log('\nShared budget leaves headroom for organic traffic:');

const PLAN_CAP = 610;
/** A single stock snapshot page load, per CLAUDE.md's cost table. */
const SNAPSHOT_COST = 71;
check(
  `${PLAN_CAP} - ${SHARE} = ${PLAN_CAP - SHARE} credits/min for live traffic`,
  PLAN_CAP - SHARE >= SNAPSHOT_COST * 2,
  `only ${PLAN_CAP - SHARE} credits/min left for user traffic — under two concurrent ` +
    `~${SNAPSHOT_COST}-credit stock snapshot loads. Lower CRON_CREDIT_SHARE.`
);

// ── 3. screener-stats must never fetch fundamentals live ────────────────────
// This is the specific regression that caused the 2026-08-07 incident: a
// 5-symbol chunk needing 265 + 5x303 = 1,780 credits against a 400 share,
// firing ~1,780 credits inside 45 seconds while the bucket recorded 366.
console.log('\nscreener-stats.ts stays cache-only for fundamentals:');

const FORBIDDEN = ['getIncomeStatement', 'getBalanceSheet', 'getCashFlow'];
for (const fn of FORBIDDEN) {
  check(
    `does not call ${fn}`,
    !new RegExp(`\\b${fn}\\s*\\(`).test(screenerSrc),
    `screener-stats.ts calls ${fn} again. That path is shared with the interactive ` +
      `/api/screener and /api/tools/heatmap routes, so a cold chunk fires ~303 credits ` +
      `per symbol on an ordinary page load and cannot reserve for it. Fundamentals ` +
      `warming belongs solely to prefetch-market-data's phase=financials.`
  );
}

// ── 4. The soft guard must not be used where skipping is required ───────────
console.log('\nGuard semantics are still distinct:');

check(
  'tryReserveCredits exists (hard variant that skips instead of firing)',
  /export async function tryReserveCredits/.test(budgetSrc),
  'tryReserveCredits was removed. waitForCronCreditBudget proceeds anyway on timeout, ' +
    'so it can only ever delay a breach, never prevent one. Optional fetches need the ' +
    'hard variant.'
);

check(
  'waitForCronCreditBudget warns on an unsatisfiable cost',
  /warnIfUnreservable\(cost\)/.test(budgetSrc),
  'the unsatisfiable-reservation warning was removed from waitForCronCreditBudget — ' +
    'that check is what makes a future violation visible in Vercel runtime errors ' +
    'rather than silent.'
);

// ── 5. Organic (interactive) traffic ceiling stays sane relative to the plan cap ──
console.log('\nOrganic credit ceiling invariants:');

const ORGANIC_CEILING = constant(budgetSrc, 'ORGANIC_CREDIT_CEILING', 'credit-budget.ts');

check(
  `ORGANIC_CREDIT_CEILING (${ORGANIC_CEILING}) <= PLAN_CAP (${PLAN_CAP})`,
  ORGANIC_CEILING <= PLAN_CAP,
  `a ceiling above the true account-wide cap can never actually protect it — ` +
    `tryReserveOrganicCredits would grant reservations that still blow the 610/min limit.`
);

check(
  `ORGANIC_CREDIT_CEILING (${ORGANIC_CEILING}) > CRON_CREDIT_SHARE (${SHARE})`,
  ORGANIC_CEILING > SHARE,
  `organic (interactive) traffic should have more headroom than background cron work, ` +
    `not less — a live page load waiting on this reservation should win over a deferrable cron batch.`
);

check(
  `PLAN_CAP - ORGANIC_CREDIT_CEILING (${PLAN_CAP - ORGANIC_CEILING}) leaves slack for ungated 1-credit calls`,
  PLAN_CAP - ORGANIC_CEILING >= 10,
  `quote/candles/profile fetches are never reserved at all (too cheap to be worth the latency) ` +
    `but still cost real credits — the ceiling needs headroom under the true cap for them.`
);

check(
  'tryReserveOrganicCredits exists (one-shot admission check for interactive traffic)',
  /export async function tryReserveOrganicCredits/.test(budgetSrc),
  'tryReserveOrganicCredits was removed or renamed — the stock snapshot/statistics/financials ' +
    'routes import it by this exact name to gate their expensive TwelveData calls.'
);

const snapshotSrc = read('lib/stock/snapshot.ts');
check(
  'stock snapshot reserves its live quote and skips the fallback on a rate-limited one',
  /tryReserveOrganicCredits\(1\)/.test(snapshotSrc) && /else if \(!guest && quoteOk && !\/\^\(429\|402\)/.test(snapshotSrc),
  'a crawler burst of ~30 cold stock pages bought a quote each plus a fallback quote on every 429 ' +
    '(2026-12-01 07:36 UTC, 670/610 on top of the Market Data prefetch). Keep both guards in buildSnapshot.'
);

// Signed-out stock pages buy through one door: a 60s lock per ticker and
// endpoint plus a 1-credit organic reservation (spendAsGuest). Every guest
// route that can reach TwelveData must go through it, or a crawler walking
// 30 pages a minute buys a call per page view again.
const clientSrc = read('lib/twelvedata/twelvedata-client.ts');
const guestRoutes = ['lib/stock/snapshot.ts', 'app/api/stock/[ticker]/candles/route.ts', 'app/api/stock/[ticker]/extended-hours/route.ts'];
check(
  'guest spending is one locked, reserved call per ticker per endpoint a minute',
  /rsetnx\(`guest-pass:\$\{key\}`, 60\)/.test(clientSrc) && /tryReserveOrganicCredits\(1\)/.test(clientSrc) &&
    guestRoutes.every((f) => /spendAsGuest\(/.test(read(f))),
  'spendAsGuest must keep its 60s per-key lock and 1-credit reservation, and the snapshot, candles and ' +
    'extended-hours routes must buy through it (2026-12-01 guest price policy).'
);

console.log('');
if (failures > 0) {
  console.error(`${failures} check(s) failed.\n`);
  process.exit(1);
}
console.log('All credit-budget invariants hold.\n');
