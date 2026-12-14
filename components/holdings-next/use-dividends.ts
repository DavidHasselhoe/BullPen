import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { nextEntry, type Fmt, type HubResponse } from '@/components/holdings/DividendIncomeCard';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import type { IncomeEntry } from '@/lib/dividends/dividend-income';

/** What the holdings pay. Same query key as DividendIncomeCard, shared by the Dividends and This week cards. */
export function useDividends(symbols: string[], enabled: boolean) {
  const symbolsKey = useMemo(() => [...symbols].sort().join(','), [symbols]);
  return useQuery({
    queryKey: ['holdings-dividends', symbolsKey],
    queryFn: async (): Promise<HubResponse> => {
      const res = await fetch('/api/holdings/dividends');
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? 'failed');
      return json;
    },
    staleTime: 30 * 60 * 1000,
    enabled: enabled && symbols.length > 0,
  });
}

/** Payments still to come, soonest first: a year of them on Pro, each holding's next announced one otherwise. */
export function upcomingPayments(data: HubResponse): IncomeEntry[] {
  return data.year
    ? data.year.months.flatMap((m) => m.entries).filter((e) => e.date >= data.today)
    : data.holdings.flatMap((h) => (h.next ? [nextEntry(h, h.next)] : [])).sort((a, b) => a.date.localeCompare(b.date));
}

/** Dividends are paid, and shown, in US dollars. Copied from DividendIncomeCard, which goes when this page replaces /holdings. */
export function useDividendFormat(): Fmt {
  const locale = useIntlLocale();
  return useMemo(() => {
    const usd = (digits?: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', maximumFractionDigits: digits });
    const date = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' });
    const [money, whole] = [usd(), usd(0)];
    const [day, month, monthLong] = [date({ month: 'short', day: 'numeric' }), date({ month: 'short' }), date({ month: 'long', year: 'numeric' })];
    return {
      money: (n) => money.format(n),
      rounded: (n) => (n >= 10 ? whole.format(n) : money.format(n)),
      day: (d) => day.format(new Date(`${d}T12:00:00Z`)),
      month: (m) => month.format(new Date(`${m}-15T12:00:00Z`)),
      monthLong: (m) => monthLong.format(new Date(`${m}-15T12:00:00Z`)),
    };
  }, [locale]);
}
