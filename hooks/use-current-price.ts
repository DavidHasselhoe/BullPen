'use client';

import { useQuery } from '@tanstack/react-query';
import { useLivePrices } from '@/hooks/use-live-prices';
import { useStockQuote } from '@/hooks/use-stock-price';
import { useChartPrefs } from '@/hooks/use-chart-prefs';
import type { ExtendedHoursQuote } from '@/lib/twelvedata/twelvedata-client';

/**
 * The price the stock page header shows, for any other card that marks "the
 * current price": a live tick, else the pre/after-hours trade when extended
 * hours are on and it moved, else the last quote. On 2026-12-01 Key Numbers
 * marked NVDA's $152.55 close on its year range while the header read the
 * $159.30 pre-market price. Reads the same queries as StockPricePanel, so it
 * adds no request of its own.
 */
export function useCurrentPrice(ticker: string): number | null {
  const live = useLivePrices([ticker]).get(ticker);
  const { data: quote } = useStockQuote(ticker);
  const { prefs } = useChartPrefs();
  const { data: ext } = useQuery<{ success: boolean; data: ExtendedHoursQuote | null }>({
    queryKey: ['extended-hours', ticker],
    queryFn: async () => (await fetch(`/api/stock/${ticker}/extended-hours`)).json(),
    enabled: !!ticker,
    staleTime: 60 * 1000,
  });
  const extHours = prefs.showExtendedHours ? ext?.data : null;
  return live?.price
    ?? (extHours && Math.abs(extHours.changePercent) >= 0.005 ? extHours.price : null)
    ?? quote?.c
    ?? null;
}
