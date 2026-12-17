'use client';

/**
 * EarningsCalendar — beat/miss made visible.
 *
 * Fetches ~15 months of history under its own queryKey (distinct from the
 * upcoming-only snapshot seed) so "Recent Reports" has data to show. Next
 * report leads with a countdown; past quarters render as an expected-vs-actual
 * dot chart (EarningsDotChart) instead of two bare numbers.
 */

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { CalendarIcon } from '@/components/icons/calendar';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useExperienceLevel } from '@/hooks/use-experience-level';
import { useEarningsHistory } from '@/hooks/use-earnings-history';
import { EarningsDotChart, type EarningsDotColumn } from '@/components/stock/EarningsDotChart';
import { EarningsEmailSignup } from '@/components/stock/EarningsEmailSignup';
import { EarningsRecap, useEarningsRecap } from '@/components/stock/EarningsRecap';
import { EarningsStoryButton } from '@/components/stock/EarningsStory';
import type { EarningsCalendar as EarningsItem } from '@/lib/finnhub/finnhub-client';
import { fiscalLabel } from '@/lib/finance/fiscal-label';
import { todayET } from '@/lib/dates/calendar-format';

function formatDate(dateStr: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  }).format(new Date(dateStr + 'T12:00:00Z'));
}

function formatHour(hour: string, t: TFunction): string {
  const h = hour.toLowerCase();
  if (h === 'pre market' || h === 'bmo' || h === 'before-market-open') return t('earningsPreMarket');
  if (h === 'after hours' || h === 'amc' || h === 'after-market-close') return t('earningsAfterHours');
  return '';
}

/**
 * Calendar days from `today` to a report date, both New York dates. Measuring
 * from now to noon UTC and rounding up said "In 1 day" on the report morning
 * itself until 8:00 ET (CCJ on 2026-10-30).
 */
export function daysUntil(dateStr: string, today: string): number {
  return Math.max(0, Math.round((Date.parse(dateStr) - Date.parse(today)) / 86_400_000));
}

/**
 * One report per fiscal quarter, the last four, and the next one, as the dot
 * chart draws them. Shared with the new stock page's earnings card.
 */
export function earningsTimeline(data: EarningsItem[], today: string, t: TFunction) {
  const upcoming = data.filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  // Finnhub can return several rows for the same fiscal quarter (later rows are
  // revisions/placeholders). Keep one per quarter: the earliest row that has an
  // actual EPS — that's the real report date.
  const pastAll = data.filter((e) => e.date < today).sort((a, b) => a.date.localeCompare(b.date));
  const seen = new Map<string, EarningsItem>();
  for (const e of pastAll) {
    const key = e.quarter && e.year ? `${e.year}-Q${e.quarter}` : e.date;
    const existing = seen.get(key);
    if (!existing || (existing.epsActual == null && e.epsActual != null)) seen.set(key, e);
  }
  const past = Array.from(seen.values()).sort((a, b) => b.date.localeCompare(a.date));
  const nextEvent = upcoming[0] ?? null;

  // The last four reports, as the chart shows them (it also counts their beats).
  const recent = past.slice(0, 4);
  const quarterLabel = (e: EarningsItem) =>
    e.quarter && e.year ? fiscalLabel(t, { quarter: e.quarter, year: e.year, offCalendar: e.offCalendar }) : formatDate(e.date);
  const columns: EarningsDotColumn[] = [
    ...[...recent].reverse().map((e) => ({
      key: e.date,
      label: quarterLabel(e),
      date: formatDate(e.date),
      estimate: e.epsEstimate,
      actual: e.epsActual,
      provisional: e.actualSource === 'release' ? ('release' as const) : e.unconfirmed ? ('unconfirmed' as const) : undefined,
    })),
    ...(nextEvent?.epsEstimate != null
      ? [{ key: nextEvent.date, label: quarterLabel(nextEvent), date: formatDate(nextEvent.date), estimate: nextEvent.epsEstimate, actual: null, upcoming: true, estimatedDate: nextEvent.estimated }]
      : []),
  ];
  return { recent, nextEvent, columns };
}

/** `companyName` turns on the signed-out "results by email" signup (stock pages only). */
export function EarningsCalendar({ ticker, companyName }: { ticker: string; companyName?: string }) {
  const { t } = useTranslation('stock');
  const { isSimplified } = useExperienceLevel();
  // Report dates are New York dates; a UTC "today" turns over at 8 p.m. ET.
  const today = todayET();

  const { data, isLoading } = useEarningsHistory(ticker);
  // Started here, beside the history, so the recap arrives with the card instead of after it.
  const { data: recap } = useEarningsRecap(ticker);

  if (isLoading) {
    return (
      <Card className="mb-8">
        <CardHeader>
          <CardTitle role="heading" aria-level={2} className="flex items-center gap-2 text-base font-semibold">
            <CalendarIcon className="h-4 w-4" /> {t('earningsCardTitle')}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Skeleton className="h-16 w-full rounded-lg" />
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-9 w-full rounded-md" />
          ))}
        </CardContent>
      </Card>
    );
  }

  if (!data || data.length === 0) {
    return (
      <Card className="mb-8">
        <CardHeader>
          <CardTitle role="heading" aria-level={2} className="flex items-center gap-2 text-base font-semibold">
            <CalendarIcon className="h-4 w-4" /> {t('earningsCardTitle')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">{t('earningsNoData')}</p>
        </CardContent>
      </Card>
    );
  }

  const { recent, nextEvent, columns } = earningsTimeline(data, today, t);
  return (
    <Card className="mb-8">
      <CardHeader className="pb-2">
        <CardTitle role="heading" aria-level={2} className="flex items-center gap-2 text-base font-semibold">
          <CalendarIcon className="h-4 w-4" /> {t('earningsCardTitle')}
        </CardTitle>
        {isSimplified && (
          <p className="text-xs text-muted-foreground mt-1">
            {t('earningsSimplifiedExplainer')}
          </p>
        )}
      </CardHeader>
      <CardContent className="pt-2 space-y-5">

        {/* Next earnings — countdown leads */}
        {nextEvent && (
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground mb-2">{t('earningsNextReportLabel')}</p>
            <div className="flex items-center justify-between rounded-lg border border-border/50 bg-accent/30 px-4 py-3">
              <div>
                <p className="text-xl font-semibold tabular-nums leading-none">
                  {(() => {
                    const days = daysUntil(nextEvent.date, today);
                    return days === 0 ? t('earningsToday') : days === 1 ? t('earningsTomorrow') : t('earningsInDays', { count: days });
                  })()}
                </p>
                <p className="text-xs text-muted-foreground mt-1.5">
                  {formatDate(nextEvent.date)}
                  {nextEvent.quarter && nextEvent.year && ` · ${fiscalLabel(t, { quarter: nextEvent.quarter, year: nextEvent.year, offCalendar: nextEvent.offCalendar })}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {nextEvent.epsEstimate !== null && (
                  <div className="text-right">
                    <p className="text-xs text-muted-foreground">{isSimplified ? t('earningsExpectedProfitPerShare') : t('earningsEpsEst')}</p>
                    <p className="text-sm font-medium tabular-nums">${nextEvent.epsEstimate.toFixed(2)}</p>
                  </div>
                )}
                {nextEvent.estimated && (
                  <Badge variant="outline" className="text-xs shrink-0 border-dashed" title={t('earningsEstimatedDateHint')}>
                    {t('earningsEstimatedDate')}
                  </Badge>
                )}
                {formatHour(nextEvent.hour, t) && (
                  <Badge variant="outline" className="text-xs shrink-0">
                    {formatHour(nextEvent.hour, t)}
                  </Badge>
                )}
              </div>
            </div>
          </div>
        )}

        {nextEvent && companyName && (
          <EarningsEmailSignup
            symbol={ticker}
            name={companyName}
            date={nextEvent.date}
            estimate={nextEvent.epsEstimate}
            // An unconfirmed actual isn't counted in the streak, so it isn't the sample email either.
            last={recent[0] && !recent[0].unconfirmed ? { date: recent[0].date, actual: recent[0].epsActual, estimate: recent[0].epsEstimate } : null}
          />
        )}

        {/* Upcoming date not announced yet — say so instead of a silent gap */}
        {!nextEvent && recent.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {t('earningsDateNotAnnounced')}
          </p>
        )}

        <EarningsStoryButton ticker={ticker} />

        <EarningsRecap data={recap} />

        {/* Past earnings — actual vs estimate bars */}
        {recent.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">{t('earningsRecentReportsLabel')}</p>
            <EarningsDotChart key={ticker} columns={columns} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
