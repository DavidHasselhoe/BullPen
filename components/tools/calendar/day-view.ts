/** Rules for the Week view's selected day. Pure: covered by scripts/test-calendar-day-model.ts. */

import type { UseQueryResult } from '@tanstack/react-query';
import { addDays, weekdayMondayFirst } from '@/lib/dates/calendar-format';
import { isOtherShareClass } from '@/lib/market-data/calendar-share-classes';
import type { EconomicEvent } from '@/lib/market-data/economic-kinds';
import { dayHasEvents } from './day-model';
import { fmtEPS } from './format';
import type { DayModel, EarningsItem, UnifiedEvent } from './types';

const isWeekend = (date: string) => weekdayMondayFirst(date) > 4;

/** The day the calendar opens on: today, or the coming Monday at a weekend. */
export function startDay(today: string): string {
  return isWeekend(today) ? addDays(today, 7 - weekdayMondayFirst(today)) : today;
}

/** The day from the URL, or null when it isn't a real date (Feb 31 rolls over to March). */
export function validDay(raw: string | null): string | null {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const date = new Date(`${raw}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(raw) ? raw : null;
}

/** Monday to Friday, plus a weekend day that has something on it or is the one selected. */
export function tabDays(week: DayModel[], selected: string): DayModel[] {
  return week.filter((d) => !isWeekend(d.date) || d.date === selected || dayHasEvents(d));
}

/**
 * Adds the user's own stocks, which are requested by name: the general request
 * leaves out companies too small to be tracked or ranked below a busy day's cap.
 * It also has one share class per company, so the one the user owns replaces it.
 */
export function withMine(events: UnifiedEvent[], mine: UnifiedEvent[]): UnifiedEvent[] {
  const replaces = (own: UnifiedEvent, e: UnifiedEvent) =>
    own.type === e.type && own.date === e.date && (own.symbol === e.symbol || isOtherShareClass(own, e));
  return [...events.filter((e) => !mine.some((own) => replaces(own, e))), ...mine];
}

export type EpsVerdict = 'beat' | 'missed' | 'inline';

/** Compared as displayed: "$1.23, $1.23 expected" must not read as a beat. */
export function epsVerdict({ eps_actual, eps_estimate }: Pick<EarningsItem, 'eps_actual' | 'eps_estimate'>): EpsVerdict | null {
  if (eps_actual == null || eps_estimate == null) return null;
  if (fmtEPS(eps_actual) === fmtEPS(eps_estimate)) return 'inline';
  return eps_actual > eps_estimate ? 'beat' : 'missed';
}

export interface EarningsGroup {
  key: 'results' | 'before' | 'after' | 'unknown';
  events: UnifiedEvent[];
}

/** The user's stocks first, then by size: the order buildDayModel already gives each list. */
function earningsOf(day: DayModel): UnifiedEvent[] {
  return [...day.mine, ...day.others].filter((e) => e.type === 'earnings');
}

function reportTime(event: UnifiedEvent): 'before' | 'after' | 'unknown' {
  const time = (event.raw as EarningsItem).time ?? '';
  if (/^(bmo|pre)/i.test(time)) return 'before';
  if (/^(amc|after)/i.test(time)) return 'after';
  return 'unknown';
}

/** Past days are one list of results: the provider mostly drops the report time afterwards. */
export function earningsGroups(day: DayModel, isPast: boolean): EarningsGroup[] {
  const events = earningsOf(day);
  const groups: EarningsGroup[] = isPast
    ? [{ key: 'results', events }]
    : (['before', 'after', 'unknown'] as const).map((key) => ({ key, events: events.filter((e) => reportTime(e) === key) }));
  return groups.filter((g) => g.events.length > 0);
}

/** Beats and misses only for a past day whose every report has loaded, so the two numbers are never a partial count. */
export function earningsSummary(day: DayModel, isPast: boolean): { total: number; beat: number; missed: number } {
  const events = earningsOf(day);
  const total = Math.max(events.length, day.typeCounts.earnings);
  if (!isPast || total > events.length) return { total, beat: 0, missed: 0 };
  const verdicts = events.map((e) => epsVerdict(e.raw as EarningsItem));
  return {
    total,
    beat: verdicts.filter((v) => v === 'beat').length,
    missed: verdicts.filter((v) => v === 'missed').length,
  };
}

/** The first release after the selected day that is still to come. `economic` is in release order. */
export function nextRelease(economic: EconomicEvent[], selected: string, now: Date): EconomicEvent | null {
  return economic.find((e) => e.date > selected && new Date(e.release_at) > now) ?? null;
}

type QueryState = Pick<UseQueryResult, 'isLoading' | 'isFetched' | 'isError' | 'data'>;

/** Retrying a failed query with no data counts as loading again, which must not bring the skeleton back. */
export const isFirstLoad = (q: QueryState) => q.isLoading && !q.isFetched;

/** Still failed while a retry runs, so the message stays up until it works. */
export const hasFailed = (q: QueryState) => q.isError || (q.isFetched && q.data === undefined);
