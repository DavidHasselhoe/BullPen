'use client';

import Link from 'next/link';
import * as Tabs from '@radix-ui/react-tabs';
import { useTranslation } from 'react-i18next';
import { CalendarIcon } from '@/components/icons/calendar';
import { InfoIcon } from '@/components/icons/info';
import { SpinnerIcon } from '@/components/icons/spinner';
import { ToolPage, ToolHeader } from '@/components/tools/ToolHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { fmtWeekRange, fmtMonthLabel, monthKeyOf } from '@/lib/dates/calendar-format';
import { nextRelease, tabDays } from '@/components/tools/calendar/day-view';
import { DayPanel } from '@/components/tools/calendar/DayPanel';
import { DayTabs } from '@/components/tools/calendar/DayTabs';
import { EconomicReleasesMenu } from '@/components/tools/calendar/EconomicReleasesMenu';
import { MonthCalendarGrid, MonthCalendarSkeleton } from '@/components/tools/calendar/MonthCalendarGrid';
import { CalendarViewToggle, CalendarDateNav } from '@/components/tools/calendar/CalendarControls';
import { useMarketCalendar } from '@/components/tools/calendar/useMarketCalendar';
import { ControlSelect } from '@/components/ui/ControlSelect';
import type { CalendarScope } from '@/lib/market-data/calendar-prefs';

export function CalendarClientPage() {
  const { t } = useTranslation('tools');
  const {
    isAuthenticated, today, openingDay, view, selected, prefs, updatePrefs, scope, setParams, from, to,
    openMenu, isLoading, isPartial, loadFailed, isRetrying, retry, isIncomplete, holdingSymbols, mySymbols,
    scopedEconomic, days, selectedDay, goTo, showToday, showEarningsGap, scopeIsEmpty, onWeekMount, openDay,
  } = useMarketCalendar();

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
              defaultOpen={openMenu}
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
                  onOpenDay={openDay}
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
