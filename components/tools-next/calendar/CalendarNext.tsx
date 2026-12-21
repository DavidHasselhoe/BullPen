'use client';

// The new Market Calendar (direction A from the Tools board, 2026-12-21): what to
// show is one sentence, the headline says what matters most in the days on screen,
// and the days are below it. Served at /tools/calendar while the Paper and Night
// preview is on (middleware.ts).

import Link from 'next/link';
import * as Tabs from '@radix-ui/react-tabs';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { secondaryButton } from '@/components/academy-next/shared';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { StockMark } from '@/components/company/StockMark';
import { textLink } from '@/components/holdings-next/UpCard';
import { SpinnerIcon } from '@/components/icons/spinner';
import { Option, Pick, chev, slot } from '@/components/screener-next/parts';
import { calendarAnswer } from '@/components/tools/calendar/answer';
import { CalendarDateNav, type CalendarView } from '@/components/tools/calendar/CalendarControls';
import { MarketDayChip } from '@/components/tools/calendar/DayCell';
import { ExpandableList, GROUP_TITLES, SIDE_SECTIONS } from '@/components/tools/calendar/DayPanel';
import { tabFacts } from '@/components/tools/calendar/DayTabs';
import { earningsGroups, nextRelease, tabDays } from '@/components/tools/calendar/day-view';
import { EconomicDetailRow } from '@/components/tools/calendar/EconomicEvents';
import { EconomicReleasesMenu } from '@/components/tools/calendar/EconomicReleasesMenu';
import { EventRow } from '@/components/tools/calendar/EventRows';
import { MonthCalendarGrid, MonthCalendarSkeleton } from '@/components/tools/calendar/MonthCalendarGrid';
import type { DayModel, UnifiedEvent } from '@/components/tools/calendar/types';
import { useMarketCalendar } from '@/components/tools/calendar/useMarketCalendar';
import { Skeleton } from '@/components/ui/skeleton';
import { useClock } from '@/hooks/use-clock';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { addDays, monthKeyOf } from '@/lib/dates/calendar-format';
import { ECONOMIC_KIND_ORDER, type CalendarScope } from '@/lib/market-data/calendar-prefs';
import { displayCompanyName } from '@/lib/market-data/company-name';
import { fmtReleaseTimeForViewer, fmtReleaseTimeShort, type EconomicEvent } from '@/lib/market-data/economic-kinds';
import { cn } from '@/lib/utils';
import { ToolFrame } from '../parts';

type Calendar = ReturnType<typeof useMarketCalendar>;

const SCOPES: CalendarScope[] = ['all', 'mine', 'holdings', 'watchlist'];
const HEAD = 'hn-headline max-w-[900px] text-balance';
const SUB = 'mt-4 max-w-[70ch] text-pretty text-[15px] leading-[1.55] text-(--body) sm:text-base';

/** Calendar days in the reader's language. They are dates, not moments, so they never follow a time zone. */
function useDayFormat() {
  const locale = useIntlLocale();
  return (date: string, options: Intl.DateTimeFormatOptions) => new Date(`${date}T12:00:00Z`).toLocaleDateString(locale, { ...options, timeZone: 'UTC' });
}

export function CalendarNext() {
  const { t } = useTranslation('tools');
  const fmt = useDayFormat();
  const cal = useMarketCalendar();
  const { view, selected, from, to, isLoading, days, selectedDay, today, isIncomplete, mySymbols, holdingSymbols, scopedEconomic, openDay, onWeekMount } = cal;
  const month = view === 'month';
  const sameMonth = monthKeyOf(from) === monthKeyOf(to);
  const label = month
    ? fmt(selected, { month: 'long', year: 'numeric' })
    : t('calNextRange', { from: fmt(from, { month: 'short', day: 'numeric' }), to: fmt(to, sameMonth ? { day: 'numeric' } : { month: 'short', day: 'numeric' }) });

  return (
    <ToolFrame title={t('calendarTitle')} note={t('calendarSubtitle')}>
      <Sentence cal={cal} />
      <Answer cal={cal} />

      {/* The reused rows and cells keep their figures in the page's own type, not the old page's mono. */}
      <div className="mt-8 [--font-geist-mono:var(--font-geist-sans)] sm:mt-10">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-1 gap-y-2 sm:gap-x-6">
          <ViewSwitch view={view} onChange={(v) => cal.setParams({ view: v })} />
          <CalendarDateNav
            label={label}
            prevLabel={t(month ? 'calendarPreviousMonth' : 'calendarPreviousWeek')}
            nextLabel={t(month ? 'calendarNextMonth' : 'calendarNextWeek')}
            onPrev={() => cal.goTo(-1)}
            onNext={() => cal.goTo(1)}
            onToday={() => cal.setParams({ date: cal.openingDay })}
            showToday={cal.showToday}
          />
        </div>

        {month ? (
          <>
            <section className="hn-stage p-2 sm:p-5">
              {isLoading ? (
                <MonthCalendarSkeleton monthKey={monthKeyOf(selected)} />
              ) : (
                <MonthCalendarGrid monthKey={monthKeyOf(selected)} days={days} today={today} mySymbols={mySymbols} ownedSymbols={holdingSymbols} onOpenDay={openDay} />
              )}
            </section>
            <p className="mt-3 text-[13px] text-muted-foreground">{t('calNextMonthHint')}</p>
          </>
        ) : isLoading || !selectedDay ? (
          <WeekSkeleton />
        ) : (
          <Tabs.Root ref={onWeekMount} value={selected} onValueChange={(date) => cal.setParams({ date })}>
            <DayStrip days={tabDays(days, selected)} today={today} isIncomplete={isIncomplete} />
            <Tabs.Content value={selected} className="mt-10 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring sm:mt-12">
              <Day
                key={selected}
                day={selectedDay}
                today={today}
                next={nextRelease(scopedEconomic, selected, new Date())}
                isIncomplete={isIncomplete}
                ownedSymbols={holdingSymbols}
              />
            </Tabs.Content>
          </Tabs.Root>
        )}
      </div>
    </ToolFrame>
  );
}

/** "Show [all companies] and [every economic report]." */
function Sentence({ cal }: { cal: Calendar }) {
  const { t } = useTranslation('tools');
  const { scope, prefs, updatePrefs } = cal;
  const count = prefs.economicKinds.length;
  const kinds = t(count === 0 ? 'calNextKinds_none' : count === ECONOMIC_KIND_ORDER.length ? 'calNextKinds_all' : 'calNextKinds_some', { count });
  return (
    <div className="mt-5 flex flex-wrap items-center gap-2.5 text-[17px] text-(--body) sm:mt-7 sm:text-lg">
      <span>{t('calNextShow')}</span>
      {cal.isAuthenticated ? (
        <Pick label={t('calNextPickScope')} text={t(`calNextScope_${scope}`)}>
          {(close) => SCOPES.map((s) => <Option key={s} on={s === scope} onClick={() => { updatePrefs({ scope: s }); close(); }}>{t(`calNextScope_${s}`)}</Option>)}
        </Pick>
      ) : (
        <span>{t('calNextScope_all')}</span>
      )}
      <span>{t('calNextAnd')}</span>
      <EconomicReleasesMenu
        kinds={prefs.economicKinds}
        onChange={(economicKinds) => updatePrefs({ economicKinds })}
        defaultOpen={cal.openMenu}
        trigger={<button type="button" className={slot} aria-label={`${t('calendarEconomicMenuTitle')}: ${kinds}`}>{kinds}{chev}</button>}
      />
    </div>
  );
}

/** Picked by rule from the days on screen (answer.ts), never written by a model. */
function Answer({ cal }: { cal: Calendar }) {
  const { t } = useTranslation('tools');
  const fmt = useDayFormat();
  const { days, today, scope, isLoading, isIncomplete, isPartial, loadFailed, scopeIsEmpty } = cal;
  const a = calendarAnswer(days, today, new Date());
  const top = 'mt-7 sm:mt-10';

  // The coming days by weekday, anything further off (or gone by) by its date.
  const dayName = (date: string) => fmt(date, date > today && date <= addDays(today, 6) ? { weekday: 'long' } : { month: 'long', day: 'numeric' });
  const when = (date: string) => (date === today ? t('calNextToday') : date === addDays(today, 1) ? t('calNextTomorrow') : t('calNextOn', { day: dayName(date) }));
  const starts = (date: string) => (date === today ? t('calNextDayToday') : date === addDays(today, 1) ? t('calNextDayTomorrow') : dayName(date));

  const name = (e: UnifiedEvent) => displayCompanyName(e.name || e.symbol, e.symbol);
  const companyLine = () => {
    const [x, y] = a.companies;
    const verb = a.past ? 'Reported' : 'Reports';
    return t(`calNext${verb}${!y ? 'Solo' : x.date === y.date ? 'Same' : 'Split'}`, { a: name(x), whenA: when(x.date), b: y && name(y), whenB: y && when(y.date) });
  };
  const releaseLine = () => {
    const [x, y] = a.releases;
    return t(`calNext${a.past ? 'Brought' : 'Brings'}${y ? 'Pair' : 'Solo'}`, { day: starts(x.date), a: t(`calNextRelease_${x.kind}`), b: y && t(`calNextRelease_${y.kind}`) });
  };
  const mine = a.companies.filter((e) => e.mine);
  const noneKey = `calNextNone${a.past ? 'Past' : ''}${scope === 'all' ? '' : 'Mine'}` as const;

  const alert = loadFailed && (
    <div role="alert" className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[15px] text-foreground">
      {t('calendarLoadError')}
      <button type="button" disabled={cal.isRetrying} onClick={cal.retry} className={secondaryButton}>{t('tryAgainButton')}</button>
    </div>
  );

  if (scopeIsEmpty) {
    const list = scope === 'watchlist';
    return (
      <section className={top}>
        <h2 className={HEAD}>{t(noneKey)}</h2>
        <p className={SUB}>
          {t(scope === 'holdings' ? 'calendarScopeEmptyHoldings' : list ? 'calendarScopeEmptyWatchlist' : 'calendarScopeEmptyMine')}{' '}
          <Link href={list ? '/watchlist' : '/holdings'} className={textLink}>{t(list ? 'calendarScopeGoWatchlist' : 'calendarScopeGoHoldings')}</Link>
        </p>
        {alert}
      </section>
    );
  }
  // Nothing found is only an answer once everything is in.
  if (isLoading || (a.leads === 'none' && isIncomplete)) {
    if (loadFailed && !isLoading) return alert;
    return (
      <div aria-hidden className={top}>
        <div className="hn-headline"><Skeleton className="max-w-[13em] rounded-lg">&nbsp;<br />&nbsp;</Skeleton></div>
        <Skeleton className="mt-4 h-6 max-w-[34rem]" />
      </div>
    );
  }

  return (
    <section aria-live="polite" className={top}>
      <h2 className={HEAD}>{a.leads === 'companies' ? companyLine() : a.leads === 'releases' ? releaseLine() : t(noneKey)}</h2>
      <p className={SUB}>
        {[
          a.leads === 'companies' && scope === 'all' && mine.length > 0 && (mine.length === 2 ? t('calNextYoursBoth') : t('calNextYours', { name: name(mine[0]) })),
          !isIncomplete && a.count > a.companies.length && t(a.past ? 'calNextWereDue' : 'calNextDue', { count: a.count }),
          !isIncomplete && a.results && t('calNextResults', a.results),
          a.leads === 'companies' && a.releases.length > 0 && releaseLine(),
          a.closure?.market && t(a.closure.market.closed ? 'calNextClosed' : 'calNextEarlyClose', { when: when(a.closure.date), name: a.closure.market.name }),
          cal.showEarningsGap && !a.past && t('calendarEarningsGap'),
        ].filter(Boolean).join(' ')}
      </p>
      {isPartial && (
        <p role="status" className="mt-3 flex items-center gap-2 text-[13px] text-muted-foreground">
          <SpinnerIcon className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />
          {t('calendarLoadingRange')}
        </p>
      )}
      {alert}
    </section>
  );
}

function ViewSwitch({ view, onChange }: { view: CalendarView; onChange: (v: CalendarView) => void }) {
  const { t } = useTranslation('tools');
  return (
    <div role="group" aria-label={t('calendarViewGroupAriaLabel')} className="relative inline-grid grid-cols-2 rounded-full bg-secondary p-[3px]">
      <span aria-hidden className="hn-thumb" style={{ transform: `translateX(${view === 'month' ? 100 : 0}%)` }} />
      {(['week', 'month'] as const).map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === view}
          onClick={() => onChange(v)}
          className={cn('hn-hit z-[1] inline-flex h-8 items-center justify-center whitespace-nowrap rounded-full px-4 text-[13px] font-medium transition-colors duration-300', v === view ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}
        >
          {t(v === 'week' ? 'calendarViewWeek' : 'calendarViewMonth')}
        </button>
      ))}
    </div>
  );
}

/** The week in one card, a day a column. */
function DayStrip({ days, today, isIncomplete }: { days: DayModel[]; today: string; isIncomplete: boolean }) {
  const { t } = useTranslation('tools');
  return (
    <Tabs.List
      aria-label={t('calendarDayTabsAriaLabel')}
      className="hn-stage grid gap-1 p-1.5 sm:p-2"
      style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
    >
      {days.map((day) => <DayColumn key={day.date} day={day} today={today} isIncomplete={isIncomplete} />)}
    </Tabs.List>
  );
}

function DayColumn({ day, today, isIncomplete }: { day: DayModel; today: string; isIncomplete: boolean }) {
  const { t } = useTranslation('tools');
  const fmt = useDayFormat();
  useClock(); // re-render when the time zone or 12/24h clock changes
  const { total, releases, lead, logos, earnings, phoneLine } = tabFacts(day, today, isIncomplete, t);
  const yours = day.mine.length > 0;
  const phone = 'max-w-full hyphens-auto text-center text-xs leading-tight [overflow-wrap:anywhere] sm:hidden';
  return (
    <Tabs.Trigger
      value={day.date}
      className="group/day flex min-h-[92px] min-w-0 flex-col items-center gap-1 rounded-[14px] px-1 py-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-[state=active]:bg-secondary sm:min-h-[196px] sm:items-stretch sm:gap-1.5 sm:p-4"
    >
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground group-data-[state=active]/day:text-(--body) sm:text-[13px]">
        <span className="sm:hidden">{fmt(day.date, { weekday: 'short' })}</span>
        <span className="hidden sm:inline">{fmt(day.date, { weekday: 'long' })}</span>
        {yours && <span className="hidden sm:inline-flex"><StockMark kind="yours" size={16} label={t('calendarTabYours', { count: day.mine.length })} /></span>}
      </span>
      <span className="font-(family-name:--font-display) text-2xl font-medium leading-none tracking-[-0.015em] text-foreground sm:text-[34px]">
        {Number(day.date.slice(8))}
        {day.date === today && <span className="sr-only"> {t('calendarTodaySuffix')}</span>}
      </span>
      {/* Today keeps a dot whichever day is open. */}
      <span aria-hidden className={cn('h-1 w-1 rounded-full', day.date === today && 'bg-foreground')} />

      {/* Phone: five columns leave room for one fact, plus a holiday or half day. */}
      {day.market && <span className={cn(phone, 'text-muted-foreground')}>{t(day.market.closed ? 'calendarMarketClosedShort' : 'calendarMarketHalfDayShort')}</span>}
      <span className={cn(phone, yours ? 'font-medium text-foreground' : 'text-muted-foreground')}>{phoneLine}</span>

      {day.market && <span className="hidden sm:block"><MarketDayChip note={day.market} date={day.date} /></span>}
      {lead && (
        <span className="hidden text-sm leading-snug text-foreground sm:block">
          {t(`economicName_${lead.kind}`)}{' '}
          <span className="whitespace-nowrap tabular-nums text-muted-foreground">
            {fmtReleaseTimeShort(lead.release_at)}
            {releases.length > 1 && ` +${releases.length - 1}`}
          </span>
        </span>
      )}
      {!(day.market?.closed && total === 0) && <span className="hidden text-[13px] text-muted-foreground sm:block">{earnings}</span>}
      {/* One row: logos that don't fit wrap out of sight. */}
      <span className="mt-auto hidden h-6 flex-wrap gap-1.5 overflow-hidden sm:flex">
        {logos.map((e) => <CompanyLogo key={`${e.type}-${e.symbol}`} name={e.name || e.symbol} ticker={e.symbol} logoUrl={e.logoUrl} size={24} loading="eager" decorative />)}
      </span>
    </Tabs.Trigger>
  );
}

/** Everything on one day. Mount with `key={day.date}` so expanded lists close when the day changes. */
function Day({ day, today, next, isIncomplete, ownedSymbols }: {
  day: DayModel;
  today: string;
  next: EconomicEvent | null;
  isIncomplete: boolean;
  ownedSymbols: Set<string>;
}) {
  const { t } = useTranslation('tools');
  const fmt = useDayFormat();
  useClock(); // re-render when the time zone or 12/24h clock changes
  const isPast = day.date < today;
  const groups = earningsGroups(day, isPast);
  const row = (e: UnifiedEvent) => (
    <EventRow event={e} relation={!day.mine.includes(e) ? null : ownedSymbols.has(e.symbol.toUpperCase()) ? 'owned' : 'watched'} isPast={isPast} />
  );

  const economy = day.economic.length > 0 && (
    <Card>
      {/* The rows bring their own vertical padding. */}
      <div className="-my-3 divide-y divide-border">{day.economic.map((e) => <EconomicDetailRow key={e.id} event={e} />)}</div>
    </Card>
  );
  const rest = [
    ...SIDE_SECTIONS.map(({ type, title, hint }) => {
      const events = [...day.mine, ...day.others].filter((e) => e.type === type);
      return events.length > 0 && (
        <Card key={type} title={t(title)}>
          {hint && <p className="mb-1.5 mt-0.5 text-sm text-muted-foreground">{t(hint)}</p>}
          <ExpandableList events={events} render={row} />
        </Card>
      );
    }),
    next && (
      <Card key="next" title={t('calendarNextEconomic', { name: t(`economicName_${next.kind}`) })}>
        <p className="mt-0.5 text-sm tabular-nums text-foreground">
          {fmt(next.date, { weekday: 'short', month: 'short', day: 'numeric' })}, {fmtReleaseTimeForViewer(next.release_at, t)}
        </p>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{t(`economicWhy_${next.kind}`)}</p>
      </Card>
    ),
  ].filter(Boolean);
  const hasSide = Boolean(economy) || rest.length > 0;

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="font-(family-name:--font-display) text-2xl font-medium tracking-[-0.015em] sm:text-[28px]">
          {fmt(day.date, { weekday: 'long', month: 'long', day: 'numeric' })}
          {day.date === today && <span className="text-muted-foreground"> {t('calendarTodaySuffix')}</span>}
        </h2>
        {day.market && <MarketDayChip note={day.market} date={day.date} />}
      </div>

      {day.total === 0 && day.economic.length === 0 && !isIncomplete && (
        <p className="mb-5 text-[15px] text-(--body)">{t('calendarNothingOnDay', { date: fmt(day.date, { weekday: 'long', month: 'long', day: 'numeric' }) })}</p>
      )}

      {groups.length === 0 ? (
        // No earnings: the other sections lead the page instead of sitting in a side column.
        hasSide && <div className="grid items-start gap-5 lg:grid-cols-[repeat(auto-fit,minmax(22rem,1fr))]">{economy}{rest}</div>
      ) : (
        // DOM order is the phone order: economy, earnings, the rest. On desktop earnings move to the main column.
        <div className={cn('grid grid-cols-[minmax(0,1fr)] items-start gap-x-12 gap-y-6', hasSide && 'lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[auto_1fr]')}>
          {economy && <div className="lg:col-start-2">{economy}</div>}
          <div className="flex min-w-0 flex-col gap-9 lg:col-start-1 lg:row-span-2 lg:row-start-1">
            {groups.map((g) => (
              <section key={g.key}>
                <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 border-b border-border pb-2.5">
                  <h3 className="text-base font-medium sm:text-[17px]">{t(GROUP_TITLES[g.key])}</h3>
                  <span className="text-[13px] text-muted-foreground">{t('calendarProfitPerShare')}</span>
                </div>
                <ExpandableList events={g.events} render={row} />
              </section>
            ))}
          </div>
          {rest.length > 0 && <div className="flex flex-col gap-5 lg:col-start-2">{rest}</div>}
        </div>
      )}
    </>
  );
}

function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="hn-stage px-5 py-[18px]">
      {title && <h3 className="text-base font-medium">{title}</h3>}
      {children}
    </section>
  );
}

function WeekSkeleton() {
  return (
    <div aria-hidden>
      <Skeleton className="h-[106px] rounded-[20px] sm:h-[214px]" />
      <Skeleton className="mb-5 mt-10 h-8 w-64 sm:mt-12" />
      <div className="grid gap-x-12 gap-y-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-2">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        <Skeleton className="h-56 rounded-[20px]" />
      </div>
    </div>
  );
}
