/** The new Calendar's headline: what matters most in the days on screen. Pure: covered by scripts/test-calendar-day-model.ts. */

import { ECONOMIC_KIND_ORDER } from '@/lib/market-data/calendar-prefs';
import type { EconomicEvent } from '@/lib/market-data/economic-kinds';
import { earningsSummary } from './day-view';
import type { DayModel, EarningsItem, UnifiedEvent } from './types';

/** From here up a company's report beats an economic release to the headline, as does any stock of the reader's own. */
const BIG_COMPANY = 10_000_000_000;

export interface CalendarAnswer {
  /** Every day on screen is over: the words are in the past tense. */
  past: boolean;
  leads: 'companies' | 'releases' | 'none';
  /** The reader's own first, then the biggest. At most two, in date order. */
  companies: Array<UnifiedEvent & { mine: boolean }>;
  /** The most watched release and what comes out with it. At most two, always the same day. */
  releases: EconomicEvent[];
  /** Companies still to report, or that did, in all. */
  count: number;
  /** Only when every result is known, so the two are never a partial count. */
  results: { beat: number; missed: number } | null;
  /** A day the US market is shut, or failing that one when it shuts early. */
  closure: DayModel | null;
}

export function calendarAnswer(days: DayModel[], today: string, now: Date): CalendarAnswer {
  const past = days.length > 0 && days[days.length - 1].date < today;
  const span = past ? days : days.filter((d) => d.date >= today);

  const reports = span.flatMap((d) => [
    ...d.mine.map((e) => ({ ...e, mine: true })),
    ...d.others.map((e) => ({ ...e, mine: false })),
  ]).filter((e) => {
    if (e.type !== 'earnings') return false;
    const raw = e.raw as EarningsItem;
    // A date the provider only projects is not promised in a headline, and neither is a report already out.
    return past ? raw.eps_actual != null : raw.eps_actual == null && !raw.date_estimated;
  });
  const top = reports
    .sort((a, b) => Number(b.mine) - Number(a.mine) || (b.marketCap ?? 0) - (a.marketCap ?? 0))
    .slice(0, 2);
  const isBig = (e: (typeof top)[number]) => e.mine || (e.marketCap ?? 0) >= BIG_COMPANY;
  // A small company never rides along with a big one.
  const companies = (top.some(isBig) ? top.filter(isBig) : top).sort((a, b) => a.date.localeCompare(b.date));

  const rank = (e: EconomicEvent) => ECONOMIC_KIND_ORDER.indexOf(e.kind);
  const out = span.flatMap((d) => d.economic).filter((e) => past || new Date(e.release_at) > now).sort((a, b) => rank(a) - rank(b));
  const releases = out.filter((e) => e.date === out[0].date).slice(0, 2);

  const sums = span.map((d) => earningsSummary(d, past));
  const beat = sums.reduce((n, s) => n + s.beat, 0);
  const missed = sums.reduce((n, s) => n + s.missed, 0);
  // A busy day the server cut short: its beats and misses would be missing from the sum.
  const capped = span.some((d) => d.typeCounts.earnings > [...d.mine, ...d.others].filter((e) => e.type === 'earnings').length);

  return {
    past,
    leads: companies.some(isBig) || (companies.length > 0 && releases.length === 0) ? 'companies' : releases.length > 0 ? 'releases' : 'none',
    companies,
    releases,
    count: sums.reduce((n, s) => n + s.total, 0),
    results: past && !capped && beat + missed > 0 ? { beat, missed } : null,
    closure: past ? null : span.find((d) => d.market?.closed) ?? span.find((d) => d.market) ?? null,
  };
}
