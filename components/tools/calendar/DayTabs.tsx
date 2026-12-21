'use client';

import * as TabsPrimitive from '@radix-ui/react-tabs';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { StockMark } from '@/components/company/StockMark';
import { useClock } from '@/hooks/use-clock';
import { fmtDayHeader } from '@/lib/dates/calendar-format';
import { ECONOMIC_KIND_ORDER } from '@/lib/market-data/calendar-prefs';
import { fmtReleaseTimeShort } from '@/lib/market-data/economic-kinds';
import { cn } from '@/lib/utils';
import { MarketDayChip } from './DayCell';
import { earningsSummary } from './day-view';
import type { DayModel } from './types';

const TAB_LOGOS = 6;
const PHONE_LINE = 'max-w-full hyphens-auto text-center text-xs leading-tight [overflow-wrap:anywhere] sm:hidden';

/** The week as tabs. The page owns the surrounding Tabs root, so arrow keys and the selected panel come from Radix. */
export function DayTabs({ days, today, isIncomplete }: { days: DayModel[]; today: string; isIncomplete: boolean }) {
  const { t } = useTranslation('tools');
  return (
    <TabsPrimitive.List
      aria-label={t('calendarDayTabsAriaLabel')}
      className="grid gap-1.5 sm:gap-3"
      style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
    >
      {days.map((day) => <DayTab key={day.date} day={day} today={today} isIncomplete={isIncomplete} />)}
    </TabsPrimitive.List>
  );
}

/** What one day's tab says: the biggest release, the earnings line, the companies' logos, and the one fact a phone has room for. */
export function tabFacts(day: DayModel, today: string, isIncomplete: boolean, t: TFunction<'tools'>) {
  const { total, beat, missed } = earningsSummary(day, day.date < today);
  const releases = [...day.economic].sort((a, b) => ECONOMIC_KIND_ORDER.indexOf(a.kind) - ECONOMIC_KIND_ORDER.indexOf(b.kind));
  const lead = releases[0];
  // Logos match the line above them: the companies reporting, or whoever else is on a day with no earnings.
  const companies = [...day.mine, ...day.others];
  const reporting = companies.filter((e) => e.type === 'earnings');

  const earnings =
    total === 0 ? (isIncomplete ? '' : t('calendarTabNoEarnings'))
    : beat + missed > 0 ? t('calendarTabResults', { beat, missed })
    // No verdicts on a past day: "3 reports" fits whether or not the results are out.
    : t(day.date < today ? 'calendarTabReportsShort' : 'calendarTabReports', { count: total });
  const phoneLine =
    day.mine.length > 0 ? t('calendarTabYours', { count: day.mine.length })
    : total > 0 ? t('calendarTabReportsShort', { count: total })
    : lead ? t(`economicShort_${lead.kind}`)
    : '';
  return { total, releases, lead, earnings, phoneLine, logos: (reporting.length > 0 ? reporting : companies).slice(0, TAB_LOGOS) };
}

function DayTab({ day, today, isIncomplete }: { day: DayModel; today: string; isIncomplete: boolean }) {
  const { t } = useTranslation('tools');
  useClock(); // re-render when the time zone or 12/24h clock changes
  const [weekday] = fmtDayHeader(day.date).split(',');
  const { total, releases, lead, logos, earnings, phoneLine } = tabFacts(day, today, isIncomplete, t);

  return (
    <TabsPrimitive.Trigger
      value={day.date}
      className={cn(
        'flex min-w-0 flex-col rounded-xl border border-border/60 text-left transition-colors hover:border-border',
        'data-[state=active]:border-foreground data-[state=active]:bg-card data-[state=active]:ring-1 data-[state=active]:ring-foreground',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        'min-h-[78px] items-center gap-0.5 px-1 py-2.5 sm:min-h-[140px] sm:items-stretch sm:gap-1.5 sm:p-3.5',
      )}
    >
      {/* Phone: five tabs in 343px leave room for the date and one fact, plus a holiday or half day. */}
      <span className="text-xs text-muted-foreground sm:hidden">{weekday}</span>
      <span className="text-base font-semibold leading-tight tabular-nums text-foreground sm:hidden">{Number(day.date.slice(8))}</span>
      {day.market && (
        <span className={cn(PHONE_LINE, 'text-muted-foreground')}>
          {t(day.market.closed ? 'calendarMarketClosedShort' : 'calendarMarketHalfDayShort')}
        </span>
      )}
      <span className={cn(PHONE_LINE, day.mine.length > 0 ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
        {phoneLine}
      </span>

      <span className="hidden flex-wrap items-center gap-x-2 gap-y-1 sm:flex">
        <span className="whitespace-nowrap text-sm font-semibold text-foreground">{fmtDayHeader(day.date)}</span>
        {day.date === today && <span className="text-xs text-muted-foreground">{t('calendarTodayButton')}</span>}
        {day.mine.length > 0 && <StockMark kind="yours" size={18} label={t('calendarTabYours', { count: day.mine.length })} />}
      </span>
      {day.market && <span className="hidden sm:block"><MarketDayChip note={day.market} date={day.date} /></span>}
      {lead ? (
        <span className="hidden text-sm leading-snug text-foreground sm:block">
          {t(`economicName_${lead.kind}`)}{' '}
          <span className="whitespace-nowrap tabular-nums text-muted-foreground">
            {fmtReleaseTimeShort(lead.release_at)}
            {releases.length > 1 && ` +${releases.length - 1}`}
          </span>
        </span>
      ) : (
        !day.market && <span className="hidden text-sm text-muted-foreground sm:block">{t('calendarTabNoEconomic')}</span>
      )}
      {!(day.market?.closed && total === 0) && <span className="hidden text-xs text-muted-foreground sm:block">{earnings}</span>}
      {/* One row: logos that don't fit wrap out of sight. */}
      <span className="mt-auto hidden h-6 flex-wrap gap-1.5 overflow-hidden sm:flex">
        {logos.map((e) => (
          <CompanyLogo key={`${e.type}-${e.symbol}`} name={e.name || e.symbol} ticker={e.symbol} logoUrl={e.logoUrl} size={24} loading="eager" decorative />
        ))}
      </span>
    </TabsPrimitive.Trigger>
  );
}
