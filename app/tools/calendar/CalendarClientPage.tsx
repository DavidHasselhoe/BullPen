'use client';

import { useMemo, useRef } from 'react';
import Link from 'next/link';
import * as Tabs from '@radix-ui/react-tabs';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'next/navigation';
import { CalendarIcon } from '@/components/icons/calendar';
import { InfoIcon } from '@/components/icons/info';
import { SpinnerIcon } from '@/components/icons/spinner';
import { ToolPage, ToolHeader } from '@/components/tools/ToolHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useHoldings } from '@/hooks/use-holdings';
import { isOpenPosition } from '@/lib/holdings/open-position';
import { useWatchlist } from '@/hooks/use-watchlist';
import { useAuth } from '@/hooks/use-auth';
import { useExchanges } from '@/hooks/use-market-status';
import {
  todayET,
  addDays,
  weekRangeOf,
  fmtWeekRange,
  fmtMonthLabel,
  weekDatesBetween,
  monthKeyOf,
  monthRange,
  shiftMonth,
  isValidMonthKey,
} from '@/lib/dates/calendar-format';
import { useCalendarEvents } from '@/components/tools/calendar/useCalendarEvents';
import { buildDayModel } from '@/components/tools/calendar/day-model';
import { hasFailed, isFirstLoad, nextRelease, startDay, tabDays, validDay, withMine } from '@/components/tools/calendar/day-view';
import { DayPanel } from '@/components/tools/calendar/DayPanel';
import { DayTabs } from '@/components/tools/calendar/DayTabs';
import { EconomicReleasesMenu } from '@/components/tools/calendar/EconomicReleasesMenu';
import { MonthCalendarGrid, MonthCalendarSkeleton } from '@/components/tools/calendar/MonthCalendarGrid';
import { CalendarViewToggle, CalendarDateNav, type CalendarView } from '@/components/tools/calendar/CalendarControls';
import type { MarketDayNote } from '@/components/tools/calendar/types';
import { ControlSelect } from '@/components/ui/ControlSelect';
import { useCalendarPrefs } from '@/hooks/use-calendar-prefs';
import type { CalendarScope } from '@/lib/market-data/calendar-prefs';

const MONTH_CELL_LIMIT = 6;
/** The calendar route's own per-day ceiling. A busy earnings Thursday is ~115 tracked companies. */
const FULL_DAY = 200;

export function CalendarClientPage() {
  const { t } = useTranslation('tools');
  const searchParams = useSearchParams();
  const { isAuthenticated } = useAuth();

  const today = todayET();
  const openingDay = startDay(today);

  // View + selected day live in the URL so a day is shareable and a reload
  // keeps its place. Anything but month (old view=list links too) is the week.
  const view: CalendarView = searchParams.get('view') === 'month' ? 'month' : 'week';
  const selected = validDay(searchParams.get('date')) ?? openingDay;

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

  return (
    <ToolPage width="wide">
        <ToolHeader
          icon={<CalendarIcon />}
          title={t('calendarTitle', 'Market Calendar')}
          description={t('calendarSubtitle', 'Earnings, dividends, splits, IPOs & economic releases')}
        />

        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <CalendarViewToggle view={view} onChange={(v) => setParams({ view: v })} />
            <CalendarDateNav
              label={view === 'month' ? fmtMonthLabel(monthKeyOf(selected)) : fmtWeekRange(from, to)}
              prevLabel={view === 'month' ? t('calendarPreviousMonth') : t('calendarPreviousWeek')}
              nextLabel={view === 'month' ? t('calendarNextMonth') : t('calendarNextWeek')}
              onPrev={() => goTo(-1)}
              onNext={() => goTo(1)}
              onToday={() => setParams({ date: openingDay })}
              showToday={showToday}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <EconomicReleasesMenu
              kinds={prefs.economicKinds}
              onChange={(economicKinds) => updatePrefs({ economicKinds })}
              defaultOpen={searchParams.get('pick') === 'economic'}
            />
            {isAuthenticated && (
              <ControlSelect
                id="calendar-scope"
                label={t('calendarScopeLabel')}
                value={scope}
                onChange={(v) => updatePrefs({ scope: v as CalendarScope })}
                width="sm:w-52"
                options={[
                  { value: 'all', label: t('calendarScopeAll') },
                  { value: 'mine', label: t('calendarScopeMine') },
                  { value: 'holdings', label: t('calendarScopeHoldings') },
                  { value: 'watchlist', label: t('calendarScopeWatchlist') },
                ]}
              />
            )}
          </div>
        </div>

        {loadFailed && (
          <div role="alert" className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm text-foreground">
            {t('calendarLoadError')}
            <Button
              variant="outline"
              size="sm"
              disabled={isRetrying}
              className="max-sm:h-11"
              onClick={retry}
            >
              {t('tryAgainButton')}
            </Button>
          </div>
        )}

        {scopeIsEmpty && (
          <div className="mb-6 flex items-start gap-2 rounded-lg border border-border/50 bg-muted/30 px-3 py-2.5 text-xs text-muted-foreground">
            <InfoIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <p>
              {scope === 'holdings' ? t('calendarScopeEmptyHoldings') : scope === 'watchlist' ? t('calendarScopeEmptyWatchlist') : t('calendarScopeEmptyMine')}{' '}
              <Link href={scope === 'watchlist' ? '/watchlist' : '/holdings'} className="font-medium text-foreground underline-offset-2 hover:underline">
                {scope === 'watchlist' ? t('calendarScopeGoWatchlist') : t('calendarScopeGoHoldings')}
              </Link>
            </p>
          </div>
        )}

        {/* Still filling days outside the pre-warmed window. */}
        {isPartial && (
          <div className="mb-6 flex items-center gap-2 rounded-lg border border-border/50 bg-muted/30 px-3 py-2.5 text-xs text-muted-foreground">
            <SpinnerIcon className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />
            <p>{t('calendarLoadingRange', 'Loading the rest of this range. Days will fill in as they arrive.')}</p>
          </div>
        )}

        {/* Quiet-earnings-season context — a blank grid with no explanation
            reads as broken, not "nothing confirmed yet". */}
        {showEarningsGap && (
          <div className="mb-6 flex items-start gap-2 rounded-lg border border-border/50 bg-muted/30 px-3 py-2.5 text-xs text-muted-foreground">
            <InfoIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <p>
              {t(
                'calendarEarningsGap',
                'No confirmed earnings dates in this range yet. Companies usually confirm their report date 3 to 6 weeks ahead, so this fills in automatically as new dates are announced.'
              )}
            </p>
          </div>
        )}

        {view === 'month' ? (
          <Card>
            <CardContent className="px-4 pb-5 pt-5 sm:px-5">
              {isLoading ? (
                <MonthCalendarSkeleton monthKey={monthKeyOf(selected)} />
              ) : (
                <MonthCalendarGrid
                  monthKey={monthKeyOf(selected)}
                  days={days}
                  today={today}
                  mySymbols={mySymbols}
                  ownedSymbols={holdingSymbols}
                  onOpenDay={(date) => {
                    focusDayTab.current = true;
                    setParams({ view: 'week', date }, 'pushState');
                  }}
                />
              )}
            </CardContent>
          </Card>
        ) : isLoading || !selectedDay ? (
          <WeekSkeleton />
        ) : (
          <Tabs.Root ref={onWeekMount} value={selected} onValueChange={(date) => setParams({ date })}>
            <DayTabs days={tabDays(days, selected)} today={today} isIncomplete={isIncomplete} />
            <Tabs.Content value={selected} className="mt-6 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <DayPanel key={selected} day={selectedDay} today={today} next={nextRelease(scopedEconomic, selected, new Date())} isIncomplete={isIncomplete} ownedSymbols={holdingSymbols} />
            </Tabs.Content>
          </Tabs.Root>
        )}
    </ToolPage>
  );
}

function WeekSkeleton() {
  return (
    <div aria-hidden>
      <div className="grid grid-cols-5 gap-1.5 sm:gap-3">
        {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-[78px] rounded-xl sm:h-[140px]" />)}
      </div>
      <Skeleton className="mb-5 mt-6 h-7 w-56" />
      <div className="grid gap-x-10 gap-y-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-2">
          {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-12" />)}
        </div>
        <Skeleton className="h-56 rounded-xl" />
      </div>
    </div>
  );
}
