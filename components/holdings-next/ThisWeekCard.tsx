'use client';

import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Trans, useTranslation } from 'react-i18next';
import { getRows, sessionRank } from '@/components/dashboard/ComingUp';
import { DayContributors } from '@/components/holdings/performance-calendar/DayContributors';
import { PerformanceCalendar } from '@/components/holdings/performance-calendar/PerformanceCalendar';
import { buildWeekRow, fmtCompactSignedCurrency, type DayCellModel } from '@/components/holdings/performance-calendar/calendar-model';
import { useDailyPerformance } from '@/components/holdings/performance-calendar/use-daily-performance';
import type { HoldingWithPrice } from '@/components/holdings/types';
import { MarketClosedIcon } from '@/components/icons/market-closed';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { useClock } from '@/hooks/use-clock';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { useUserSettings } from '@/hooks/use-user-settings';
import { slugToAssetPath } from '@/lib/assets/asset-type';
import type { CurrencyCode } from '@/lib/currency/currency-conversion';
import { addDays, monthKeyOf, todayET, weekRangeOf } from '@/lib/dates/calendar-format';
import { summarize, withLiveDay, type DailyPerformanceDay } from '@/lib/holdings/daily-performance';
import { direction } from '@/lib/holdings/day-move';
import { economyHref, fmtReleaseTimeShort, type EconomicEvent } from '@/lib/market-data/economic-kinds';
import { RESULT_KINDS_NOTIFIED } from '@/lib/market-data/economic-verdict';
import { cn } from '@/lib/utils';
import { holdingName, money, signedMoney, signedPct, toneClass } from './format';
import { textLink, UpCard } from './UpCard';
import { upcomingPayments, useDividendFormat, useDividends } from './use-dividends';

const DAYS_AHEAD = 14;
const SHOWN = 5;
const SHOWN_LATER = 3;

type Report = { symbol: string; date: string; time?: string; date_estimated?: boolean };
interface Item { key: string; date: string; rank: number; text: ReactNode; href?: string }

interface Props {
  holdings: HoldingWithPrice[];
  currency: CurrencyCode;
  fxRate: number;
  roundNumbers: boolean;
  isLoading: boolean;
  /** Today's cell from the page's own prices, see liveDay(). */
  liveToday: DailyPerformanceDay | null;
}

const weekdayName = (date: string, locale: string, weekday: 'short' | 'long' = 'short') =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString(locale, { weekday, timeZone: 'UTC' }).replace(/\.$/, '');

/** Monday to Friday as it went, then what is still coming up for the things the reader owns. */
export function ThisWeekCard({ holdings, currency, fxRate, roundNumbers, isLoading, liveToday }: Props) {
  const { t } = useTranslation('holdings');
  const locale = useIntlLocale();
  const [expanded, setExpanded] = useState(false);
  const today = todayET();
  const { from, to } = weekRangeOf(today);

  // The route answers one month at a time, and a week can touch two.
  const crosses = monthKeyOf(from) !== monthKeyOf(to);
  const a = useDailyPerformance(monthKeyOf(from));
  const b = useDailyPerformance(monthKeyOf(to), crosses);
  const loading = isLoading || a.isLoading || (crosses && b.isLoading);
  const failed = a.isError || a.isGated || (crosses && (b.isError || b.isGated));

  const holidays = crosses ? [...a.holidays, ...b.holidays] : a.holidays;
  const live = liveToday && !holidays.some((h) => h.date === liveToday.date) ? liveToday : null;
  const week = buildWeekRow(from, to, withLiveDay(crosses ? [...a.days, ...b.days] : a.days, live), holidays);
  const days = week.flatMap((c) => (c.data ? [c.data] : []));
  // With part of the week missing, a total would be a wrong number.
  const total = !loading && !failed && days.length > 0 ? summarize(days) : null;
  const amount = (total?.pnlUsd ?? 0) * fxRate;
  const dir = direction(amount, roundNumbers ? 0 : 2);
  // Crypto also trades at the weekend. Those days are in the week's total, so they are named too.
  const weekend = week.slice(5).filter((c) => c.data);

  return (
    <UpCard
      title={t('nextWeekTitle')}
      action={<button type="button" onClick={() => setExpanded(true)} aria-label={t('nextWeekExpand')} className={textLink}>{t('perfCalExpand')}</button>}
    >
      {loading ? (
        <Skeleton className="mt-3 h-4 w-56 max-w-full" />
      ) : failed ? (
        <p role="alert" className="mt-2.5 text-sm text-(--body)">{t('perfCalGatedShort')}</p>
      ) : (
        <p className="mt-2.5 text-sm text-(--body)">
          {total ? (
            <Trans
              t={t}
              i18nKey={`nextWeekSoFar_${dir}`}
              values={{ amount: money(Math.abs(amount), currency, roundNumbers) }}
              components={{ b: <span className="font-semibold tabular-nums text-foreground" /> }}
            />
          ) : t('nextWeekNoDays')}
        </p>
      )}

      <ul className="mt-3.5 grid grid-cols-[repeat(5,minmax(0,1fr))_minmax(0,1.1fr)] gap-1 sm:gap-1.5" aria-busy={loading}>
        {week.slice(0, 5).map((c) => (
          <Day key={c.date} cell={loading ? { ...c, data: null } : c} currency={currency} fxRate={fxRate} roundNumbers={roundNumbers} />
        ))}
        <li className="@container flex min-h-[74px] flex-col rounded-[10px] border border-border bg-muted p-1.5 sm:min-h-[84px] sm:p-2.5">
          <span className="text-[11px] text-muted-foreground">{t('nextWeekTotal')}</span>
          {total && <Pct pct={total.pct} roundNumbers={roundNumbers} className="mt-auto" />}
        </li>
      </ul>
      {!loading && weekend.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {weekend.map((c) => (
            <span key={c.date} className="whitespace-nowrap">
              {weekdayName(c.date!, locale)}{' '}
              <span className={cn('font-mono tabular-nums', toneClass(direction(c.data!.pct, roundNumbers ? 1 : 2)))}>
                {signedPct(c.data!.pct, roundNumbers)} ({signedMoney(c.data!.pnlUsd * fxRate, currency, roundNumbers)})
              </span>
            </span>
          ))}
        </p>
      )}

      <Upcoming
        holdings={holdings}
        today={today}
        weekEnd={to}
        closed={week.flatMap((c) => (c.holidayLabel && c.date! >= today ? [{ date: c.date!, name: c.holidayLabel }] : []))}
      />

      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader><DialogTitle>{t('perfCalTitle')}</DialogTitle></DialogHeader>
          <PerformanceCalendar currency={currency} fxRate={fxRate} liveToday={liveToday} />
        </DialogContent>
      </Dialog>
    </UpCard>
  );
}

/** Two decimals where they fit, one where the cell is a phone's. */
function Pct({ pct, roundNumbers, className }: { pct: number; roundNumbers: boolean; className?: string }) {
  return (
    <span className={cn('whitespace-nowrap font-mono text-[11px] font-medium tabular-nums @min-[54px]:text-[13px]', className)}>
      <span className={cn('@min-[54px]:hidden', toneClass(direction(pct, 1)))}>{signedPct(pct, true)}</span>
      <span className={cn('hidden @min-[54px]:inline', toneClass(direction(pct, roundNumbers ? 1 : 2)))}>{signedPct(pct, roundNumbers)}</span>
    </span>
  );
}

function Day({ cell, currency, fxRate, roundNumbers }: { cell: DayCellModel; currency: CurrencyCode; fxRate: number; roundNumbers: boolean }) {
  const { t } = useTranslation('holdings');
  const locale = useIntlLocale();
  const look = cn(
    'flex min-h-[74px] w-full flex-col rounded-[10px] border p-1.5 text-left sm:min-h-[84px] sm:p-2.5',
    cell.isToday ? 'border-foreground bg-background' : cell.data ? 'border-border' : 'border-dashed border-border',
  );
  const head = (
    <>
      <span className="text-[11px] text-muted-foreground">{weekdayName(cell.date!, locale)}</span>
      <span className="font-mono text-xs tabular-nums text-muted-foreground">{cell.dayOfMonth}</span>
    </>
  );

  if (!cell.data) {
    return (
      <li className={look}>
        {head}
        {cell.holidayLabel && (
          <span title={cell.holidayLabel} className="mt-auto flex text-muted-foreground">
            <MarketClosedIcon className="h-3.5 w-3.5" aria-hidden />
            <span className="sr-only">{t('perfCalMarketClosedFor', { holiday: cell.holidayLabel })}</span>
          </span>
        )}
      </li>
    );
  }
  const amount = cell.data.pnlUsd * fxRate;
  return (
    <li>
      <Popover>
        <PopoverTrigger
          aria-label={t('nextWeekDay', { day: weekdayName(cell.date!, locale, 'long'), pct: signedPct(cell.data.pct, roundNumbers), amount: signedMoney(amount, currency, roundNumbers) })}
          className={cn(look, 'transition-colors hover:border-muted-foreground')}
        >
          {head}
          <span className="@container mt-auto flex w-full flex-col pt-1.5">
            <Pct pct={cell.data.pct} roundNumbers={roundNumbers} />
            <span className={cn('hidden whitespace-nowrap font-mono text-[11px] tabular-nums @min-[54px]:block', toneClass(direction(amount, 0)))}>
              {fmtCompactSignedCurrency(amount, currency)}
            </span>
          </span>
        </PopoverTrigger>
        <PopoverContent align="center" className="w-64 p-0">
          <DayContributors day={cell.data} fxRate={fxRate} currency={currency} isToday={cell.isToday} />
        </PopoverContent>
      </Popover>
    </li>
  );
}

/**
 * Paydays, earnings, the economic releases that move everything, and closed
 * days. The rest of this week first. With nothing left in it, the next few after.
 */
function Upcoming({ holdings, today, weekEnd, closed }: {
  holdings: HoldingWithPrice[];
  today: string;
  weekEnd: string;
  closed: { date: string; name: string }[];
}) {
  const { t } = useTranslation('holdings');
  const { t: tTools } = useTranslation('tools');
  const locale = useIntlLocale();
  useClock(); // release times follow the reader's time zone and clock
  const { dividendsHidden } = useUserSettings();
  const usd = useDividendFormat();
  const last = addDays(today, DAYS_AHEAD - 1);
  const symbols = useMemo(() => holdings.map((h) => h.symbol), [holdings]);
  const symbolsKey = useMemo(() => [...symbols].sort().join(','), [symbols]);

  const calendar = useQuery({
    queryKey: ['holdings-next-week', today, symbolsKey],
    queryFn: async () => {
      const range = `from=${today}&to=${last}`;
      const [earnings, economic] = await Promise.all([
        getRows<Report>(`/api/calendar/earnings?${range}&symbols=${encodeURIComponent(symbolsKey)}`),
        getRows<EconomicEvent>(`/api/calendar/economic?${range}`),
      ]);
      return { earnings, economic: economic.filter((e) => RESULT_KINDS_NOTIFIED.includes(e.kind)) };
    },
    enabled: symbols.length > 0,
    staleTime: 60 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  const dividends = useDividends(symbols, !dividendsHidden);

  if (symbols.length === 0 || calendar.isLoading || dividends.isLoading) {
    return <div className="mt-4 space-y-2" aria-hidden>{[0, 1, 2].map((i) => <Skeleton key={i} className="h-4 w-full max-w-xs" />)}</div>;
  }

  const nameOf = (symbol: string) => {
    const h = holdings.find((x) => x.symbol === symbol);
    return h ? holdingName(h) : symbol;
  };
  const items: Item[] = [
    ...closed.map((c): Item => ({ key: `closed-${c.date}`, date: c.date, rank: 0, text: t('perfCalMarketClosedFor', { holiday: c.name }) })),
    ...(dividends.data && !dividendsHidden ? upcomingPayments(dividends.data) : [])
      .filter((e) => e.payDate && e.payDate <= last)
      .map((e): Item => ({
        key: `pay-${e.symbol}-${e.exDate}`,
        date: e.payDate!,
        rank: 1,
        href: slugToAssetPath(e.symbol),
        text: e.total == null
          ? t('nextWeekPayShare', { name: nameOf(e.symbol), amount: usd.money(e.perShare) })
          : e.kind === 'projected'
            ? t('nextWeekPayAbout', { name: nameOf(e.symbol), amount: usd.money(e.total) })
            : <Trans t={t} i18nKey="nextWeekPay" values={{ name: nameOf(e.symbol), amount: `+${usd.money(e.total)}` }} components={{ m: <span className="font-mono tabular-nums text-(--gain-text)" /> }} />,
      })),
    ...(calendar.data?.earnings ?? []).map((e): Item => {
      const session = sessionRank(e.time);
      const when = e.date_estimated ? 'maybe' : session === 0 ? 'before' : session === 2 ? 'after' : 'day';
      return { key: `earn-${e.symbol}-${e.date}`, date: e.date, rank: 2 + session, href: slugToAssetPath(e.symbol), text: t(`nextWeekEarn_${when}`, { name: nameOf(e.symbol) }) };
    }),
    ...(calendar.data?.economic ?? []).map((e): Item => ({
      key: e.id,
      date: e.date,
      rank: 3,
      href: economyHref(e.kind) ?? '/tools/economy',
      text: `${tTools(`economicName_${e.kind}`)}, ${fmtReleaseTimeShort(e.release_at)}`,
    })),
  ].sort((x, y) => x.date.localeCompare(y.date) || x.rank - y.rank);

  const thisWeek = items.filter((i) => i.date <= weekEnd);
  const shown = thisWeek.length > 0 ? thisWeek.slice(0, SHOWN) : items.slice(0, SHOWN_LATER);
  const hidden = Math.max(0, thisWeek.length - SHOWN);
  const dayOf = (d: string) =>
    d === today
      ? t('nextWeekToday')
      : new Date(`${d}T12:00:00Z`)
          .toLocaleDateString(locale, d <= weekEnd ? { weekday: 'short', timeZone: 'UTC' } : { month: 'short', day: 'numeric', timeZone: 'UTC' })
          .replace(/\.$/, '');

  return (
    <div className="mt-4 text-[13px] text-(--body)">
      {calendar.isError && (
        <p role="alert" className="mb-2">
          {t('nextWeekCalendarFailed')}{' '}
          <button type="button" onClick={() => calendar.refetch()} disabled={calendar.isFetching} className={textLink}>{t('insightRetry')}</button>
        </p>
      )}
      {thisWeek.length === 0 && !calendar.isError && <p className="mb-2">{t(items.length > 0 ? 'nextWeekNothing' : 'nextWeekNothingAtAll')}</p>}
      {shown.length > 0 && (
        <ul className="space-y-2">
          {shown.map((i) => (
            <li key={i.key} className="flex gap-2">
              <span className="w-12 shrink-0 tabular-nums text-muted-foreground">{dayOf(i.date)}</span>
              {i.href
                ? <Link href={i.href} className="hn-hit min-w-0 decoration-muted-foreground/50 underline-offset-[3px] hover:underline">{i.text}</Link>
                : <span className="min-w-0">{i.text}</span>}
            </li>
          ))}
        </ul>
      )}
      <Link href="/tools/calendar" className={cn(textLink, 'mt-3.5 inline-block')}>
        {hidden > 0 ? t('nextWeekMore', { count: hidden }) : t('nextWeekCalendar')} <span aria-hidden>→</span>
      </Link>
    </div>
  );
}
