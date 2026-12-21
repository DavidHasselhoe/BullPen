'use client';

import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { useClock } from '@/hooks/use-clock';
import { fmtDayHeader, fmtFullDate } from '@/lib/dates/calendar-format';
import { fmtReleaseTimeForViewer, type EconomicEvent } from '@/lib/market-data/economic-kinds';
import { cn } from '@/lib/utils';
import { MarketDayChip } from './DayCell';
import { EconomicDetailRow } from './EconomicEvents';
import { EventRow } from './EventRows';
import { earningsGroups, type EarningsGroup } from './day-view';
import type { DayModel, UnifiedEvent } from './types';

const LIST_LIMIT = 10;

export const GROUP_TITLES = {
  results: 'calendarGroupResults',
  before: 'calendarGroupBefore',
  after: 'calendarGroupAfter',
  unknown: 'calendarGroupUnknown',
} as const satisfies Record<EarningsGroup['key'], string>;

export const SIDE_SECTIONS = [
  { type: 'dividends', title: 'calendarDividendTitle', hint: 'calendarDividendHint' },
  { type: 'splits', title: 'calendarFilterSplits', hint: null },
  { type: 'ipo', title: 'calendarFilterIpos', hint: null },
] as const;

/** Everything on one day. Mount with `key={day.date}` so expanded lists close when the day changes. */
export function DayPanel({ day, today, next, isIncomplete, ownedSymbols }: {
  day: DayModel;
  today: string;
  next: EconomicEvent | null;
  isIncomplete: boolean;
  ownedSymbols: Set<string>;
}) {
  const { t } = useTranslation('tools');
  useClock(); // re-render when the time zone or 12/24h clock changes
  const isPast = day.date < today;
  const groups = earningsGroups(day, isPast);
  const renderRow = (e: UnifiedEvent) => (
    <EventRow
      event={e}
      relation={!day.mine.includes(e) ? null : ownedSymbols.has(e.symbol.toUpperCase()) ? 'owned' : 'watched'}
      isPast={isPast}
    />
  );

  const economy = day.economic.length > 0 && (
    <SideCard>
      {/* The rows bring their own vertical padding. */}
      <div className="-my-3 divide-y divide-border/40">
        {day.economic.map((e) => <EconomicDetailRow key={e.id} event={e} />)}
      </div>
    </SideCard>
  );
  const rest = [
    ...SIDE_SECTIONS.map(({ type, title, hint }) => {
      const events = [...day.mine, ...day.others].filter((e) => e.type === type);
      return events.length > 0 && (
        <SideCard key={type} title={t(title)}>
          {hint && <p className="mb-1.5 mt-0.5 text-sm text-muted-foreground">{t(hint)}</p>}
          <ExpandableList events={events} render={renderRow} />
        </SideCard>
      );
    }),
    next && (
      <SideCard key="next" title={t('calendarNextEconomic', { name: t(`economicName_${next.kind}`) })}>
        <p className="mt-0.5 text-sm tabular-nums text-foreground">
          {fmtDayHeader(next.date)}, {fmtReleaseTimeForViewer(next.release_at, t)}
        </p>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{t(`economicWhy_${next.kind}`)}</p>
      </SideCard>
    ),
  ].filter(Boolean);
  const hasSide = Boolean(economy) || rest.length > 0;
  const isEmpty = day.total === 0 && day.economic.length === 0;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-semibold tracking-tight text-foreground">
          {fmtFullDate(day.date)}
          {day.date === today && <span className="font-normal text-muted-foreground"> {t('calendarTodaySuffix')}</span>}
        </h2>
        {day.market && <MarketDayChip note={day.market} date={day.date} />}
      </div>

      {isEmpty && !isIncomplete && (
        <p className="text-sm text-muted-foreground">{t('calendarNothingOnDay', { date: fmtDayHeader(day.date) })}</p>
      )}

      {groups.length === 0 ? (
        // No earnings: the other sections lead the page instead of sitting in a side column.
        hasSide && (
          <div className="grid items-start gap-5 lg:grid-cols-[repeat(auto-fit,minmax(22rem,1fr))]">
            {economy}
            {rest}
          </div>
        )
      ) : (
        // DOM order is the phone order: economy, earnings, the rest. On desktop earnings move to the main column.
        <div className={cn('grid grid-cols-[minmax(0,1fr)] items-start gap-x-10 gap-y-5', hasSide && 'lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[auto_1fr]')}>
          {economy && <div className="lg:col-start-2">{economy}</div>}
          <div className="flex min-w-0 flex-col gap-7 lg:col-start-1 lg:row-span-2 lg:row-start-1">
            {groups.map((g) => (
              <section key={g.key}>
                <div className="mb-1 flex flex-wrap items-baseline gap-x-2.5 border-b border-border/60 pb-2">
                  <h3 className="text-base font-semibold text-foreground">{t(GROUP_TITLES[g.key])}</h3>
                  <span className="text-xs text-muted-foreground">{t('calendarProfitPerShare')}</span>
                </div>
                <ExpandableList events={g.events} className="gap-x-9 xl:columns-2" render={renderRow} />
              </section>
            ))}
          </div>
          {rest.length > 0 && <div className="flex flex-col gap-5 lg:col-start-2">{rest}</div>}
        </div>
      )}
    </div>
  );
}

function SideCard({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border/60 bg-card px-5 py-4">
      {title && <h3 className="text-base font-semibold text-foreground">{title}</h3>}
      {children}
    </section>
  );
}

/** Ten rows, then a button that opens the rest in place. */
export function ExpandableList({ events, render, className }: { events: UnifiedEvent[]; render: (e: UnifiedEvent) => ReactNode; className?: string }) {
  const { t } = useTranslation('tools');
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <ul className={className}>
        {(expanded ? events : events.slice(0, LIST_LIMIT)).map((e, i) => (
          <li key={`${e.symbol}-${i}`} className="break-inside-avoid">{render(e)}</li>
        ))}
      </ul>
      {events.length > LIST_LIMIT && (
        <Button variant="outline" className="mt-2 h-11 w-full" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
          {expanded ? t('common:showLess') : t('calendarShowAll', { count: events.length })}
        </Button>
      )}
    </>
  );
}
