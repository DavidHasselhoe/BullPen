/**
 * The Market Calendar's saved filters, stored at users.settings.calendar_prefs.
 *
 * Server-safe on purpose: `economicKinds` is also the list of releases a
 * user gets economic notifications for (check-economic-events cron), so
 * "I only care about the jobs report" is set once and holds in both places.
 */

import type { EconomicKind } from './economic-kinds';

export const CALENDAR_PREFS_KEY = 'calendar_prefs';

export const ECONOMIC_KIND_ORDER: EconomicKind[] = ['jobs', 'cpi', 'fomc', 'pce', 'gdp', 'ppi', 'jolts', 'claims'];

/** Which companies' events to show: every company, or only ones the user tracks. */
export type CalendarScope = 'all' | 'mine' | 'holdings' | 'watchlist';
const SCOPES: CalendarScope[] = ['all', 'mine', 'holdings', 'watchlist'];

export interface CalendarPrefs {
  scope: CalendarScope;
  /** Empty hides economic releases entirely. */
  economicKinds: EconomicKind[];
}

export const CALENDAR_PREF_DEFAULTS: CalendarPrefs = {
  scope: 'all',
  economicKinds: [...ECONOMIC_KIND_ORDER],
};

/** Tolerant read of whatever is stored: unknown values drop, missing fields default. */
export function parseCalendarPrefs(raw: unknown): CalendarPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const scope = SCOPES.includes(r.scope as CalendarScope) ? (r.scope as CalendarScope) : CALENDAR_PREF_DEFAULTS.scope;
  const economicKinds = Array.isArray(r.economicKinds)
    ? ECONOMIC_KIND_ORDER.filter((k) => (r.economicKinds as unknown[]).includes(k))
    : CALENDAR_PREF_DEFAULTS.economicKinds;
  return { scope, economicKinds };
}
