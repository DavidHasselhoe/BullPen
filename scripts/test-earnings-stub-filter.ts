/**
 * Assert-based check for stripFabricatedEpsStubs. No framework.
 *   npx tsx scripts/test-earnings-stub-filter.ts
 *
 * Pinned against the live case that found this bug 2026-09-09: TD's earnings
 * feed attached an identical eps_estimate=eps_actual=0.27 stub to PEP, AME,
 * VRSN, KMX and GME for 2026-09-08, a date none of them actually report on.
 * CASY's real, distinct result on the same day must survive untouched.
 */

import assert from 'node:assert/strict';
import { stripFabricatedEpsStubs, mergeNasdaqIntoEarningsDay, mergeCalendarIntoSymbolEarnings, mergeNasdaqEpsHistory, applyReleaseEps, keepCachedNasdaqRows } from '../lib/market-data/calendar-days';
import { fetchNasdaqEarningsDay, type NasdaqEarningsRow } from '../lib/market-data/nasdaq-earnings-calendar';
import type { EarningsCalendar } from '../lib/finnhub/finnhub-client';
import type { EarningsCalendarItem } from '../lib/twelvedata/twelvedata-client';

function row(symbol: string, estimate: number | null, actual: number | null, surprise: number | null): EarningsCalendarItem {
  return { symbol, date: '2026-09-08', eps_estimate: estimate, eps_actual: actual, surprise };
}

const stubbed = [
  row('PEP', 0.27, 0.27, 0),
  row('AME', 0.27, 0.27, 0),
  row('VRSN', 0.27, 0.27, 0),
  row('KMX', 0.27, 0.27, 0),
  row('GME', 0.27, 0.27, 0),
  row('CASY', 6.6, 5.77, -12.58), // real, distinct result -- must survive untouched
];

const cleaned = stripFabricatedEpsStubs(stubbed);
const bySymbol = new Map(cleaned.map((r) => [r.symbol, r]));

for (const sym of ['PEP', 'AME', 'VRSN', 'KMX', 'GME']) {
  const r = bySymbol.get(sym)!;
  assert.equal(r.eps_estimate, null, `${sym} eps_estimate should be stripped`);
  assert.equal(r.eps_actual, null, `${sym} eps_actual should be stripped`);
  assert.equal(r.surprise, null, `${sym} surprise should be stripped`);
}

const casy = bySymbol.get('CASY')!;
assert.equal(casy.eps_estimate, 6.6, 'CASY real estimate must survive');
assert.equal(casy.eps_actual, 5.77, 'CASY real actual must survive');

// A single company landing exactly on estimate (no unrelated match) is real, not a stub.
const singleInline = [row('MSFT', 4.24, 4.24, 0), row('CASY', 6.6, 5.77, -12.58)];
const singleCleaned = stripFabricatedEpsStubs(singleInline);
assert.equal(singleCleaned.find((r) => r.symbol === 'MSFT')!.eps_actual, 4.24, 'lone in-line result must not be stripped');

// Two real companies landing on the same penny estimate the same day is ordinary.
const twoInline = [row('FAST', 0.33, 0.33, 0), row('TFIN', 0.33, 0.33, 0)];
for (const r of stripFabricatedEpsStubs(twoInline)) {
  assert.equal(r.eps_actual, 0.33, `${r.symbol}: a pair of in-line results must not be stripped`);
}

// The same figure on different days is not one batch.
const acrossDays = [
  { ...row('AAA', 0.5, 0.5, 0), date: '2026-09-08' },
  { ...row('BBB', 0.5, 0.5, 0), date: '2026-09-09' },
  { ...row('CCC', 0.5, 0.5, 0), date: '2026-09-10' },
];
for (const r of stripFabricatedEpsStubs(acrossDays)) {
  assert.equal(r.eps_actual, 0.5, `${r.symbol}: matches on different days must not be grouped`);
}

console.log('stripFabricatedEpsStubs: all assertions passed');

// ── 2026-10-01: the cloned-beat variant (estimate != actual) ─────────────────
// TD's 2026-09-30 feed gave DHR, HIG, CM and 24 more the same 4.08 / 4.40.
const sep30 = (symbol: string, est: number | null, act: number | null): EarningsCalendarItem =>
  ({ symbol, date: '2026-09-30', eps_estimate: est, eps_actual: act, surprise: est && act ? 7.84 : null, time: 'After Hours' });
const clones = ['DHR', 'HIG', 'CM', 'AEYE'].map((s) => sep30(s, 4.08, 4.4));
for (const r of stripFabricatedEpsStubs(clones)) {
  assert.equal(r.eps_actual, null, `${r.symbol}: a cloned beat must be stripped too`);
}

const nasdaq: NasdaqEarningsRow[] = [
  { symbol: 'MU', time: null, epsEstimate: 31.41, epsActual: 33.19, surprisePercent: 5.67 },
  { symbol: 'AEYE', time: 'AMC', epsEstimate: 0.1, epsActual: 0.12, surprisePercent: 20 },
  { symbol: 'FDS', time: 'BMO', epsEstimate: 4.35, epsActual: 4.52, surprisePercent: 3.91 },
];
const merged = mergeNasdaqIntoEarningsDay(
  [...clones, sep30('MU', null, 2.86), sep30('FDS', 4.35, 4.52)],
  nasdaq,
  '2026-09-30',
);
const m = new Map(merged.map((r) => [r.symbol, r]));
for (const sym of ['DHR', 'HIG', 'CM']) assert.ok(!m.has(sym), `${sym}: a clone Nasdaq does not list is dropped`);
assert.equal(m.get('AEYE')!.eps_actual, 0.12, 'a clone Nasdaq lists keeps the row with Nasdaq\'s numbers');
assert.equal(m.get('MU')!.eps_actual, 33.19, 'Nasdaq\'s actual beats TD\'s');
assert.equal(m.get('MU')!.eps_estimate, 31.41);
assert.equal(m.get('FDS')!.eps_actual, 4.52, 'a real lone TD row survives');

// Nasdaq down (empty answer): clones are blanked, not dropped, since nothing confirms either way.
const offline = mergeNasdaqIntoEarningsDay(clones, [], '2026-09-30');
assert.equal(offline.length, 4, 'without Nasdaq, clones are kept');
assert.ok(offline.every((r) => r.eps_actual == null), 'without Nasdaq, clones lose their numbers');

// ── Stock page: the calendar fills what the per-symbol feed lags on ─────────
const hist = (date: string, quarter: number, year: number, est: number, act: number | null): EarningsCalendar =>
  ({ date, epsEstimate: est, epsActual: act, hour: 'After Hours', quarter, year, revenueActual: null, revenueEstimate: null, symbol: 'MU' });
const muHistory = [hist('2026-06-24', 3, 2026, 20.69, 25.11), hist('2026-03-18', 2, 2026, 9.16, 12.2)];
const muCalendar: EarningsCalendarItem[] = [
  { symbol: 'MU', date: '2026-09-30', eps_estimate: 31.41, eps_actual: 33.19, time: '', nasdaq_confirmed: true },
  { symbol: 'MU', date: '2026-06-25', eps_estimate: 20.7, eps_actual: 25.11, time: 'AMC', nasdaq_confirmed: true },
  { symbol: 'MU', date: '2026-12-01', eps_estimate: 9.99, eps_actual: null, time: 'After Hours' }, // TD-only: ignored
];
const page = mergeCalendarIntoSymbolEarnings(muHistory, muCalendar, 'MU');
assert.equal(page.length, 3, 'one new report added, the matching one merged, the TD-only one skipped');
const sep = page.find((r) => r.date === '2026-09-30')!;
assert.equal(sep.epsActual, 33.19);
assert.equal(sep.quarter, 4, 'the new report is the quarter after the one before it');
assert.equal(sep.year, 2026);
assert.equal(sep.unconfirmed, false, 'a Nasdaq actual counts toward the beat/miss streak right away');
const jun = page.find((r) => r.quarter === 3)!;
assert.equal(jun.date, '2026-06-25', 'Nasdaq\'s date wins for the same report');
assert.equal(jun.hour, 'AMC');

console.log('mergeNasdaqIntoEarningsDay + mergeCalendarIntoSymbolEarnings: all assertions passed');

// ── 2026-11-18: an actual never pairs with the other source's estimate ──────
// NVDA's Nov 17 day was cached the next morning, before Nasdaq posted actuals:
// Nasdaq had the 2.49 estimate and no actual, TD had a wrong 1.24 actual, and
// the merge paired them into a "50% miss" email. NVDA really earned 2.68.
const nov17 = mergeNasdaqIntoEarningsDay(
  [
    { symbol: 'NVDA', date: '2026-11-17', time: '', eps_estimate: null, eps_actual: 1.24, surprise: null },
    { symbol: 'HD', date: '2026-11-17', time: '', eps_estimate: 3.72, eps_actual: 3.74, surprise: 0.52 },
  ],
  [
    { symbol: 'NVDA', time: 'AMC', epsEstimate: 2.49, epsActual: null, surprisePercent: null },
    { symbol: 'HD', time: 'BMO', epsEstimate: 3.86, epsActual: null, surprisePercent: null },
  ],
  '2026-11-17',
);
for (const r of nov17) {
  assert.equal(r.eps_actual, null, `${r.symbol}: TD's actual must not sit next to Nasdaq's estimate`);
  assert.equal(r.surprise, null, `${r.symbol}: nor TD's surprise`);
}
assert.equal(nov17.find((r) => r.symbol === 'NVDA')!.eps_estimate, 2.49, 'the estimate is still shown before results');
const nov17Later = mergeNasdaqIntoEarningsDay(
  [{ symbol: 'NVDA', date: '2026-11-17', time: '', eps_estimate: 2.4, eps_actual: 1.24, surprise: -48 }],
  [{ symbol: 'NVDA', time: null, epsEstimate: 2.47, epsActual: 2.68, surprisePercent: 8.5 }],
  '2026-11-17',
)[0];
assert.deepEqual([nov17Later.eps_estimate, nov17Later.eps_actual, nov17Later.surprise], [2.47, 2.68, 8.5], 'once Nasdaq posts, all three are Nasdaq\'s');
const onlyActual = mergeNasdaqIntoEarningsDay(
  [{ symbol: 'ZTO', date: '2026-11-17', time: '', eps_estimate: 0.5, eps_actual: 0.43, surprise: null }],
  [{ symbol: 'ZTO', time: null, epsEstimate: null, epsActual: 0.48, surprisePercent: null }],
  '2026-11-17',
)[0];
assert.equal(onlyActual.eps_estimate, null, 'Nasdaq\'s actual is not compared with TD\'s estimate either');

// Stock page: a calendar actual brings its own estimate; TD's history actual keeps its own pair.
const nvHist = [{ date: '2026-11-17', epsEstimate: 2.4, epsActual: 1.24, hour: '', quarter: 3, year: 2027, revenueActual: null, revenueEstimate: null, symbol: 'NVDA', unconfirmed: true }];
const nvPage = mergeCalendarIntoSymbolEarnings(nvHist, [{ symbol: 'NVDA', date: '2026-11-17', eps_estimate: 2.47, eps_actual: 2.68, time: 'AMC', nasdaq_confirmed: true }], 'NVDA')[0];
assert.deepEqual([nvPage.epsEstimate, nvPage.epsActual, nvPage.unconfirmed], [2.47, 2.68, false]);
const nvPending = mergeCalendarIntoSymbolEarnings(nvHist, [{ symbol: 'NVDA', date: '2026-11-17', eps_estimate: 2.49, eps_actual: null, time: 'AMC', nasdaq_confirmed: true }], 'NVDA')[0];
assert.deepEqual([nvPending.epsEstimate, nvPending.epsActual], [2.4, 1.24], 'no calendar actual: the history row keeps its own pair');

// Release EPS: the press release's adjusted figure fills a reported row until Nasdaq posts.
const release = { symbol: 'NVDA', reportDate: '2026-11-17', eps: { adjusted: 2.68, gaap: 2.7 } };
const day = [
  { symbol: 'NVDA', date: '2026-11-17', eps_estimate: 2.49, eps_actual: null, time: 'AMC', nasdaq_confirmed: true },
  { symbol: 'HD', date: '2026-11-17', eps_estimate: 3.86, eps_actual: 3.86, time: 'BMO', nasdaq_confirmed: true },
];
const filled = applyReleaseEps(day, new Map([['NVDA', release]]));
assert.deepEqual([filled[0].eps_actual, filled[0].eps_estimate, filled[0].eps_actual_source], [2.68, 2.49, 'release']);
assert.equal(filled[1], day[1], 'rows with an actual are left alone');
assert.equal(applyReleaseEps(day, new Map([['NVDA', { ...release, reportDate: '2026-08-26' }]]))[0].eps_actual, null, 'an older report\'s release is not this one');
assert.equal(applyReleaseEps([{ ...day[0], nasdaq_confirmed: false, time: '' }], new Map([['NVDA', release]]))[0].eps_actual, null, 'TD-only rows are not filled');

console.log('one source per EPS pair: all assertions passed');

// ── Estimated dates: Nasdaq rows with no timing and no actual are Zacks projections ──
const future = mergeNasdaqIntoEarningsDay(
  [{ symbol: 'JPM', date: '2026-11-04', time: 'Pre Market', eps_estimate: 5.8, eps_actual: null }],
  [
    { symbol: 'GOOG', time: null, epsEstimate: 2.95, epsActual: null, surprisePercent: null },
    { symbol: 'JPM', time: null, epsEstimate: 5.88, epsActual: null, surprisePercent: null },
    { symbol: 'KO', time: 'BMO', epsEstimate: 0.8, epsActual: null, surprisePercent: null },
  ],
  '2026-11-04',
);
const f = new Map(future.map((r) => [r.symbol, r]));
assert.equal(f.get('GOOG')!.date_estimated, true, 'no timing on Nasdaq = projected date');
assert.equal(f.get('JPM')!.date_estimated, true, 'TD\'s timing does not make Nasdaq\'s projection confirmed');
assert.equal(f.get('KO')!.date_estimated, false, 'a before-open time = the company announced it');
assert.equal(m.get('MU')!.date_estimated, false, 'a reported actual is never an estimate');
const estPage = mergeCalendarIntoSymbolEarnings([], [{ ...f.get('GOOG')! }], 'GOOG');
assert.equal(estPage[0].estimated, true, 'the stock page carries the flag');

console.log('estimated dates: all assertions passed');

// ── Stock histPage EPS history: Nasdaq's last 4 reports replace TwelveData's mixed basis ──
const hrow = (date: string, est: number | null, act: number | null, extra: Partial<EarningsCalendar> = {}): EarningsCalendar =>
  ({ date, epsEstimate: est, epsActual: act, hour: '', quarter: null, year: null, revenueActual: null, revenueEstimate: null, symbol: 'META', ...extra });
const metaRows = [
  hrow('2025-10-29', 6.67, 7.25),
  hrow('2026-01-23', 1.61, 1.87), // TD's invented duplicate
  hrow('2026-01-28', 8.21, 8.88),
  hrow('2026-04-28', 6.71, 5.1, { unconfirmed: true }), // a day off and GAAP
  hrow('2026-07-29', 7.1, 6.18),
  hrow('2026-10-21', 6.52, 7.4, { actualSource: 'release' }),
  hrow('2027-01-27', 8.4, null),
];
const nqHistory = [
  { date: '2026-10-21', estimate: 6.52, actual: 7.42 },
  { date: '2026-07-29', estimate: 7.1, actual: 6.18 },
  { date: '2026-04-29', estimate: 6.71, actual: 7.31 },
  { date: '2026-01-28', estimate: 8.21, actual: 8.88 },
];
const histPage = mergeNasdaqEpsHistory(metaRows, nqHistory, 'META');
const byDate = new Map(histPage.map((r) => [r.date, r]));
assert.ok(!byDate.has('2026-01-23'), 'a duplicate between Nasdaq reports is dropped');
assert.ok(!byDate.has('2026-04-28'), 'a misdated row takes Nasdaq\'s date');
assert.equal(byDate.get('2026-04-29')!.epsActual, 7.31, 'Nasdaq\'s adjusted actual replaces TD\'s GAAP one');
assert.equal(byDate.get('2026-04-29')!.unconfirmed, false);
assert.equal(byDate.get('2026-10-21')!.actualSource, undefined, 'Nasdaq\'s actual replaces the release figure');
assert.equal(byDate.get('2026-10-21')!.epsActual, 7.42);
assert.equal(byDate.get('2025-10-29')!.epsActual, 7.25, 'rows before Nasdaq\'s span are kept');
assert.equal(byDate.get('2027-01-27')!.epsEstimate, 8.4, 'the upcoming row is kept');
assert.equal(histPage.length, 6);
assert.equal(mergeNasdaqEpsHistory(metaRows, [], 'META'), metaRows, 'no Nasdaq history leaves the rows alone');
assert.equal(mergeNasdaqEpsHistory([], nqHistory, 'META').length, 4, 'reports with no TD row are added');

// NBIS 2026-11-20: TD dated Q1 May 7, Nasdaq May 13. Six days apart is still that report, not a new Q2.
const nbis = mergeNasdaqEpsHistory([
  hrow('2026-02-12', -0.6, -0.99, { quarter: 4, year: 2025 }),
  hrow('2026-05-07', 1.11, 1.22, { quarter: 1, year: 2026 }),
  hrow('2026-08-12', -0.86, -0.68, { quarter: 2, year: 2026 }),
], [{ date: '2026-05-13', estimate: -0.81, actual: -0.23 }, { date: '2026-08-12', estimate: -0.67, actual: -0.12 }], 'NBIS');
const nbisMay = nbis.find((r) => r.date === '2026-05-13')!;
assert.equal(nbis.length, 3, 'the misdated Q1 is replaced, not duplicated');
assert.equal(`${nbisMay.year}-Q${nbisMay.quarter}`, '2026-Q1', 'it keeps its quarter');
assert.equal(nbisMay.epsActual, -0.23);
assert.equal(nbis.filter((r) => r.quarter === 2 && r.year === 2026).length, 1, 'only one Q2');

console.log('Nasdaq EPS history: all assertions passed');

// ── 2026-12-18: Nasdaq stalled every request from Vercel. Each day was cached
// as if nobody reported, which wiped the PAYX and KBH rows for Dec 22. ──────
const dec22 = (symbol: string, extra: Partial<EarningsCalendarItem> = {}): EarningsCalendarItem =>
  ({ symbol, date: '2026-12-22', time: '', eps_estimate: null, eps_actual: null, ...extra });
const kept = keepCachedNasdaqRows(
  [dec22('TDCO'), dec22('PAYX')],
  [dec22('PAYX', { nasdaq_confirmed: true, eps_estimate: 1.23 }), dec22('KBH', { nasdaq_confirmed: true }), dec22('GONE')],
);
assert.deepEqual(kept.map((r) => r.symbol).sort(), ['KBH', 'PAYX', 'TDCO'], 'Nasdaq rows survive an outage, stale TD-only rows do not');
assert.equal(kept.find((r) => r.symbol === 'PAYX')!.eps_estimate, 1.23, 'the cached Nasdaq row beats a bare TD row');
assert.equal(keepCachedNasdaqRows([dec22('TDCO')], null).length, 1, 'nothing cached yet');

async function testNasdaqOutage() {
  const realFetch = globalThis.fetch;
  const realError = console.error;
  console.error = () => {};
  try {
    // Never answers, only ends when the caller aborts: what Vercel sees.
    globalThis.fetch = ((_url: string, init?: RequestInit) =>
      new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason)))) as typeof fetch;
    const guard = new Promise<string>((r) => setTimeout(() => r('hung'), 10_000));
    assert.equal(await Promise.race([fetchNasdaqEarningsDay('2026-12-22'), guard]), null, 'a stalled request gives up and reports failure');
    globalThis.fetch = (async () => new Response('', { status: 503 })) as typeof fetch;
    assert.equal(await fetchNasdaqEarningsDay('2026-12-22'), null, 'an error status is a failure, not a quiet day');
    globalThis.fetch = (async () => Response.json({ data: { rows: null } })) as typeof fetch;
    assert.deepEqual(await fetchNasdaqEarningsDay('2026-12-25'), [], 'a real quiet day is empty');
  } finally {
    globalThis.fetch = realFetch;
    console.error = realError;
  }
  console.log('Nasdaq outage: all assertions passed');
}
testNasdaqOutage().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
