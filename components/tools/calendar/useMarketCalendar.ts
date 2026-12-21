'use client';

import { useMemo, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/hooks/use-auth';
import { useCalendarPrefs } from '@/hooks/use-calendar-prefs';
import { useHoldings } from '@/hooks/use-holdings';
import { useExchanges } from '@/hooks/use-market-status';
import { useWatchlist } from '@/hooks/use-watchlist';
import { addDays, isValidMonthKey, monthKeyOf, monthRange, shiftMonth, todayET, weekDatesBetween, weekRangeOf } from '@/lib/dates/calendar-format';
import { isOpenPosition } from '@/lib/holdings/open-position';
import type { CalendarScope } from '@/lib/market-data/calendar-prefs';
import type { CalendarView } from './CalendarControls';
import { buildDayModel } from './day-model';
import { hasFailed, isFirstLoad, startDay, validDay, withMine } from './day-view';
import type { MarketDayNote } from './types';
import { useCalendarEvents } from './useCalendarEvents';

const MONTH_CELL_LIMIT = 6;
/** The calendar route's own per-day ceiling. A busy earnings Thursday is ~115 tracked companies. */
const FULL_DAY = 200;

/** Everything the Market Calendar knows and does, for the old page and the new one: the range in the address, the events, the filters and the empty states. */
export function useMarketCalendar() {
  const searchParams = useSearchParams();
  const { isAuthenticated } = useAuth();

  const today = todayET();
  const openingDay = startDay(today);

  // View + selected day live in the URL so a day is shareable and a reload
  // keeps its place. Anything but month (old view=list links too) is the week.
  const view: CalendarView = searchParams.get('view') === 'month' ? 'month' : 'week';
  const selected = validDay(searchParams.get('date')) ?? openingDay;

  /** The economy hub's "Choose which releases" link lands with the menu open. */
  const openMenu = searchParams.get('pick') === 'economic';

  // Saved filters (account-wide when signed in).
  const { prefs, update: updatePrefs } = useCalendarPrefs();
  // Scoping to "mine" needs holdings/watchlist, so signed-out visitors always see everything.
  const scope: CalendarScope = isAuthenticated ? prefs.scope : 'all';

  // The History API rather than the router: Next keeps useSearchParams in sync
  // with it, and a day tab switches at once instead of after a server request.
  const setParams = (next: { view?: CalendarView; date?: string }, history: 'replaceState' | 'pushState' = 'replaceState') => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete('pick'); // open-the-menu-on-arrival is for the arrival only, not every reload after
    params.set('view', next.view ?? view);
    params.set('date', next.date ?? selected);
    window.history[history](null, '', `/tools/calendar?${params.toString()}`);
  };

  // Opening a day from the month removes the button that was clicked, so focus
  // moves to that day's tab once the week has loaded. Not if the user has
  // focused something else meanwhile.
  const focusDayTab = useRef(false);
  const onWeekMount = (week: HTMLDivElement | null) => {
    if (!week || !focusDayTab.current) return;
    focusDayTab.current = false;
    if (document.activeElement === document.body) week.querySelector<HTMLElement>('[role="tab"][data-state="active"]')?.focus();
  };

  const openDay = (date: string) => {
    focusDayTab.current = true;
    setParams({ view: 'week', date }, 'pushState');
  };

  // ── Range for the active view ──────────────────────────────────────────────
  const { from, to } = useMemo(() => {
    if (view === 'week') return weekRangeOf(selected);
    const key = isValidMonthKey(monthKeyOf(selected)) ? monthKeyOf(selected) : monthKeyOf(today);
    const r = monthRange(key);
    return { from: r.first, to: r.last };
  }, [view, selected, today]);

  const rangeDates = useMemo(() => weekDatesBetween(from, to), [from, to]);
  const range = useCalendarEvents(from, to, { perDay: view === 'week' ? FULL_DAY : undefined });
  const { economicEvents, dayTotals, isLoading, isPartial } = range;

  const holdingsQ = useHoldings();
  const watchlistQ = useWatchlist();
  const holdings = holdingsQ.data;
  const watchlist = watchlistQ.data;
  const lists = [holdingsQ, watchlistQ];
  const listsLoading = lists.some(isFirstLoad);
  const holdingSymbols = useMemo(() => {
    const set = new Set<string>();
    for (const h of holdings ?? []) if (isOpenPosition(h)) set.add(h.symbol.toUpperCase());
    return set;
  }, [holdings]);
  const watchlistSymbols = useMemo(() => {
    const set = new Set<string>();
    for (const w of watchlist ?? []) set.add(w.symbol.toUpperCase());
    return set;
  }, [watchlist]);
  const mySymbols = useMemo(() => new Set([...holdingSymbols, ...watchlistSymbols]), [holdingSymbols, watchlistSymbols]);

  // Asked for by name, or a small company the user owns would be left out. After the
  // range, so the two never fetch the same missing day from the provider.
  const symbols = useMemo(() => [...mySymbols].sort().join(','), [mySymbols]);
  const mine = useCalendarEvents(from, to, { symbols, enabled: symbols !== '' && !listsLoading && !isLoading && !isPartial });
  const events = useMemo(() => withMine(range.events, mine.events), [range.events, mine.events]);

  const failedLists = lists.filter(hasFailed);
  const loadFailed = range.hasError || mine.hasError || failedLists.length > 0;
  const isRetrying = range.isRetrying || mine.isRetrying || failedLists.some((q) => q.isFetching);
  const retry = () => {
    range.retry();
    mine.retry();
    failedLists.forEach((q) => void q.refetch());
  };
  // Until everything is in, an empty day is not called empty.
  const isIncomplete = isPartial || loadFailed || listsLoading || mine.isLoading || mine.isPartial;

  const scopeSymbols = scope === 'holdings' ? holdingSymbols : scope === 'watchlist' ? watchlistSymbols : mySymbols;
  const scopedEvents = useMemo(
    () => (scope === 'all' ? events : events.filter((e) => scopeSymbols.has(e.symbol.toUpperCase()))),
    [events, scope, scopeSymbols],
  );
  const scopedEconomic = useMemo(
    () => economicEvents.filter((e) => prefs.economicKinds.includes(e.kind)),
    [economicEvents, prefs.economicKinds],
  );

  // US market holidays and half days (NYSE; Nasdaq shares the schedule), so a
  // closed Thanksgiving reads as closed rather than as a quiet day.
  const { data: exchangeData } = useExchanges();
  const marketDays = useMemo(() => {
    const map = new Map<string, MarketDayNote>();
    for (const h of exchangeData?.holidays ?? []) {
      if (h.exchange_code !== 'NYSE') continue;
      map.set(h.date, { name: h.description ?? '', closed: h.type === 'closed', earlyCloseET: h.type === 'closed' ? null : h.early_close_time });
    }
    return map;
  }, [exchangeData]);

  const days = useMemo(
    // Server day totals count every company, so they only apply to the "all" scope;
    // scoped, "+N more" counts what is actually left.
    () => buildDayModel(scopedEvents, rangeDates, mySymbols, MONTH_CELL_LIMIT, scope === 'all' ? dayTotals : undefined, scopedEconomic)
      .map((d) => ({ ...d, market: marketDays.get(d.date) ?? null })),
    [scopedEvents, rangeDates, mySymbols, scope, dayTotals, scopedEconomic, marketDays],
  );

  const selectedDay = days.find((d) => d.date === selected);

  // ── Navigation ─────────────────────────────────────────────────────────────
  const goTo = (direction: 1 | -1) =>
    setParams({
      date: view === 'month'
        ? startDay(`${shiftMonth(monthKeyOf(selected), direction)}-01`)
        : weekRangeOf(addDays(selected, 7 * direction)).from,
    });

  // "Today" only appears once the view has left the current period, so it
  // isn't a permanently-lit control that does nothing.
  const showToday = !(openingDay >= from && openingDay <= to);

  // ── Empty-state context ────────────────────────────────────────────────────
  const earningsCount = useMemo(() => events.filter((e) => e.type === 'earnings').length, [events]);
  // Gated on !isPartial so a range still filling in never claims to be empty.
  // Only meaningful across all companies: a scoped view is often empty for ordinary reasons.
  const showEarningsGap = scope === 'all' && !isLoading && !isIncomplete && earningsCount === 0;
  // Scoped to a list that has nothing on it yet: say so, rather than showing an empty calendar.
  const scopeIsEmpty = scope !== 'all' && scopeSymbols.size === 0 && holdings !== undefined && watchlist !== undefined;

  return {
    isAuthenticated, today, openingDay, view, selected, prefs, updatePrefs, scope, setParams, from, to,
    openMenu, isLoading, isPartial, loadFailed, isRetrying, retry, isIncomplete, holdingSymbols, mySymbols,
    scopedEconomic, days, selectedDay, goTo, showToday, showEarningsGap, scopeIsEmpty, onWeekMount, openDay,
  };
}
