/**
 * Checks isOvernightSessionET and getSessionState against the 23/5 schedule:
 * overnight is 21:00 to 04:00 New York, only into a trading day.
 * Run: npm run test-overnight-session
 */
import assert from 'node:assert/strict';
import { isOvernightSessionET } from '@/lib/market-data/trading-day';
import { getSessionState } from '@/hooks/use-trading-session';

// New York wall time -> Date. December is EST (UTC-5), July EDT (UTC-4).
const ny = (iso: string, offset = 5) => new Date(new Date(`${iso}Z`).getTime() + offset * 3600_000);

const cases: Array<[string, boolean, string]> = [
  ['2026-12-06T21:00:00', true, 'Sunday 9 PM opens the week'],
  ['2026-12-06T20:59:00', false, 'Sunday before 9 PM is closed'],
  ['2026-12-07T02:00:00', true, 'Monday 2 AM'],
  ['2026-12-07T03:59:00', true, 'Monday 3:59 AM'],
  ['2026-12-07T04:00:00', false, 'pre-market starts at 4 AM'],
  ['2026-12-07T20:30:00', false, 'the 8 to 9 PM pause'],
  ['2026-12-07T23:30:00', true, 'Monday night into Tuesday'],
  ['2026-12-11T21:30:00', false, 'Friday night leads into the weekend'],
  ['2026-12-12T02:00:00', false, 'Saturday 2 AM'],
  ['2026-11-25T22:00:00', false, 'the night before Thanksgiving'],
  ['2026-11-26T22:00:00', true, 'Thanksgiving night into the half day'],
  ['2026-12-24T23:00:00', false, 'Christmas Eve night'],
];
for (const [at, want, why] of cases) assert.equal(isOvernightSessionET(ny(at)), want, `${at}: ${why}`);

assert.equal(isOvernightSessionET(ny('2026-07-07T22:00:00', 4)), true, 'summer time (EDT)');
assert.equal(getSessionState(ny('2026-12-07T23:30:00')), 'overnight');
assert.equal(getSessionState(ny('2026-12-07T20:30:00')), 'closed');
assert.equal(getSessionState(ny('2026-12-07T06:00:00')), 'pre-market');
assert.equal(getSessionState(ny('2026-12-12T12:00:00')), 'closed');

console.log(`ok: ${cases.length + 5} overnight session checks`);
