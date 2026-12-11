/**
 * Assert-based checks for the onboarding redesign and 7-day trial. No framework.
 *   npm run test-onboarding-trial
 */

import assert from 'node:assert/strict';
import { PRICING } from '../lib/billing/entitlements';
import { renewalTerms, trialTermsLine, shouldSendRenewalReminder, willRenew } from '../lib/billing/trial-copy';
import { buildCancellationConfirmedEmailHtml, buildTrialEndingEmailHtml, buildTrialRevokedEmailHtml, MANAGE_BILLING_URL } from '../lib/email/billing-reminder';
import { checkoutReturnUrls, parseReturnTarget } from '../lib/billing/checkout-return';
import {
  parsePendingOnboarding,
  takesPendingOnboarding,
  levelFrom,
  notificationOverrides,
  DEFAULT_ALERTS,
} from '../lib/onboarding/pending-onboarding';
import { STARTER_STOCKS } from '../lib/onboarding/starter-stocks';

/** CLAUDE.md: user-facing copy never uses an em dash or en dash. */
function hasDash(text: string): boolean {
  return /[–—]/.test(text);
}

// ── Task 1: trial length and terms ───────────────────────────────────────────
assert.equal(PRICING.trialDays, 7, 'trial is 7 days everywhere');
// Renewal disclosure. Asserted by fact rather than by exact string, because
// what the law wants is the four facts sitting next to the button: price,
// cadence, that it renews by itself, and how to stop it.
for (const cycle of ['annual', 'monthly'] as const) {
  const { chargeLine, cancelLine } = renewalTerms(cycle);
  const total = cycle === 'annual' ? PRICING.proAnnualPerMonth * 12 : PRICING.proMonthly;
  const both = `${chargeLine} ${cancelLine}`;

  assert.ok(chargeLine.includes(`$${total}`), `${cycle}: states the real price`);
  assert.match(chargeLine, cycle === 'annual' ? /a year/ : /a month/, `${cycle}: states the billing cycle`);
  assert.match(chargeLine, /renews automatically/, `${cycle}: says it renews by itself`);
  assert.ok(chargeLine.includes(`Free for ${PRICING.trialDays} days`), `${cycle}: states the trial length`);
  assert.match(cancelLine, /Manage subscription/, `${cycle}: says where to cancel`);
  assert.ok(cancelLine.includes(`${PRICING.moneyBackDays} days`), `${cycle}: states the refund window`);
  assert.ok(!hasDash(both), `${cycle}: disclosure has no dash`);
}

// Without a trial (a straight subscribe) the price and the renewal still have
// to be there; only the trial sentence drops.
const noTrial = renewalTerms('monthly', { trial: false });
assert.doesNotMatch(noTrial.chargeLine, /Free for/, 'no trial: makes no trial claim');
assert.match(noTrial.chargeLine, /renewed automatically/, 'no trial: still says it renews');

assert.ok(!hasDash(trialTermsLine('annual')), 'terms line has no dash');
assert.equal(shouldSendRenewalReminder('trialing'), false, 'trialing gets the trial email, not the renewal one');
assert.equal(shouldSendRenewalReminder('active'), true);
assert.equal(shouldSendRenewalReminder(null), true);
assert.equal(willRenew({ cancel_at: null, cancel_at_period_end: false }), true);
assert.equal(willRenew({ cancel_at: 1793158020, cancel_at_period_end: false }), false, 'portal cancel during a trial sets cancel_at');
assert.equal(willRenew({ cancel_at: null, cancel_at_period_end: true }), false);
{
  const html = buildCancellationConfirmedEmailHtml('October 28, 2026', true, MANAGE_BILLING_URL);
  assert.ok(html.includes("won't be charged"), 'cancellation email says no charge is coming');
  assert.ok(html.includes('October 28, 2026'), 'cancellation email names the end date');
  assert.ok(html.includes(MANAGE_BILLING_URL), 'cancellation email links a way to keep Pro');
  assert.ok(!/[–—]/.test(html), 'no en/em dashes in user copy');
}

// ── Task 2: trial emails ─────────────────────────────────────────────────────
const ending = buildTrialEndingEmailHtml('$108.00', 'September 22, 2026', 'https://billing.example/portal');
assert.ok(ending.includes('September 22, 2026'), 'trial-ending email states the end date');
assert.ok(ending.includes('$108.00'), 'trial-ending email states the amount');
assert.ok(ending.includes('https://billing.example/portal'), 'trial-ending email links to manage/cancel');
// The link the emails really send must outlive the email: a Stripe portal
// session URL is short-lived, and Visa requires a working online-cancel link.
assert.ok(MANAGE_BILLING_URL.endsWith('/billing/manage'), 'billing emails link the stable manage page');
assert.ok(!MANAGE_BILLING_URL.includes('billing.stripe.com'), 'billing emails never carry a one-time portal session URL');
assert.ok(!hasDash(ending), 'trial-ending email has no dash');

const revoked = buildTrialRevokedEmailHtml('$12.00', 30);
assert.ok(revoked.includes('$12.00'), 'revoked email states what was charged');
assert.ok(revoked.includes('30 days'), 'revoked email states the refund window');
assert.ok(!hasDash(revoked), 'revoked email has no dash');

// ── Task 3: checkout return URLs ─────────────────────────────────────────────
assert.deepEqual(checkoutReturnUrls('https://bullpen.no', 'upgrade'), {
  success: 'https://bullpen.no/upgrade?checkout=success&session_id={CHECKOUT_SESSION_ID}',
  cancel: 'https://bullpen.no/upgrade?checkout=cancelled',
});
assert.deepEqual(checkoutReturnUrls('https://bullpen.no', 'onboarding'), {
  success: 'https://bullpen.no/dashboard?trial=started',
  cancel: 'https://bullpen.no/get-started/trial?checkout=cancelled',
});
assert.equal(parseReturnTarget('onboarding'), 'onboarding');
assert.equal(parseReturnTarget('https://evil.example'), 'upgrade', 'anything unknown falls back, never a raw URL');
assert.equal(parseReturnTarget(undefined), 'upgrade');

// ── Task 4: onboarding staging ───────────────────────────────────────────────
const now = Date.parse('2026-09-15T12:00:00Z');
const good = JSON.stringify({
  version: 2,
  savedAt: '2026-09-15T11:00:00Z',
  level: 'intermediate',
  picks: [{ ticker: 'NVDA', name: 'NVIDIA' }],
  alerts: { price_alerts: true, upcoming_earnings: false, dividend_reminder: true },
});
assert.deepEqual(parsePendingOnboarding(good, now), {
  level: 'intermediate',
  picks: [{ ticker: 'NVDA', name: 'NVIDIA' }],
  alerts: { price_alerts: true, upcoming_earnings: false, dividend_reminder: true, learning: true, email_alerts: true },
  savedAt: '2026-09-15T11:00:00Z',
});
// The automatic flush after sign-in: a fresh account takes the payload, an account
// set up before it does not (12-11: a test run in a shared browser rewrote a real
// account), and the retry of the same payload after a half-done flush still does.
const staged = '2026-09-15T11:00:00Z';
assert.equal(takesPendingOnboarding(null, staged), true, 'no row yet: take it');
assert.equal(takesPendingOnboarding({ experience_level: null, settings: {} }, staged), true, 'never set up: take it');
assert.equal(takesPendingOnboarding({ experience_level: 'advanced', settings: {} }, staged), false, 'set up before: leave it');
assert.equal(takesPendingOnboarding({ experience_level: 'advanced', settings: { onboarding_staged_at: '2026-09-01T00:00:00Z' } }, staged), false, 'an older payload: leave it');
assert.equal(takesPendingOnboarding({ experience_level: 'beginner', settings: { onboarding_staged_at: staged } }, staged), true, 'retry of this payload: take it');
assert.equal(takesPendingOnboarding({ experience_level: 'beginner', settings: {} }, undefined), false, 'no stamp to match: leave it');
assert.equal(
  parsePendingOnboarding(JSON.stringify({ ...JSON.parse(good), invests: 'yes' }), now)?.invests,
  'yes',
  'the invest answer survives parsing'
);
assert.ok(
  !('invests' in (parsePendingOnboarding(JSON.stringify({ ...JSON.parse(good), invests: 'maybe' }), now) ?? {})),
  'an unknown invest answer is dropped, not saved'
);
assert.equal(parsePendingOnboarding(null, now), null);
assert.equal(parsePendingOnboarding('not json', now), null);
assert.equal(
  parsePendingOnboarding(JSON.stringify({ version: 1, savedAt: '2026-09-15T11:00:00Z', experience_level: 'beginner' }), now),
  null,
  'old v1 quiz payload is rejected'
);
assert.equal(
  parsePendingOnboarding(good.replace('2026-09-15T11:00:00Z', '2026-09-12T11:00:00Z'), now),
  null,
  'older than 48h is expired'
);
assert.equal(
  parsePendingOnboarding(JSON.stringify({ ...JSON.parse(good), level: 'expert' }), now),
  null,
  'unknown level rejected'
);
{
  // Payloads staged before 2026-12-07 carry the old explain style instead of a level.
  const { level: _drop, ...legacy } = JSON.parse(good);
  void _drop;
  assert.equal(parsePendingOnboarding(JSON.stringify({ ...legacy, style: 'market' }), now)?.level, 'advanced', 'old "Market terms" keeps the full view');
  assert.equal(parsePendingOnboarding(JSON.stringify({ ...legacy, style: 'plain' }), now)?.level, 'beginner');
}
// Picks are capped and sanitized: bad entries dropped, at most 20 kept.
const manyPicks = Array.from({ length: 25 }, (_, i) => ({ ticker: `T${i}`, name: `Co ${i}` }));
const capped = parsePendingOnboarding(
  JSON.stringify({ ...JSON.parse(good), picks: [...manyPicks, { ticker: 42 }] }),
  now
);
assert.equal(capped?.picks.length, 20);

assert.equal(levelFrom('advanced', 'plain'), 'advanced', 'a saved level wins over a legacy style');
assert.equal(levelFrom(undefined, 'expert'), undefined);

assert.deepEqual(notificationOverrides(DEFAULT_ALERTS), {}, 'all on writes nothing, since unset already means on');
assert.deepEqual(
  notificationOverrides({ price_alerts: true, upcoming_earnings: false, dividend_reminder: false, learning: true, email_alerts: true }),
  { upcoming_earnings: false, dividend_reminder: false }
);
assert.deepEqual(
  notificationOverrides({ ...DEFAULT_ALERTS, learning: false }),
  { daily_challenge_reminder: false, new_course: false },
  'learning off maps to its two kinds, never a learning key'
);
assert.deepEqual(
  notificationOverrides({ ...DEFAULT_ALERTS, email_alerts: false }),
  { email_alerts: false },
  'the morning email switch writes the key the email cron reads'
);

assert.equal(STARTER_STOCKS.length, 11);
assert.ok(STARTER_STOCKS.some((s) => s.ticker === 'KO') && STARTER_STOCKS.some((s) => s.ticker === 'JPM'));
assert.ok(!STARTER_STOCKS.some((s) => s.ticker === 'SPY' || s.ticker === 'QQQ'), 'starter list is individual companies, no ETFs');

console.log('test-onboarding-trial: all assertions passed');
