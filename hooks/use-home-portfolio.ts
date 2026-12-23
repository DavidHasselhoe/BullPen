'use client';

import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/use-auth';
import { useHoldings } from '@/hooks/use-holdings';
import { isOpenPosition } from '@/lib/holdings/open-position';
import { useWatchlist } from '@/hooks/use-watchlist';
import { useExchangeRates } from '@/hooks/use-exchange-rates';
import { useCashValue } from '@/hooks/use-cash-value';
import { isLastSession, useTradingSession, type TradingSession } from '@/hooks/use-trading-session';
import { convertCurrency, listingToUsd, type CurrencyCode } from '@/lib/currency/currency-conversion';
import { fetchHoldingQuotes, type BatchQuote } from '@/lib/holdings/holding-quotes';
import { keepLastGood } from '@/lib/holdings/quote-age';

export interface HomeMover {
  symbol: string;
  name: string;
  logoUrl: string | null;
  held: boolean;
  price: number;
  change: number;
  changePercent: number;
}

/**
 * Everything Home knows about the person's own money, from one quote request
 * over holdings and watchlist together. The numbers use the same request and
 * the same rules as My Holdings (fetchHoldingQuotes, useCashValue), so the
 * total on Home is the total on Holdings.
 *
 * `todayPct` is on invested value, as on Holdings: cash has no day change.
 *
 * `refresh` keeps the prices current while the page is open. One caller per
 * page is enough: they all share the query.
 */
export function useHomePortfolio({ refresh = false }: { refresh?: boolean } = {}) {
  const { user, isAuthenticated } = useAuth();
  const { data: allHoldings, isLoading: holdingsLoading } = useHoldings();
  const { data: watchlist, isLoading: watchlistLoading } = useWatchlist();
  const session = useTradingSession();

  const homeCurrency: CurrencyCode = (() => {
    const c = (user?.settings as Record<string, unknown> | null)?.default_currency as string | undefined;
    return !c || c === 'exchange' ? 'USD' : (c as CurrencyCode);
  })();
  // Fully sold positions keep a zero-quantity row for undo and chart history.
  const holdings = useMemo(
    () => (allHoldings ?? []).filter(isOpenPosition),
    [allHoldings],
  );

  // A EUR listing needs EUR→USD even for a USD user, as on My Holdings.
  const rates = useExchangeRates(homeCurrency, holdings.some((h) => (h.trading_currency ?? 'USD') !== 'USD'));
  // Without rates (still loading, or the request failed) the math runs at 1 to 1, so every
  // amount is in dollars and says so, as on My Holdings.
  const currency: CurrencyCode = homeCurrency === 'USD' || rates.data ? homeCurrency : 'USD';
  const usdRate = currency === 'USD' || !rates.data ? 1 : convertCurrency(1, 'USD', currency, rates.data);
  const cashValue = useCashValue(currency, usdRate, !!rates.data);

  const symbols = useMemo(() => {
    const set = new Set<string>();
    for (const h of holdings) set.add(h.symbol);
    for (const w of watchlist ?? []) set.add(w.symbol);
    return [...set].sort();
  }, [holdings, watchlist]);

  const prepost = session !== 'regular';
  const queryClient = useQueryClient();
  const quotesKey = ['home-quotes', symbols, prepost];
  const quotesQuery = useQuery({
    queryKey: quotesKey,
    queryFn: async () => {
      // A failed refresh keeps the last good prices, marked stale. With none to keep, it is an error.
      const last = queryClient.getQueryData<Record<string, BatchQuote>>(quotesKey);
      const fetched = await fetchHoldingQuotes(symbols, holdings, prepost).catch((e) => {
        if (last && Object.keys(last).length > 0) return {};
        throw e;
      });
      return keepLastGood(fetched, last, Date.now());
    },
    refetchInterval: (query) => {
      if (!refresh || isLastSession(session)) return false;
      const got = Object.values(query.state.data ?? {});
      if (got.length > 0 && got.every((q) => q.stale)) return 60 * 1000;
      return session === 'pre-market' ? 90 * 1000 : 3 * 60 * 1000;
    },
    enabled: isAuthenticated && symbols.length > 0,
    staleTime: session === 'pre-market' ? 90 * 1000 : 3 * 60 * 1000,
    gcTime: 5 * 60 * 1000,
  });
  const quotes = quotesQuery.data;

  const portfolio = useMemo(() => {
    if (!quotes || holdings.length === 0) return null;
    let valueUSD = 0;
    let changeUSD = 0;
    let priced = 0;
    for (const h of holdings) {
      const q = quotes[h.symbol];
      if (!q || !h.quantity) continue;
      const fx = listingToUsd(h.trading_currency, rates.data);
      valueUSD += q.price * h.quantity * fx;
      changeUSD += (q.change ?? 0) * h.quantity * fx;
      priced++;
    }
    if (priced === 0) return null;
    const prevUSD = valueUSD - changeUSD;
    return {
      value: valueUSD * usdRate + cashValue,
      todayChange: changeUSD * usdRate,
      todayPct: prevUSD > 0 ? (changeUSD / prevUSD) * 100 : 0,
    };
  }, [quotes, holdings, rates.data, usdRate, cashValue]);

  const meta = useMemo(() => {
    const map = new Map<string, { name: string; logoUrl: string | null; held: boolean }>();
    for (const w of watchlist ?? []) map.set(w.symbol, { name: w.company_name || w.symbol, logoUrl: null, held: false });
    for (const h of holdings) map.set(h.symbol, { name: h.company_name || h.symbol, logoUrl: h.logo_url ?? null, held: true });
    return map;
  }, [holdings, watchlist]);

  const movers = useMemo((): HomeMover[] => {
    if (!quotes) return [];
    return symbols
      .filter((s) => quotes[s] && Number.isFinite(quotes[s].changePercent))
      .map((s) => ({ symbol: s, ...meta.get(s)!, ...quotes[s] }))
      .sort((a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent))
      .slice(0, 5);
  }, [quotes, symbols, meta]);

  return {
    /** What the amounts are in: the user's currency, or USD while there is no rate for it. */
    currency,
    /** 1 USD in `currency`, for converting USD-denominated series. */
    usdRate,
    /** 1 unit of a holding's listing currency in USD; quotes arrive in that currency. */
    toUsd: (h: { trading_currency: string | null }) => listingToUsd(h.trading_currency, rates.data),
    session: session as TradingSession,
    holdings,
    /** Name, logo and whether it is held, per symbol on Home (holdings win over the watchlist). */
    meta,
    symbols,
    hasHoldings: holdings.length > 0,
    hasWatchlist: (watchlist?.length ?? 0) > 0,
    /** Nothing tracked yet: the new-user state. Only true once both lists have loaded. */
    isNew: !holdingsLoading && !watchlistLoading && holdings.length === 0 && (watchlist?.length ?? 0) === 0,
    isLoading: holdingsLoading || watchlistLoading || rates.isLoading || (symbols.length > 0 && quotesQuery.isLoading),
    /** Holdings or watchlist still loading: `symbols` isn't final yet. Cards that need only the symbols wait on this, not on prices. */
    listsLoading: holdingsLoading || watchlistLoading,
    pricesFailed: quotesQuery.isError || (!!quotes && symbols.length > 0 && Object.keys(quotes).length === 0),
    portfolio,
    movers,
    /** Raw quotes (USD), keyed by symbol. */
    quotes,
  };
}
