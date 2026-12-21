/**
 * Per-day market-calendar data: fetching, caching, credit reservation.
 *
 * WHY THIS MODULE EXISTS
 *
 * TwelveData's /earnings_calendar truncates at exactly 1200 rows and silently
 * drops whole date buckets to fit, filling from the LATEST date backwards — so
 * a multi-day range loses its EARLIEST days with no error and a `status: "ok"`
 * body. Verified live 2026-08-10: requesting 2026-08-03..2026-08-07 returned
 * 1200 rows covering only Aug 4-7, while requesting Aug 3 alone returned 141
 * rows including PLTR, SNAP, VRTX, MAR and TSN. The calendar page was showing
 * 2 rows for a week that genuinely had hundreds.
 *
 * A single day never approaches the cap (busiest observed: 486), so this module
 * fetches earnings one day at a time and every caller goes through it. See the
 * cap warning on `getEarningsCalendarRange` in lib/twelvedata/twelvedata-client.ts.
 *
 * FETCH GRANULARITY IS DECOUPLED FROM CACHE GRANULARITY
 *
 * Everything is *cached* per day; not everything is *fetched* per day. Only
 * earnings has the volume to breach the cap — dividends/splits/IPOs are a
 * handful of rows per month, so fetching those per day would burn 40 credits
 * for an empty response 30 times over. Each fetch is exploded into per-day
 * cache entries regardless, so one splits request feeds the same per-day cache
 * a 53-request earnings sweep does, and week/month/list views all read the same
 * entries and only fill the delta when switching.
 *
 * Empty days are cached as `[]` on purpose: without that, a genuinely quiet day
 * is a permanent cache miss that re-fetches 40 credits on every single view.
 *
 * WHAT IS STORED
 *
 * Raw post-dedup provider rows, not the filtered/enriched API response. The
 * universe filter, market-cap attach, logo attach, sorting and capping are all
 * cheap and change independently — caching raw means changing the tiering or
 * the sort order doesn't cost 40 credits/day to re-derive, and one day entry
 * serves the calendar tool, the Discover widget, the daily brief, the earnings
 * email cron and the Instagram carousel.
 */

import {
  getEarningsCalendarRange,
  getDividendsCalendar,
  getSplitsCalendar,
  getIPOCalendar,
  earningsResponseLooksTruncated,
  reportDateToFiscalQuarter,
  TwelveDataRateLimitError,
  type EarningsCalendarItem,
  type DividendsCalendarItem,
  type SplitsCalendarItem,
  type IPOCalendarItem,
} from '@/lib/twelvedata/twelvedata-client';
import { fetchNasdaqEarningsDay, type NasdaqEarningsRow, type NasdaqEpsReport } from './nasdaq-earnings-calendar';
import { getCachedMany, getCachedManyStale, getCachedStale, setCached } from '@/lib/cache/market-data-cache';
import { tryReserveCredits, waitForCronCreditBudget } from '@/lib/twelvedata/credit-budget';
import { addDays, todayET } from '@/lib/dates/calendar-format';
import type { EarningsCalendar } from '@/lib/finnhub/finnhub-client';
import { recapKey, type EarningsRecap } from '@/lib/ai/earnings-recap';

export type CalendarKind = 'earnings' | 'dividends' | 'splits' | 'ipo';

export type CalendarRow =
  | EarningsCalendarItem
  | DividendsCalendarItem
  | SplitsCalendarItem
  | IPOCalendarItem;

/** Every calendar endpoint costs the same flat 40 credits regardless of range. */
export const CALENDAR_CREDITS_PER_REQUEST = 40;

/**
 * Max days an interactive request will fill live before giving up and
 * reporting `partial`. 8 × 40 = 320 credits, comfortably inside
 * CRON_CREDIT_SHARE (400) so the reservation is always actually grantable —
 * an unreservable cost is the failure mode documented in credit-budget.ts.
 */
export const MAX_LIVE_DAYS_PER_REQUEST = 8;

const COUNTRY = 'United States';

/**
 * How many days ahead of "today" get Nasdaq's free calendar (nasdaq-earnings-
 * calendar.ts) merged in on top of TD's /earnings_calendar. TD only confirms
 * dates ~3-6 weeks out (see calendarDayTtl below); verified live 2026-08-25
 * that this leaves the whole near-term window returning 0-2 US rows/day —
 * even known quarterly reporters (FDX, NKE) had no forward date anywhere in
 * TD's data — while Nasdaq's calendar returned 50+ rows for the same days,
 * including megacaps with real EPS estimates and BMO/AMC timing.
 *
 * Was 21 until 2026-10-01, on the theory TD covers the range beyond it. It
 * doesn't: 22-45 days out TD had 2 S&P 500 reporters cached, Nasdaq 344
 * (agreeing on both of TD's). Matches WARM_DAYS_FORWARD, the whole range the
 * cron keeps warm. Many of those dates are Zacks projections, which the rows
 * carry as date_estimated (see isEstimatedNasdaqDate).
 */
export const NASDAQ_MERGE_DAYS_AHEAD = 45;

/**
 * Rolling window the pre-warm cron keeps hot.
 *
 * `today - 7` covers "what just reported" (the list view's recent-past section
 * and the daily brief's yesterday lookup); `today + 45` covers this week, this
 * month and next month from any point in a month, plus the Instagram
 * carousel's next-week lookahead. Declared up here (rather than by
 * buildWarmPlan below, where it's mainly used) because NASDAQ_MERGE_DAYS_BACK
 * references WARM_DAYS_BACK too.
 */
export const WARM_DAYS_BACK = 7;
export const WARM_DAYS_FORWARD = 45;

/**
 * How many days *behind* "today" also get Nasdaq merged in. TD's calendar
 * degrades once a date is in the past — not just sparse like the near-future
 * case above, but actively wrong: verified live 2026-09-03 that a date one
 * day prior, which had shown real earnings (CSCO, PANW, IBM, ...) while it
 * was still today, returned only 5 unrelated OTC rows once re-queried after
 * the fact. nasdaq-earnings-calendar.ts's own file header already documents
 * a "PAST-DATE BONUS" (verified live 2026-08-22) — queried for an
 * already-happened date, the same endpoint returns real `eps`/`surprise`
 * alongside the original estimate — but this window never used it for
 * anything but future dates until now. Matches WARM_DAYS_BACK (the same
 * "recent past we still actively care about" window the pre-warm cron
 * uses) rather than calendarDayTtl's 3-day settle point, so Nasdaq keeps
 * backing up TD for the whole span still getting the aggressive 6-hour
 * refresh below.
 */
const NASDAQ_MERGE_DAYS_BACK = WARM_DAYS_BACK;

function dayDeltaFromToday(date: string, today: string): number {
  const delta = (Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000;
  return Number.isFinite(delta) ? Math.round(delta) : NaN;
}

function isWithinNasdaqMergeWindow(date: string, today: string): boolean {
  const delta = dayDeltaFromToday(date, today);
  return delta >= -NASDAQ_MERGE_DAYS_BACK && delta <= NASDAQ_MERGE_DAYS_AHEAD;
}

/**
 * Nasdaq's calendar mixes dates companies announced with Zacks' projections
 * from past reporting dates, and only its per-company page says which (GOOG on
 * 2026-11-04: "estimated... derived from an algorithm"). The calendar feed's
 * tell is timing: checked 2026-10-01 against that page for 29 upcoming S&P 500
 * rows, every one without a before-open/after-close time was a projection and
 * every one with a time was confirmed. A row with an actual has already reported.
 */
function isEstimatedNasdaqDate(row: NasdaqEarningsRow): boolean {
  return row.time == null && row.epsActual == null;
}

function mapNasdaqRowToEarningsItem(row: NasdaqEarningsRow, date: string): EarningsCalendarItem {
  return {
    symbol: row.symbol,
    name: row.name,
    date,
    time: row.time ?? '',
    nasdaq_confirmed: true,
    date_estimated: isEstimatedNasdaqDate(row),
    eps_estimate: row.epsEstimate,
    eps_actual: row.epsActual,
    revenue_estimate: null,
    revenue_actual: null,
    fiscal_quarter: undefined,
    surprise: row.surprisePercent,
  };
}

/** Below this many rows sharing the exact same (date, estimate, actual) we
 *  don't treat it as the fabricated-stub fingerprint — see stripFabricatedEpsStubs.
 *  3, not 2: every fabricated batch confirmed so far had 5 to 267 rows, while
 *  two real companies landing exactly on the same penny estimate on a busy
 *  reporting day is ordinary, and at 2 both lost their real numbers. */
const MIN_STUB_GROUP_SIZE = 3;

/**
 * TwelveData's earnings feed occasionally attaches a fabricated near-term
 * date to a company with a stub consensus figure instead of a real one, for
 * both /earnings_calendar and the per-symbol /earnings endpoint — verified
 * live 2026-09-09: PEP, AME, VRSN, KMX and GME all carried an identical
 * eps_estimate = eps_actual = 0.27 (surprise 0) for 2026-09-08, a date none
 * of them report on by their real historical cadence (confirmed against
 * each symbol's own earnings history), and Nasdaq's calendar — the near-
 * term source of truth this module merges in — has no entry for any of
 * them that day either. A single company landing exactly on estimate is
 * possible; several unrelated companies sharing the exact same estimate AND
 * actual, to the penny, with zero surprise, on the same day is not — that's
 * the fingerprint this strips. Blanks the eps fields rather than dropping
 * the row: we're confident the numbers are fake, not that the date itself
 * is (Nasdaq's absence is suggestive, not proof).
 *
 * Applied to TD's rows BEFORE merging with Nasdaq in
 * fetchEarningsDayWithNasdaqFill (not after) — nulling the fabricated field
 * first lets that merge's existing `existing.field ?? nRow.field` fallback
 * pull Nasdaq's real number in automatically, same as it already does for
 * any field TD came back empty for.
 */
export function stripFabricatedEpsStubs(rows: EarningsCalendarItem[]): EarningsCalendarItem[] {
  const fabricated = findFabricatedEps(rows);
  if (fabricated.size === 0) return rows;
  return rows.map((row) => (fabricated.has(row) ? blankEps(row) : row));
}

const blankEps = (row: EarningsCalendarItem): EarningsCalendarItem => ({ ...row, eps_estimate: null, eps_actual: null, surprise: null });

/**
 * Rows in a group of MIN_STUB_GROUP_SIZE+ sharing one (date, estimate,
 * actual). The first variant found (2026-09-09) had estimate = actual and
 * zero surprise; the far commoner one, found 2026-10-01, clones one real
 * company's beat onto dozens: 2026-09-30 gave DHR, HIG, CM and 24 others
 * the same 4.08 / 4.40, and every cached day back to mid-August had at
 * least one such batch (CSCO, IBM, BBY on Sep 1; BAC on Aug 27). Two real
 * companies on the same estimate and actual stay below the threshold.
 */
function findFabricatedEps(rows: EarningsCalendarItem[]): Set<EarningsCalendarItem> {
  const groups = new Map<string, EarningsCalendarItem[]>();
  for (const row of rows) {
    if (row.eps_estimate == null || row.eps_actual == null) continue;
    // Per date: the range path passes several days in one array, and the
    // fingerprint is "same figures on the same day", not across a week.
    const key = `${row.date}|${row.eps_estimate}|${row.eps_actual}`;
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  const fabricated = new Set<EarningsCalendarItem>();
  for (const group of groups.values()) {
    if (group.length >= MIN_STUB_GROUP_SIZE) for (const row of group) fabricated.add(row);
  }
  return fabricated;
}

/**
 * One earnings day: TD's rows (or a cached day being repaired) merged with
 * Nasdaq's rows for the same date. Pure, so the live fetch and a cache
 * repair (the one-off script lives in git history) run the same logic.
 *
 * A row in a fabricated batch loses its numbers, and when Nasdaq answered for
 * the day and does not list the company, the row goes entirely: a cloned row
 * nobody else confirms has a made-up date too (DHR does not report on
 * Sep 30). Nasdaq's EPS beats TD's for any symbol both list, because TD's
 * calendar actuals are the ones getting cloned and misfiled (MU's Sep 30
 * report was cached as $2.86 against Nasdaq's $33.19).
 */
export function mergeNasdaqIntoEarningsDay(
  tdRowsRaw: EarningsCalendarItem[],
  nasdaqRows: NasdaqEarningsRow[],
  date: string
): EarningsCalendarItem[] {
  const listed = new Set(nasdaqRows.map((r) => r.symbol));
  const fabricated = findFabricatedEps(tdRowsRaw);

  const bySymbol = new Map<string, EarningsCalendarItem>();
  for (const row of tdRowsRaw) {
    if (!row.symbol) continue;
    const sym = row.symbol.toUpperCase();
    if (!fabricated.has(row)) bySymbol.set(sym, row);
    else if (listed.size === 0 || listed.has(sym)) bySymbol.set(sym, blankEps(row));
  }

  for (const nRow of nasdaqRows) {
    const existing = bySymbol.get(nRow.symbol);
    if (!existing) {
      bySymbol.set(nRow.symbol, mapNasdaqRowToEarningsItem(nRow, date));
      continue;
    }
    // EPS is one unit from one source. Mixed per field, a day cached before
    // Nasdaq posted its actuals paired TD's wrong actual with Nasdaq's estimate:
    // NVDA Nov 17, 2026 went out as $1.24 vs $2.49 "missed by 50%" (really $2.68).
    // TD's estimate only fills in while neither side has an actual to compare.
    const nasdaqReported = nRow.epsActual != null;
    bySymbol.set(nRow.symbol, {
      ...existing,
      name: existing.name || nRow.name,
      time: existing.time || nRow.time || '',
      eps_estimate: nasdaqReported ? nRow.epsEstimate : nRow.epsEstimate ?? existing.eps_estimate,
      eps_actual: nRow.epsActual,
      surprise: nRow.surprisePercent,
      nasdaq_confirmed: true,
      date_estimated: isEstimatedNasdaqDate(nRow),
    });
  }

  return [...bySymbol.values()];
}

/**
 * Merges TD's /earnings_calendar rows with Nasdaq's free calendar for one
 * day, near-term future or recent past (see mergeNasdaqIntoEarningsDay for
 * the rules). TD stays the base row for any symbol it has, so revenue
 * fields Nasdaq's feed doesn't carry are kept; Nasdaq adds any symbol TD is
 * missing, fills `time` (TD returns "" on effectively every row), and its
 * EPS, including a past date's actual via the "PAST-DATE BONUS" (see
 * nasdaq-earnings-calendar.ts's file header), wins. Nasdaq's own fetch fails soft (see
 * its file header), so a scrape breakage degrades this to TD's rows plus the
 * Nasdaq rows already cached for the day (fabricated fields still stripped,
 * just left blank instead of backfilled), never a thrown error.
 */
async function fetchEarningsDayWithNasdaqFill(date: string): Promise<ProviderResult> {
  const [tdRowsRaw, nasdaqRows] = await Promise.all([
    getEarningsCalendarRange(date, date, COUNTRY),
    fetchNasdaqEarningsDay(date),
  ]);
  if (nasdaqRows) return { rows: mergeNasdaqIntoEarningsDay(tdRowsRaw, nasdaqRows, date), nasdaqDown: false };
  const cached = await getCachedStale<EarningsCalendarItem[]>(calendarDayKey('earnings', date));
  return { rows: keepCachedNasdaqRows(mergeNasdaqIntoEarningsDay(tdRowsRaw, [], date), cached), nasdaqDown: true };
}

interface ProviderResult {
  rows: CalendarRow[];
  /** Nasdaq was needed for this day and did not answer. */
  nasdaqDown: boolean;
}

/** Nasdaq did not answer: its rows from the last good fetch stay, over TD's bare ones. Pure. */
export function keepCachedNasdaqRows(fresh: EarningsCalendarItem[], cached: EarningsCalendarItem[] | null): EarningsCalendarItem[] {
  return mergeSettledEarningsDay(fresh, (cached ?? []).filter(isNasdaqConfirmed));
}

/**
 * Merges a fresh earnings fetch for a day that has already happened (or is
 * happening today) with whatever was cached before, keyed by symbol.
 * TwelveData's /earnings_calendar is a forward-looking "scheduled events"
 * feed, not a stable historical record — verified live 2026-09-03: a date
 * one day in the past that had shown real earnings (CSCO, PANW, IBM, ...)
 * during the day itself returned only a handful of unrelated OTC rows once
 * re-fetched after the day ended. Before this fix, that response replaced
 * the cache wholesale via setCached, silently wiping the day's real entries
 * — exactly the "yesterday's earnings disappeared" symptom reported live.
 * A company that already reported doesn't stop having reported because a
 * later fetch didn't include it, so for a day at or before today, a
 * re-fetch may only add or update rows, never drop one seen before.
 */
function mergeSettledEarningsDay(
  existing: EarningsCalendarItem[] | null,
  fresh: EarningsCalendarItem[]
): EarningsCalendarItem[] {
  if (!existing || existing.length === 0) return fresh;
  const bySymbol = new Map<string, EarningsCalendarItem>();
  for (const row of existing) if (row.symbol) bySymbol.set(row.symbol.toUpperCase(), row);
  for (const row of fresh) if (row.symbol) bySymbol.set(row.symbol.toUpperCase(), row);
  return [...bySymbol.values()];
}

/**
 * Rows to request per dividends call. A weekday has up to ~1,000 US ex-dividend
 * events (funds and OTC included), far past the 100-row default. See the
 * warning on getDividendsCalendar. Deliberately not applied to the other three endpoints:
 * earnings ignores it, splits breaks on it.
 */
const DIVIDENDS_OUTPUTSIZE = 5000;

/**
 * Kinds that must be fetched one day at a time because a multi-day request
 * gets truncated and silently loses whole days.
 *   earnings  — hard 1200-row cap, drops the earliest days (the original bug).
 *   dividends — up to ~1,000 rows/day; a range shares one cap across all days,
 *               so Aug 3-7 collapsed to Aug 7 only.
 * Splits and IPOs are low-volume enough to fetch as one range.
 */
const PER_DAY_KINDS: ReadonlySet<CalendarKind> = new Set<CalendarKind>(['earnings', 'dividends']);

// ── Cache keys ───────────────────────────────────────────────────────────────

/**
 * Earnings and dividends are fetched for the US only. Dividend days cached
 * before 2026-12-03 have no US in their key and hold foreign listings.
 */
export function calendarDayKey(kind: CalendarKind, date: string): string {
  return kind === 'earnings' || kind === 'dividends'
    ? `calendar-day:${kind}:US:${date}`
    : `calendar-day:${kind}:${date}`;
}

function dataTypeFor(kind: CalendarKind): string {
  return `calendar_day_${kind}`;
}

// ── TTL policy ───────────────────────────────────────────────────────────────

const DAY = 24 * 60 * 60;

/**
 * How long a given day's rows stay fresh. Past days settle permanently once
 * actuals have landed; future days keep moving as companies confirm dates
 * (TwelveData only publishes confirmed dates ~3-6 weeks out).
 */
export function calendarDayTtl(date: string, today: string = todayET()): number {
  const dayDelta = Math.round(
    (Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000
  );
  if (!Number.isFinite(dayDelta)) return DAY;
  if (dayDelta < -3) return 90 * DAY;   // settled: actuals in, date can no longer move
  if (dayDelta <= 0) return 6 * 60 * 60; // recent past / today: eps_actual fills in intraday
  if (dayDelta <= 7) return 12 * 60 * 60; // near future: confirmations occasionally shift
  return DAY;                             // further out: new confirmations land continuously
}

// ── Date helpers ─────────────────────────────────────────────────────────────

/** Inclusive list of YYYY-MM-DD dates from `from` to `to`. */
export function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  if (Date.parse(`${to}T12:00:00Z`) < Date.parse(`${from}T12:00:00Z`)) return out;
  let cur = from;
  // Bounded so a malformed range can never spin: ~1 year of days.
  for (let i = 0; i < 400 && Date.parse(`${cur}T12:00:00Z`) <= Date.parse(`${to}T12:00:00Z`); i++) {
    out.push(cur);
    cur = addDays(cur, 1);
  }
  return out;
}

/** The date field that decides which day a row belongs to, per kind. */
function rowDate(kind: CalendarKind, row: CalendarRow): string {
  if (kind === 'dividends') return (row as DividendsCalendarItem).ex_dividend_date;
  return (row as EarningsCalendarItem | SplitsCalendarItem | IPOCalendarItem).date;
}

// ── Provider fetch ───────────────────────────────────────────────────────────

async function fetchFromProvider(
  kind: CalendarKind,
  from: string,
  to: string,
  today: string
): Promise<ProviderResult> {
  const only = (rows: CalendarRow[]): ProviderResult => ({ rows, nasdaqDown: false });
  switch (kind) {
    case 'earnings':
      // Earnings is always fetched one day at a time (see PER_DAY_KINDS), so
      // from === to here — the merge only ever targets a single real day.
      if (from === to && isWithinNasdaqMergeWindow(from, today)) {
        return fetchEarningsDayWithNasdaqFill(from);
      }
      // Outside the merge window there's no Nasdaq row to fall back to, so a
      // fabricated field just ends up blank rather than backfilled.
      // ponytail: a blanked clone keeps its (likely fake) date here, and a past
      // day's merge with its cached rows keeps it too. Drop instead if they show up.
      return only(stripFabricatedEpsStubs(await getEarningsCalendarRange(from, to, COUNTRY)));
    case 'dividends':
      return only(await getDividendsCalendar(from, to, DIVIDENDS_OUTPUTSIZE));
    case 'splits':
      return only(await getSplitsCalendar(from, to));
    case 'ipo':
      return only(await getIPOCalendar(from, to));
  }
}

/**
 * Fetch one unit of work and write every day it covers to the cache —
 * including days that came back empty, so a quiet day is a cache hit rather
 * than a permanent miss.
 *
 * `splitOnTruncation` re-fetches day-by-day when the response looks capped.
 * Earnings is already fetched per day so this only ever fires for the
 * multi-day kinds, guarding against the same bug appearing on another endpoint
 * as volumes grow.
 */
async function fetchAndCacheUnit(
  kind: CalendarKind,
  from: string,
  to: string,
  today: string
): Promise<{ byDate: Map<string, CalendarRow[]>; nasdaqDown: boolean }> {
  const { rows, nasdaqDown } = await fetchFromProvider(kind, from, to, today);
  const dates = datesBetween(from, to);

  const byDate = new Map<string, CalendarRow[]>();
  for (const d of dates) byDate.set(d, []);
  for (const row of rows) {
    const d = rowDate(kind, row);
    if (!d) continue;
    const bucket = byDate.get(d);
    if (bucket) bucket.push(row);
    else byDate.set(d, [row]); // provider returned a date outside the request; keep it
  }

  // Re-split guard. Only fires on a genuinely cap-sized response — see
  // earningsResponseLooksTruncated for why a bucket-count-only heuristic is
  // wrong here (most days legitimately have zero IPOs or splits, and treating
  // that as truncation re-fetched a sparse feed day by day for nothing).
  const bucketsWithRows = [...byDate.values()].filter((v) => v.length > 0).length;
  if (from !== to && earningsResponseLooksTruncated(rows.length, bucketsWithRows, from, to)) {
    console.error(
      `[calendar-days] ${kind} ${from}..${to} looks truncated (${rows.length} rows, ` +
      `${bucketsWithRows} non-empty buckets). Re-fetching day by day.`
    );
    // Seed with what the range call did return so a budget-limited re-split
    // degrades to "some days refined" rather than losing everything.
    const perDay = new Map<string, CalendarRow[]>(byDate);
    for (const d of dates) {
      if (!(await tryReserveCredits(CALENDAR_CREDITS_PER_REQUEST))) break;
      const day = await fetchAndCacheUnit(kind, d, d, today);
      for (const [k, v] of day.byDate) perDay.set(k, v);
    }
    return { byDate: perDay, nasdaqDown };
  }

  await Promise.all(
    [...byDate.entries()].map(async ([date, dayRows]) => {
      let rowsToWrite = dayRows;
      if (kind === 'earnings' && dayDeltaFromToday(date, today) <= 0) {
        const existing = await getCachedStale<EarningsCalendarItem[]>(calendarDayKey(kind, date));
        rowsToWrite = mergeSettledEarningsDay(existing, dayRows as EarningsCalendarItem[]);
        byDate.set(date, rowsToWrite);
      }
      return setCached(
        calendarDayKey(kind, date),
        '_market',
        dataTypeFor(kind),
        rowsToWrite,
        // Without Nasdaq a past day has no actuals yet, so it must not settle for 90 days.
        nasdaqDown ? Math.min(calendarDayTtl(date, today), DAY) : calendarDayTtl(date, today)
      );
    })
  );

  return { byDate, nasdaqDown };
}

// ── Public reads ─────────────────────────────────────────────────────────────

export interface CalendarRangeResult<T = CalendarRow> {
  byDate: Map<string, T[]>;
  /** Days we could not fill on this request (budget exhausted or fetch failed). */
  missingDates: string[];
  /** True when `missingDates` is non-empty — the caller should surface a fill-in state. */
  partial: boolean;
}

interface RangeOpts {
  /** Set false to read cache only and never spend credits (cron freshness checks). */
  allowFetch?: boolean;
  /** Override "today" for TTL bucketing. Tests only. */
  today?: string;
}

/**
 * Cache-first read over an inclusive date range.
 *
 * Reads every day in one batched query, then fills up to
 * MAX_LIVE_DAYS_PER_REQUEST missing days live under a single upfront credit
 * reservation. Fetches run in parallel — sequential would blow the function's
 * time budget on a cold month.
 */
export async function getCalendarRange<T = CalendarRow>(
  kind: CalendarKind,
  from: string,
  to: string,
  opts: RangeOpts = {}
): Promise<CalendarRangeResult<T>> {
  const result = await readCalendarRange<T>(kind, from, to, opts);
  // Every earnings read (the calendar API, the earnings-today notification,
  // the Daily Brief) goes through here, so one provider-disagreement fix covers all.
  if (kind !== 'earnings') return result;
  return withReleaseEps(await withMisdatedEarningsDropped(result, from, to), opts.today ?? todayET());
}

/** How long after a report the press release stands in for Nasdaq's actual, which usually lands the next day. */
const RELEASE_EPS_DAYS = 4;

/**
 * Fills a reported, Nasdaq-listed row's missing actual with the adjusted EPS
 * from the company's press release (the earnings recap's `eps`, checked by
 * parseReleaseEps), so the stock page, the streak, emails and the brief show
 * the beat or miss the evening it happens instead of the morning after. It is
 * the same adjusted basis as Nasdaq's estimate, and Nasdaq's own actual
 * replaces it once posted. Pure.
 */
export function applyReleaseEps(
  rows: EarningsCalendarItem[],
  recaps: Map<string, Pick<EarningsRecap, 'reportDate' | 'eps'>>,
): EarningsCalendarItem[] {
  return rows.map((r) => {
    if (r.eps_actual != null || !isNasdaqConfirmed(r) || r.date_estimated) return r;
    const recap = recaps.get(r.symbol?.toUpperCase());
    // Same report when within the misdated-feed window: a row dated a day early is still this release.
    if (!recap?.eps || !(Math.abs(dayDeltaFromToday(r.date, recap.reportDate)) <= MISDATED_WINDOW_DAYS)) return r;
    return { ...r, eps_actual: recap.eps.adjusted, surprise: null, eps_actual_source: 'release' };
  });
}

async function withReleaseEps<T>(result: CalendarRangeResult<T>, today: string): Promise<CalendarRangeResult<T>> {
  const recent = [...result.byDate.keys()].filter((d) => d <= today && d >= addDays(today, -RELEASE_EPS_DAYS));
  const pending = new Set<string>();
  for (const d of recent) {
    for (const r of (result.byDate.get(d) ?? []) as unknown as EarningsCalendarItem[]) {
      if (r.eps_actual == null && isNasdaqConfirmed(r) && !r.date_estimated && r.symbol) pending.add(r.symbol.toUpperCase());
    }
  }
  if (!pending.size) return result;
  const stored = await getCachedMany<EarningsRecap>([...pending].map(recapKey));
  const recaps = new Map([...stored.values()].map((r) => [r.symbol.toUpperCase(), r]));
  if (!recaps.size) return result;
  for (const d of recent) {
    result.byDate.set(d, applyReleaseEps((result.byDate.get(d) ?? []) as unknown as EarningsCalendarItem[], recaps) as unknown as T[]);
  }
  return result;
}

async function readCalendarRange<T = CalendarRow>(
  kind: CalendarKind,
  from: string,
  to: string,
  opts: RangeOpts = {}
): Promise<CalendarRangeResult<T>> {
  const { allowFetch = true, today = todayET() } = opts;
  const dates = datesBetween(from, to);
  const keys = dates.map((d) => calendarDayKey(kind, d));

  const cached = await getCachedMany<T[]>(keys);
  const byDate = new Map<string, T[]>();
  const missing: string[] = [];

  for (const d of dates) {
    const hit = cached.get(calendarDayKey(kind, d));
    if (hit) byDate.set(d, hit);
    else missing.push(d);
  }

  if (missing.length === 0) {
    return { byDate, missingDates: missing, partial: false };
  }

  // Fall back to stale entries rather than rendering empty days: a slightly
  // older calendar beats a blank one.
  const withStale = async () => {
    const stale = await getCachedManyStale<T[]>(missing.map((d) => calendarDayKey(kind, d)));
    for (const d of missing) {
      const hit = stale.get(calendarDayKey(kind, d));
      if (hit) byDate.set(d, hit);
    }
    const stillMissing = missing.filter((d) => !byDate.has(d));
    return { byDate, missingDates: stillMissing, partial: stillMissing.length > 0 };
  };

  // Cache-only readers (the stock page's Earnings card, the watchlist, Bull)
  // take an expired day as it is. The last few days live 6h and the warm cron
  // runs once a day, so they spent most of every day expired, and Amazon's
  // Oct 29 report vanished from its own stock page the morning after.
  if (!allowFetch) return withStale();

  // Group the missing days into fetch units. Truncation-prone kinds go one day
  // per request; the sparse ones take a whole contiguous span at once.
  const units: Array<{ from: string; to: string }> = PER_DAY_KINDS.has(kind)
    ? missing.slice(0, MAX_LIVE_DAYS_PER_REQUEST).map((d) => ({ from: d, to: d }))
    : [{ from: missing[0], to: missing[missing.length - 1] }];

  // Budget is tight: don't contribute to an account-wide rate-limit breach.
  const reserved = await tryReserveCredits(units.length * CALENDAR_CREDITS_PER_REQUEST);
  if (!reserved) return withStale();

  const results = await Promise.allSettled(
    units.map((u) => fetchAndCacheUnit(kind, u.from, u.to, today))
  );

  for (const r of results) {
    if (r.status !== 'fulfilled') {
      if (r.reason instanceof TwelveDataRateLimitError) {
        console.warn(`[calendar-days] ${kind} rate-limited during live fill`);
      } else {
        console.error(`[calendar-days] ${kind} live fill failed:`, r.reason);
      }
      continue;
    }
    for (const [d, rows] of r.value.byDate) {
      if (dates.includes(d)) byDate.set(d, rows as T[]);
    }
  }

  const stillMissing = dates.filter((d) => !byDate.has(d));
  return { byDate, missingDates: stillMissing, partial: stillMissing.length > 0 };
}

/** How far apart two listings of one company can be and still be the same report. */
const MISDATED_WINDOW_DAYS = 4;

/** Rows cached before nasdaq_confirmed existed: only Nasdaq's mapping writes BMO/AMC (TD writes "Pre Market" / "After Hours" / ""). */
export function isNasdaqConfirmed(row: EarningsCalendarItem): boolean {
  return row.nasdaq_confirmed === true || row.time === 'BMO' || row.time === 'AMC';
}

/**
 * Drops a TwelveData-only earnings row when Nasdaq's calendar lists the same
 * company on a nearby different date. Each day is merged in isolation, so a
 * provider disagreeing on the date used to show the company twice. Verified
 * live 2026-09-24: TD had JPM on Mon Oct 12 (Columbus Day, banks do not
 * report) and BAC on Oct 13 after hours; Nasdaq had JPM on Tue Oct 13 with
 * GS and C, and BAC on Oct 14 before the open, which is when BAC reports.
 * Nasdaq wins because it carries the estimate and timing TD leaves blank.
 * Rows both sources agree on, and days outside Nasdaq's merge window (no
 * confirmed rows at all), are untouched. Mutates and returns `byDate`.
 */
export function dropMisdatedEarnings(byDate: Map<string, EarningsCalendarItem[]>): Map<string, EarningsCalendarItem[]> {
  const confirmedDates = new Map<string, string[]>();
  for (const [date, rows] of byDate) {
    for (const r of rows) {
      if (!isNasdaqConfirmed(r)) continue;
      const sym = r.symbol.toUpperCase();
      confirmedDates.set(sym, [...(confirmedDates.get(sym) ?? []), date]);
    }
  }
  for (const [date, rows] of byDate) {
    const kept = rows.filter((r) => {
      if (isNasdaqConfirmed(r)) return true;
      const others = confirmedDates.get(r.symbol.toUpperCase());
      return !others?.some((d) => d !== date && Math.abs(dayDeltaFromToday(d, date)) <= MISDATED_WINDOW_DAYS);
    });
    if (kept.length !== rows.length) byDate.set(date, kept);
  }
  return byDate;
}

/**
 * Earnings range read with the misdated-duplicate pass applied. Reads the
 * cached days just outside the range too (cache only, no credits) so a
 * duplicate split across the range edge is caught, then returns only the
 * days asked for.
 */
async function withMisdatedEarningsDropped<T>(result: CalendarRangeResult<T>, from: string, to: string): Promise<CalendarRangeResult<T>> {
  const outside = [
    ...datesBetween(addDays(from, -MISDATED_WINDOW_DAYS), addDays(from, -1)),
    ...datesBetween(addDays(to, 1), addDays(to, MISDATED_WINDOW_DAYS)),
  ];
  const neighbours = await getCachedMany<EarningsCalendarItem[]>(outside.map((d) => calendarDayKey('earnings', d)));
  const all = new Map(result.byDate as unknown as Map<string, EarningsCalendarItem[]>);
  for (const d of outside) {
    const hit = neighbours.get(calendarDayKey('earnings', d));
    if (hit) all.set(d, hit);
  }
  dropMisdatedEarnings(all);
  for (const d of result.byDate.keys()) result.byDate.set(d, all.get(d) as unknown as T[]);
  return result;
}

/** Cache-first single day. Returns [] for a genuinely empty day, null if unfillable. */
export async function getCalendarDay<T = CalendarRow>(
  kind: CalendarKind,
  date: string,
  opts: RangeOpts = {}
): Promise<T[] | null> {
  const { byDate } = await getCalendarRange<T>(kind, date, date, opts);
  return byDate.get(date) ?? null;
}

// ── Cron warm plan ───────────────────────────────────────────────────────────

export interface WarmUnit {
  kind: CalendarKind;
  from: string;
  to: string;
}

/**
 * Deterministic, stable-order unit list. Derived from `today` alone so a
 * batch index maps to the same slice for the whole run, exactly as the
 * symbol-indexed prefetch cron requires of its own batching.
 */
export function buildWarmPlan(today: string = todayET()): WarmUnit[] {
  const from = addDays(today, -WARM_DAYS_BACK);
  const to = addDays(today, WARM_DAYS_FORWARD);
  const days = datesBetween(from, to);

  const units: WarmUnit[] = [];

  // Truncation-prone kinds get one unit per day — the whole reason this module
  // exists. Kept in PER_DAY_KINDS order so the plan is stable and readable.
  for (const d of days) units.push({ kind: 'earnings', from: d, to: d });
  for (const d of days) units.push({ kind: 'dividends', from: d, to: d });

  // Splits and IPOs: a handful of rows across the whole window, one unit each.
  units.push({ kind: 'splits', from, to });
  units.push({ kind: 'ipo', from, to });

  return units;
}

/**
 * Warm exactly one unit, reserving its credits first. Skips when every day the
 * unit covers is already fresh, which makes a same-day re-run of the workflow
 * nearly free and lets settled past days (90-day TTL) be skipped forever.
 */
export async function warmCalendarUnit(
  unit: WarmUnit,
  today: string = todayET()
): Promise<{ warmed: number; skipped: boolean; nasdaqDown?: boolean }> {
  const dates = datesBetween(unit.from, unit.to);
  const keys = dates.map((d) => calendarDayKey(unit.kind, d));
  const cached = await getCachedMany<CalendarRow[]>(keys);

  if (cached.size === dates.length) return { warmed: 0, skipped: true };

  await waitForCronCreditBudget(CALENDAR_CREDITS_PER_REQUEST);
  const { byDate, nasdaqDown } = await fetchAndCacheUnit(unit.kind, unit.from, unit.to, today);
  return { warmed: byDate.size, skipped: false, nasdaqDown };
}

// ── Stock page ───────────────────────────────────────────────────────────────

/**
 * Folds a company's Nasdaq-confirmed calendar rows into its per-symbol
 * /earnings history for the stock page. That feed lags: on 2026-10-01 MU's
 * had nothing after Jun 24, while the market calendar had its Sep 30 report
 * from Nasdaq. A calendar row within MISDATED_WINDOW_DAYS of a history row is
 * the same report and corrects its date, estimate, actual and timing;
 * otherwise it is added, one fiscal quarter after the history row before it.
 * TD-only calendar rows are skipped, they are what gets fabricated.
 */
export function mergeCalendarIntoSymbolEarnings(
  history: EarningsCalendar[],
  calendarRows: EarningsCalendarItem[],
  symbol: string,
): EarningsCalendar[] {
  const rows = [...history];
  for (const c of calendarRows) {
    if (!isNasdaqConfirmed(c)) continue;
    const i = rows.findIndex((r) => Math.abs(dayDeltaFromToday(r.date, c.date)) <= MISDATED_WINDOW_DAYS);
    const base = i >= 0 ? rows[i] : newHistoryRow(rows, c.date, symbol);
    // EPS stays a pair from one source (see mergeNasdaqIntoEarningsDay). A
    // calendar actual is Nasdaq's or the company's release, so it needs no
    // filing match before it counts toward the beat/miss streak.
    const eps = c.eps_actual != null
      ? { epsEstimate: c.eps_estimate ?? null, epsActual: c.eps_actual, unconfirmed: false, actualSource: c.eps_actual_source }
      : base.epsActual != null
        ? {}
        : { epsEstimate: c.eps_estimate ?? base.epsEstimate };
    const merged: EarningsCalendar = {
      ...base,
      ...eps,
      date: c.date,
      hour: c.time || base.hour,
      estimated: c.date_estimated,
    };
    if (i >= 0) rows[i] = merged;
    else rows.push(merged);
  }
  return rows;
}

/**
 * Overlays Nasdaq's EPS history (its last 4 reports, estimate and actual on
 * one adjusted basis) onto the stock page rows, so a row never pairs a GAAP
 * actual with an adjusted estimate from TwelveData's mixed /earnings feed. A
 * report is the nearest row within DUPLICATE_REPORT_DAYS and keeps that row's
 * quarter; otherwise it is added. Any other row that close to a Nasdaq report
 * is a duplicate TwelveData invented (META 2026-01-23, $1.61 vs $1.87, five
 * days before the real Jan 28 report) and is dropped: reports are a quarter
 * apart. The window used to be MISDATED_WINDOW_DAYS, so NBIS's Q1 (TD May 7,
 * Nasdaq May 13) came in as a new row numbered Q2 and hid the real Q2.
 * Runs after mergeCalendarIntoSymbolEarnings, so once Nasdaq posts an actual
 * it replaces the one read from the press release. Pure.
 */
export function mergeNasdaqEpsHistory(rows: EarningsCalendar[], reports: NasdaqEpsReport[], symbol: string): EarningsCalendar[] {
  const sorted = [...reports].sort((a, b) => a.date.localeCompare(b.date));
  if (!sorted.length) return rows;
  const out = [...rows];
  const matched = new Set<EarningsCalendar>();
  for (const n of sorted) {
    const gap = (r: EarningsCalendar) => Math.abs(dayDeltaFromToday(r.date, n.date));
    let i = -1;
    out.forEach((r, k) => {
      if (!matched.has(r) && gap(r) <= DUPLICATE_REPORT_DAYS && (i < 0 || gap(r) < gap(out[i]))) i = k;
    });
    const base = i >= 0 ? out[i] : newHistoryRow(out, n.date, symbol);
    const merged: EarningsCalendar = { ...base, date: n.date, epsEstimate: n.estimate, epsActual: n.actual, unconfirmed: false, actualSource: undefined };
    matched.add(merged);
    if (i >= 0) out[i] = merged;
    else out.push(merged);
  }
  return out.filter((r) => matched.has(r) || !sorted.some((n) => Math.abs(dayDeltaFromToday(r.date, n.date)) <= DUPLICATE_REPORT_DAYS));
}

/** Two quarterly reports from one company are never this close; a row this near a Nasdaq report is a copy of it. */
const DUPLICATE_REPORT_DAYS = 30;

function newHistoryRow(rows: EarningsCalendar[], date: string, symbol: string): EarningsCalendar {
  const prev = rows
    .filter((r) => r.date < date && r.quarter != null && r.year != null)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const { quarter, year } = prev
    ? { quarter: prev.quarter === 4 ? 1 : prev.quarter! + 1, year: prev.quarter === 4 ? prev.year! + 1 : prev.year! }
    : reportDateToFiscalQuarter(date);
  return {
    date,
    epsActual: null,
    epsEstimate: null,
    hour: '',
    quarter,
    year,
    revenueActual: null,
    revenueEstimate: null,
    symbol,
  };
}
