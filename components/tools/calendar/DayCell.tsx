'use client';

import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { LogoTile } from './LogoTile';
import { EconomicChip } from './EconomicEvents';
import { fmtFullDate } from '@/lib/dates/calendar-format';
import { useClock } from '@/hooks/use-clock';
import { fmtClockTime } from '@/lib/dates/clock';
import { etWallToUnix } from '@/lib/market-data/trading-day';
import type { DayModel, MarketDayNote } from './types';

interface DayCellProps {
  model: DayModel;
  today: string;
  mySymbols: Set<string>;
  ownedSymbols: Set<string>;
  onOpenDay: (date: string) => void;
  /** Roving-tabindex: only the active cell is in the tab order. */
  tabIndex?: number;
}

/**
 * "Market closed · Thanksgiving" or "Closes 7:00 PM · Day after Thanksgiving".
 * Neutral, not a warning: nothing is wrong, the exchange is just shut. In a
 * month cell it shrinks to one word (the name is in the title tooltip), and on
 * a phone-width month column to nothing: the muted cell carries it there.
 */
export function MarketDayChip({ note, date, compact }: { note: MarketDayNote; date: string; compact?: boolean }) {
  const { t } = useTranslation('tools');
  useClock(); // re-render when the time zone or 12/24h clock changes
  let label = t('calendarMarketClosed');
  if (!note.closed && note.earlyCloseET) {
    const [y, m, d] = date.split('-').map(Number);
    const [hh, mm] = note.earlyCloseET.split(':').map(Number);
    label = t('calendarMarketClosesAt', { time: fmtClockTime(new Date(etWallToUnix(y, m, d, hh, mm) * 1000)) });
  }
  if (compact) {
    return (
      <span title={note.name ? `${label} · ${note.name}` : label} className="hidden text-xs font-medium leading-tight text-muted-foreground sm:block">
        {note.closed ? t('calendarMarketClosedShort') : t('calendarMarketHalfDayShort')}
      </span>
    );
  }
  return (
    <span className="flex flex-col rounded-md border border-border/70 bg-foreground/[0.04] px-1.5 py-0.5 text-xs leading-tight">
      <span className="font-medium text-foreground">{label}</span>
      {note.name && <span className="text-muted-foreground">{note.name}</span>}
    </span>
  );
}

/** A day in the month grid: the number, the market note, economic chips and the biggest companies' logos. */
export function DayCell({ model, today, mySymbols, ownedSymbols, onOpenDay, tabIndex }: DayCellProps) {
  const { t } = useTranslation('tools');
  const isToday = model.date === today;
  const sizeClass = 'min-h-[52px] p-1 sm:min-h-[100px] sm:p-1.5';
  const header = (
    <span className={cn('text-xs font-bold leading-none', isToday ? 'text-primary' : 'text-muted-foreground')}>
      {Number(model.date.slice(8, 10))}
    </span>
  );
  const marketChip = model.market && <MarketDayChip note={model.market} date={model.date} compact />;

  if (model.total === 0 && model.economic.length === 0) {
    return (
      <div
        data-cal-cell
        data-date={model.date}
        className={cn('flex flex-col gap-1 rounded-lg', sizeClass, model.market?.closed && 'bg-muted/50')}
      >
        {header}
        {marketChip}
      </div>
    );
  }

  return (
    <button
      type="button"
      data-cal-cell
      tabIndex={tabIndex}
      onClick={() => onOpenDay(model.date)}
      aria-label={t('calendarEventsAriaLabel', { count: model.total + model.economic.length, date: fmtFullDate(model.date) })}
      className={cn(
        'flex flex-col gap-1.5 rounded-lg text-left border transition-all',
        'hover:shadow-md hover:-translate-y-0.5 motion-reduce:hover:translate-y-0',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        sizeClass,
        isToday ? 'bg-primary/[0.06] border-primary/30' : 'border-border/50 hover:border-border',
      )}
    >
      {header}
      {marketChip}

      {/* Market-wide releases pinned above company events: a CPI print moves
          everything that day, so it outranks the day's 40th earnings report. */}
      {model.economic.length > 0 && (
        <span className="flex flex-wrap gap-1">
          {model.economic.map((e) => <EconomicChip key={e.id} event={e} />)}
        </span>
      )}

      <span className="flex flex-wrap items-center gap-1 pl-0.5 pt-0.5">
        {model.shown.map((event, i) => (
          <LogoTile
            key={`${event.type}-${event.symbol}-${i}`}
            event={event}
            relation={ownedSymbols.has(event.symbol.toUpperCase()) ? 'owned' : mySymbols.has(event.symbol.toUpperCase()) ? 'watched' : null}
            className={cn(i > 0 && 'hidden sm:flex')}
          />
        ))}
      </span>

      {model.moreCount > 0 && (
        <span className="text-xs font-medium leading-none text-muted-foreground">
          +{model.moreCount}
          <span className="hidden sm:inline"> {t('calendarMoreLabel')}</span>
        </span>
      )}
    </button>
  );
}
