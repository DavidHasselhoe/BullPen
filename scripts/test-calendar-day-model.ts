// Verifies buildDayModel: mine-first ordering, market-cap ranking of the rest,
// the cell cap + moreCount math and empty days. Then the day view's own rules.
import assert from 'node:assert/strict';
import { buildDayModel } from '../components/tools/calendar/day-model';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { startDay, validDay, tabDays, withMine, epsVerdict, earningsGroups, earningsSummary, nextRelease, isFirstLoad, hasFailed } from '../components/tools/calendar/day-view';
import { calendarAnswer } from '../components/tools/calendar/answer';
import { onePerCompany } from '../lib/market-data/calendar-share-classes';
import { parseCalendarPrefs } from '../lib/market-data/calendar-prefs';
import type { UnifiedEvent } from '../components/tools/calendar/types';

function ev(overrides: Pick<UnifiedEvent, 'symbol' | 'date' | 'type'> & Partial<UnifiedEvent>): UnifiedEvent {
  return { name: undefined, marketCap: null, logoUrl: null, raw: {} as never, ...overrides };
}

const weekDates = ['2026-08-03', '2026-08-04', '2026-08-05', '2026-08-06', '2026-08-07', '2026-08-08', '2026-08-09'];

const events: UnifiedEvent[] = [
  ev({ symbol: 'AAPL', date: '2026-08-04', type: 'earnings', marketCap: 3_000_000_000_000 }),
  ev({ symbol: 'MSFT', date: '2026-08-04', type: 'earnings', marketCap: 2_900_000_000_000 }),
  ev({ symbol: 'SMALLCO', date: '2026-08-04', type: 'earnings', marketCap: 1_000_000 }),
  ev({ symbol: 'MYHOLD', date: '2026-08-04', type: 'earnings', marketCap: 5_000_000 }),
  ev({ symbol: 'NOMKTCAP', date: '2026-08-04', type: 'ipo', marketCap: null }),
];

async function main() {
  // Busy day: my holding surfaces first, then the two mega-caps by market cap, rest overflow.
  const mySymbols = new Set(['MYHOLD']);
  const days = buildDayModel(events, weekDates, mySymbols, 3);
  const day = days.find((d) => d.date === '2026-08-04');
  if (!day) throw new Error('Expected a DayModel for 2026-08-04');
  if (day.total !== 5) throw new Error(`Expected total 5, got ${day.total}`);
  if (day.shown.length !== 3) throw new Error(`Expected 3 shown (cell limit), got ${day.shown.length}`);
  if (day.moreCount !== 2) throw new Error(`Expected moreCount 2, got ${day.moreCount}`);
  if (day.shown[0].symbol !== 'MYHOLD') throw new Error(`Expected MYHOLD shown first, got ${day.shown[0].symbol}`);
  if (day.shown[1].symbol !== 'AAPL' || day.shown[2].symbol !== 'MSFT') {
    throw new Error(`Expected AAPL then MSFT by market cap after MYHOLD, got ${day.shown.map((e) => e.symbol)}`);
  }
  if (day.mine.length !== 1 || day.others.length !== 4) {
    throw new Error(`Expected mine=1/others=4, got mine=${day.mine.length}/others=${day.others.length}`);
  }

  // Empty day.
  const emptyDay = days.find((d) => d.date === '2026-08-03');
  if (!emptyDay || emptyDay.total !== 0 || emptyDay.shown.length !== 0) {
    throw new Error('Expected an empty DayModel for 2026-08-03');
  }

  console.log('PASS: buildDayModel groups, ranks and caps correctly');

  // ── Per-type counts ────────────────────────────────────────────────────────
  const counted = days.find((d) => d.date === '2026-08-04')!;
  if (counted.typeCounts.earnings !== 4 || counted.typeCounts.ipo !== 1) {
    throw new Error(`Expected typeCounts earnings=4/ipo=1, got ${JSON.stringify(counted.typeCounts)}`);
  }
  console.log('PASS: typeCounts reports per-type totals');

  // ── Server day_totals win over what actually arrived ───────────────────────
  // The API caps rows per day, so a busy day sends fewer rows than it has.
  // "+N more" must reflect the real day, not the truncated array.
  const withTotals = buildDayModel(
    events,
    weekDates,
    new Set(),
    3,
    { '2026-08-04': { earnings: 120, ipo: 1 } },
  );
  const capped = withTotals.find((d) => d.date === '2026-08-04')!;
  if (capped.total !== 121) throw new Error(`Expected server total 121, got ${capped.total}`);
  if (capped.moreCount !== 118) throw new Error(`Expected moreCount 118, got ${capped.moreCount}`);
  if (capped.typeCounts.earnings !== 120) {
    throw new Error(`Expected typeCounts.earnings 120 from server, got ${capped.typeCounts.earnings}`);
  }
  console.log('PASS: server day_totals drive total/moreCount');

  // ── Ranking is stable across identical inputs ──────────────────────────────
  // Equal/absent market caps previously fell back to provider row order, which
  // reshuffled tiles between refetches.
  const shuffled = [...events].reverse();
  const a = buildDayModel(events, weekDates, new Set(), 10);
  const b = buildDayModel(shuffled, weekDates, new Set(), 10);
  const aOrder = a.find((d) => d.date === '2026-08-04')!.shown.map((e) => e.symbol).join(',');
  const bOrder = b.find((d) => d.date === '2026-08-04')!.shown.map((e) => e.symbol).join(',');
  if (aOrder !== bOrder) throw new Error(`Ranking not stable: ${aOrder} vs ${bOrder}`);
  console.log('PASS: ranking is stable regardless of input order');

  // ── Scale ──────────────────────────────────────────────────────────────────
  // A month of real per-day data is thousands of events. The previous
  // implementation re-filtered the whole list per date and sorted each day,
  // which is O(days x n); this must stay near-linear.
  const monthDates = Array.from({ length: 31 }, (_, i) => `2026-08-${String(i + 1).padStart(2, '0')}`);
  const bigEvents: UnifiedEvent[] = [];
  for (let i = 0; i < 5000; i++) {
    bigEvents.push(ev({
      symbol: `SYM${i}`,
      date: monthDates[i % monthDates.length],
      type: 'earnings',
      marketCap: (i * 7919) % 1_000_000,
    }));
  }
  const t0 = Date.now();
  const bigDays = buildDayModel(bigEvents, monthDates, new Set(['SYM42']), 3);
  const elapsed = Date.now() - t0;
  const totalAcross = bigDays.reduce((sum, d) => sum + d.total, 0);
  if (totalAcross !== 5000) throw new Error(`Expected all 5000 events bucketed, got ${totalAcross}`);
  for (const d of bigDays) {
    const caps = d.others.map((e) => e.marketCap ?? -1);
    for (let i = 1; i < caps.length; i++) {
      if (caps[i] > caps[i - 1]) throw new Error(`Day ${d.date} not ranked by market cap desc`);
    }
  }
  if (elapsed > 400) throw new Error(`5000 events across 31 days took ${elapsed}ms, expected well under 400ms`);
  console.log(`PASS: 5000 events x 31 days bucketed and ranked in ${elapsed}ms`);

  // ── The day view: which day opens, tabs, earnings groups ───────────────────
  const rep = (symbol: string, raw: object, marketCap = 1) =>
    ev({ symbol, date: '2026-08-04', type: 'earnings', marketCap, raw: raw as never });
  const model = (events: UnifiedEvent[], mine: string[] = [], totals?: Record<string, { earnings: number }>) =>
    buildDayModel(events, weekDates, new Set(mine), 3, totals);
  const tuesday = (...args: Parameters<typeof model>) => model(...args)[1];

  // Weekends open on the coming Monday.
  assert.equal(startDay('2026-12-03'), '2026-12-03');
  assert.equal(startDay('2026-12-05'), '2026-12-07');
  assert.equal(startDay('2026-12-06'), '2026-12-07');

  // Monday to Friday, plus a weekend day only when it has events or is the one selected.
  assert.equal(tabDays(model([]), '2026-08-04').length, 5);
  assert.equal(tabDays(model([]), '2026-08-08').length, 6);
  assert.equal(tabDays(model([ev({ symbol: 'X', date: '2026-08-09', type: 'splits' })]), '2026-08-04').length, 6);

  // Compared as displayed, in cents.
  assert.equal(epsVerdict({ eps_actual: 1.234, eps_estimate: 1.23 }), 'inline');
  assert.equal(epsVerdict({ eps_actual: 0.29, eps_estimate: 0.285 }), 'inline');
  assert.equal(epsVerdict({ eps_actual: 1.25, eps_estimate: 1.23 }), 'beat');
  assert.equal(epsVerdict({ eps_actual: -0.2, eps_estimate: -0.1 }), 'missed');
  assert.equal(epsVerdict({ eps_actual: null, eps_estimate: 1 }), null);

  // Upcoming: by time, empty groups left out, the user's stocks first. Past: one list.
  const reports = [rep('BIG', { time: 'BMO' }, 9), rep('MINE', { time: 'BMO' }, 2), rep('LATE', { time: 'After Hours' }), rep('TBA', { time: '' })];
  const shape = (past: boolean) => earningsGroups(tuesday(reports, ['MINE']), past).map((g) => [g.key, g.events.map((e) => e.symbol)]);
  assert.deepEqual(shape(false), [['before', ['MINE', 'BIG']], ['after', ['LATE']], ['unknown', ['TBA']]]);
  assert.deepEqual(shape(true), [['results', ['MINE', 'BIG', 'LATE', 'TBA']]]);

  // A missing result is neither a beat nor a miss, and upcoming days only count companies.
  const results = [rep('A', { eps_actual: 2, eps_estimate: 1 }), rep('B', { eps_actual: 1, eps_estimate: 2 }), rep('C', { eps_actual: null, eps_estimate: 1 })];
  assert.deepEqual(earningsSummary(tuesday(results), true), { total: 3, beat: 1, missed: 1 });
  assert.deepEqual(earningsSummary(tuesday(results), false), { total: 3, beat: 0, missed: 0 });
  // Only part of a busy day has loaded, so a beat count would be wrong.
  assert.deepEqual(earningsSummary(tuesday(results, [], { '2026-08-04': { earnings: 90 } }), true), { total: 90, beat: 0, missed: 0 });

  // The user's own stocks are asked for by name, so a small one the week's request left out joins the rest, once.
  const merged = withMine([rep('BIG', {}), ev({ symbol: 'WED', date: '2026-08-05', type: 'earnings' })], [rep('BIG', {}), rep('TINY', {})]);
  assert.deepEqual(merged.map((e) => e.symbol).sort(), ['BIG', 'TINY', 'WED']);

  // A company with several share classes is one company. Names are the feed's own, which spells them differently per class.
  const listing = (symbol: string, name: string, date = '2026-08-04') => ({ symbol, name, date });
  const kept = (...rows: ReturnType<typeof listing>[]) => onePerCompany(rows, (r) => r.date).map((r) => r.symbol);
  assert.deepEqual(kept(listing('BF.A', 'Brown Forman Corporation'), listing('BF.B', 'Brown Forman Corporation')), ['BF.B']);
  assert.deepEqual(kept(listing('GOOG', 'Alphabet Inc. Class C Common Stock'), listing('GOOGL', 'Alphabet Inc. Class A Common Stock')), ['GOOGL']);
  assert.deepEqual(kept(listing('GEF.B', 'Greif Inc. Class B Common Stock'), listing('GEF', 'Greif Inc. Class A Common Stock')), ['GEF']);
  assert.deepEqual(kept(listing('BATRA', 'Atlanta Braves Holdings, Inc.'), listing('BATRK', 'Atlanta Braves Holdings Inc. Series C Common Stock')), ['BATRA']);
  assert.deepEqual(kept(listing('LBTYB', 'Liberty Global Ltd.'), listing('LBTYA', 'Liberty Global Ltd. Class A Common Shares'), listing('LBTYK', 'Liberty Global Ltd.')), ['LBTYB']);
  // Different companies: a similar ticker or the same name alone is not enough, and other days are left alone.
  assert.equal(kept(listing('FOX', 'Fox Corporation Class B Common Stock'), listing('FOXF', 'Fox Factory Holding Corp.')).length, 2);
  assert.equal(kept(listing('FBP', 'First BanCorp.'), listing('FBNC', 'First Bancorp')).length, 2);
  assert.equal(kept(listing('GHC', 'Graham Holdings Co.'), listing('GHM', 'Graham Corporation')).length, 2);
  assert.equal(kept(listing('NEWA', ''), listing('NEWB', '')).length, 2);
  assert.equal(kept(listing('BF.A', 'Brown Forman Corporation'), listing('BF.B', 'Brown Forman Corporation', '2026-08-05')).length, 2);

  // The class someone owns replaces the one the general request picked. Owning both shows both.
  const goog = { ...rep('GOOG', {}), name: 'Alphabet Inc. Class C Common Stock' };
  const googl = { ...rep('GOOGL', {}), name: 'Alphabet Inc. Class A Common Stock' };
  const symbolsOf = (list: UnifiedEvent[]) => list.map((e) => e.symbol).sort();
  assert.deepEqual(symbolsOf(withMine([googl, rep('BIG', {})], [goog])), ['BIG', 'GOOG']);
  assert.deepEqual(symbolsOf(withMine([googl], [goog, googl])), ['GOOG', 'GOOGL']);
  assert.deepEqual(symbolsOf(withMine([{ ...googl, type: 'dividends' }], [goog])), ['GOOG', 'GOOGL']);
  console.log('PASS: one row per company, keeping the share class the user owns');

  // A day from the URL must exist, or no week contains it and the page never finishes loading.
  assert.equal(validDay('2026-12-03'), '2026-12-03');
  for (const bad of ['2026-02-31', '2026-13-01', 'soon', null]) assert.equal(validDay(bad), null);

  // Later than the selected day and not released yet.
  const release = (date: string) => ({ date, release_at: `${date}T12:30:00Z` }) as never;
  const releases = [release('2026-08-04'), release('2026-08-05'), release('2026-08-07')];
  assert.equal(nextRelease(releases, '2026-08-03', new Date('2026-08-06T00:00:00Z'))?.date, '2026-08-07');
  assert.equal(nextRelease(releases, '2026-08-07', new Date('2026-08-06T00:00:00Z')), null);
  console.log('PASS: day view rules');

  // The new page's headline: your own first, then the big ones, never a guessed date or a report already out.
  const due = (symbol: string, date: string, marketCap: number, raw: object = {}) => ev({ symbol, date, type: 'earnings', marketCap, raw: { eps_actual: null, eps_estimate: 1, ...raw } as never });
  const gdp = { id: 'gdp', kind: 'gdp', date: '2026-08-05', release_at: '2026-08-05T12:30:00Z' } as never;
  const claims = { id: 'claims', kind: 'claims', date: '2026-08-04', release_at: '2026-08-04T12:30:00Z' } as never;
  const answer = (list: UnifiedEvent[], mine: string[] = [], today = '2026-08-03', totals?: Record<string, { earnings: number }>) =>
    calendarAnswer(buildDayModel(list, weekDates, new Set(mine), 6, totals, [claims, gdp]), today, new Date(`${today}T10:00:00Z`));
  const week = [
    due('GUESS', '2026-08-04', 9e11, { date_estimated: true }), due('OUT', '2026-08-03', 8e11, { eps_actual: 2 }),
    due('BIG', '2026-08-06', 5e11), due('NEXT', '2026-08-04', 4e11), due('TINY', '2026-08-04', 1e9),
  ];
  const picks = (a: ReturnType<typeof calendarAnswer>) => [a.leads, a.companies.map((e) => e.symbol).join(), a.releases.map((e) => e.kind).join()];
  assert.deepEqual(picks(answer(week)), ['companies', 'NEXT,BIG', 'gdp']);
  assert.deepEqual(picks(answer(week, ['TINY'])), ['companies', 'TINY,BIG', 'gdp']);
  assert.deepEqual(picks(answer([due('TINY', '2026-08-04', 1e9)])), ['releases', 'TINY', 'gdp']);
  assert.deepEqual(picks(answer(week, [], '2026-08-06')), ['companies', 'BIG', '']); // days gone by drop out
  assert.deepEqual(picks(answer([], [], '2026-08-07')), ['none', '', '']);
  const done = answer([due('A', '2026-08-04', 5e11, { eps_actual: 2 }), due('B', '2026-08-05', 4e11, { eps_actual: 0.5 })], [], '2026-08-20');
  assert.deepEqual([done.past, done.count, done.results], [true, 2, { beat: 1, missed: 1 }]);
  assert.equal(answer([due('A', '2026-08-04', 5e11, { eps_actual: 2 })], [], '2026-08-20', { '2026-08-04': { earnings: 90 } }).results, null);
  console.log('PASS: calendar headline picks');

  // Someone who once switched the Earnings chip off has that saved; the chips are gone, so it must not hide anything.
  const saved = parseCalendarPrefs({ types: ['dividends'], scope: 'mine', economicKinds: ['jobs'] });
  assert.deepEqual(saved, { scope: 'mine', economicKinds: ['jobs'] });
  console.log('PASS: saved prefs drop the old type filter');

  // "Try again" on a failed request must not blank what is already on screen, and the error stays up while it retries.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const observer = new QueryObserver(client, { queryKey: ['x'], queryFn: () => Promise.reject(new Error('down')) });
  const stop = observer.subscribe(() => {});
  assert.deepEqual([isFirstLoad(observer.getCurrentResult()), hasFailed(observer.getCurrentResult())], [true, false]);
  await new Promise((done) => setTimeout(done, 20));
  assert.deepEqual([isFirstLoad(observer.getCurrentResult()), hasFailed(observer.getCurrentResult())], [false, true]);
  void observer.refetch();
  assert.equal(observer.getCurrentResult().isFetching, true);
  assert.deepEqual([isFirstLoad(observer.getCurrentResult()), hasFailed(observer.getCurrentResult())], [false, true]);
  stop();
  client.clear();
  console.log('PASS: retrying keeps the page and the error on screen');
}

main();
