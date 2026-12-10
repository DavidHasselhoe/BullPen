'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowRightIcon } from '@/components/icons/arrow';
import { getRows, sessionRank } from '@/components/dashboard/ComingUp';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { useClock } from '@/hooks/use-clock';
import { addDays, todayET } from '@/lib/dates/calendar-format';
import { economyHref, fmtReleaseTimeShort, type EconomicEvent } from '@/lib/market-data/economic-kinds';
import { RESULT_KINDS_NOTIFIED } from '@/lib/market-data/economic-verdict';
import { slugToAssetPath } from '@/lib/assets/asset-type';
import type { CurrencyCode } from '@/lib/currency/currency-conversion';
import type { HoldingWithPrice } from '@/components/holdings/types';
import { holdingName, money } from './format';

const DAYS_AHEAD = 14;
const SHOWN = 3;

type Item =
  | { kind: 'earnings'; date: string; symbol: string; time?: string; estimated?: boolean }
  | { kind: 'dividend'; date: string; symbol: string }
  | { kind: 'economic'; date: string; event: EconomicEvent };

/**
 * The next two weeks as they touch these holdings: earnings, ex-dividend days,
 * and the few economic releases that move everything. Same feeds as Home's
 * Coming up, limited to what the reader owns and worded around their stake.
 */
export function ComingUpHoldings({ holdings, currency, roundNumbers }: { holdings: HoldingWithPrice[]; currency: CurrencyCode; roundNumbers: boolean }) {
  const { t: tTools } = useTranslation('tools');
  const locale = useIntlLocale();
  useClock();
  const from = todayET();
  const to = addDays(from, DAYS_AHEAD - 1);
  const symbols = useMemo(() => holdings.map((h) => h.symbol).sort().join(','), [holdings]);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['holdings-next-coming-up', from, symbols],
    queryFn: async (): Promise<Item[]> => {
      const range = `from=${from}&to=${to}&symbols=${encodeURIComponent(symbols)}`;
      const [earnings, dividends, economic] = await Promise.all([
        getRows<{ symbol: string; date: string; time?: string; date_estimated?: boolean }>(`/api/calendar/earnings?${range}`),
        getRows<{ symbol: string; ex_dividend_date: string }>(`/api/calendar/dividends?${range}`),
        getRows<EconomicEvent>(`/api/calendar/economic?from=${from}&to=${to}`),
      ]);
      return [
        ...earnings.map((e): Item => ({ kind: 'earnings', date: e.date, symbol: e.symbol, time: e.time, estimated: e.date_estimated })),
        ...dividends.map((d): Item => ({ kind: 'dividend', date: d.ex_dividend_date, symbol: d.symbol })),
        ...economic.filter((e) => RESULT_KINDS_NOTIFIED.includes(e.kind)).map((e): Item => ({ kind: 'economic', date: e.date, event: e })),
      ];
    },
    enabled: symbols.length > 0,
    staleTime: 60 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const items = useMemo(() => {
    const order = (i: Item) => (i.kind === 'earnings' ? sessionRank(i.time) : i.kind === 'dividend' ? -1 : 3);
    return [...(data ?? [])].sort((a, b) => a.date.localeCompare(b.date) || order(a) - order(b)).slice(0, SHOWN);
  }, [data]);

  const bySymbol = useMemo(() => new Map(holdings.map((h) => [h.symbol, h])), [holdings]);
  const invested = holdings.reduce((s, h) => s + (h.marketValue ?? 0), 0);

  const when = (d: string) => {
    const days = Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
    const date = new Date(`${d}T12:00:00Z`).toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
    return days === 0 ? `Today, ${date}` : days === 1 ? `Tomorrow, ${date}` : `${date} · in ${days} days`;
  };

  const describe = (i: Item): { title: string; body: string; href: string } => {
    if (i.kind === 'economic') {
      const name = tTools(`economicName_${i.event.kind}`);
      return {
        title: `${name}, ${fmtReleaseTimeShort(i.event.release_at)}`,
        body: `Touches all ${holdings.length} of your holdings at once, not one company. News like this tends to move the whole market.`,
        href: economyHref(i.event.kind) ?? '/tools/economy',
      };
    }
    const h = bySymbol.get(i.symbol);
    const name = h ? holdingName(h) : i.symbol;
    const href = slugToAssetPath(i.symbol);
    if (i.kind === 'dividend') {
      const shares = h?.quantity != null ? `Your ${h.quantity.toLocaleString('en-US', { maximumFractionDigits: 4 })} shares qualify` : 'Shares you hold qualify';
      return { title: `${name} goes ex-dividend`, body: `${shares} for the next payment. Buying from this day on does not.`, href };
    }
    const s = sessionRank(i.time);
    const timing = i.estimated ? 'reports earnings (date not confirmed)' : s === 0 ? 'reports earnings before the open' : s === 2 ? 'reports earnings after the close' : 'reports earnings';
    const stake = h?.marketValue !== undefined && invested > 0
      ? `You own ${money(h.marketValue, currency, roundNumbers)} of ${name}, ${((h.marketValue / invested) * 100).toFixed(1)}% of your holdings. `
      : '';
    return { title: `${name} ${timing}`, body: `${stake}Prices often swing more than usual around earnings.`, href };
  };

  if (isLoading) {
    return (
      <section aria-labelledby="coming-up-title" className="space-y-3">
        <h2 id="coming-up-title" className="text-lg font-semibold tracking-tight">Coming up for your holdings</h2>
        <div className="grid gap-3 md:grid-cols-3" aria-hidden>
          {[0, 1, 2].map((i) => <div key={i} className="h-32 animate-shimmer rounded-xl" />)}
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="coming-up-title" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="coming-up-title" className="text-lg font-semibold tracking-tight">Coming up for your holdings</h2>
        <Link href="/tools/calendar" className="inline-flex min-h-9 items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          Full calendar <ArrowRightIcon className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>
      {isError ? (
        <p role="alert" className="text-sm text-muted-foreground">The calendar did not load. Refresh the page to try again.</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing scheduled for your holdings in the next two weeks.</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-3">
          {items.map((i) => {
            const d = describe(i);
            return (
              <li key={i.kind === 'economic' ? i.event.id : `${i.kind}-${i.symbol}-${i.date}`}>
                <Link href={d.href} className="flex h-full flex-col gap-1.5 rounded-xl border border-border/60 bg-card p-4 transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-border hover:shadow-md motion-reduce:hover:translate-y-0">
                  <span className="font-mono text-xs text-muted-foreground">{when(i.date)}</span>
                  <span className="text-sm font-semibold text-foreground">{d.title}</span>
                  <span className="text-sm leading-relaxed text-muted-foreground">{d.body}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
