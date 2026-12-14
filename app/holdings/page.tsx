'use client';

import { useState, useMemo, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { AuthGate } from '@/components/ui/AuthGate';
import { PushPrompt } from '@/components/pwa/PushPrompt';
import { HoldingsPreview } from '@/components/billing/HoldingsPreview';
import { HoldingsTable } from '@/components/holdings/HoldingsTable';
import { AddHoldingModal } from '@/components/holdings/AddHoldingModal';
import { CSVImportModal } from '@/components/holdings/CSVImportModal';
import { ImportUndoBanner } from '@/components/holdings/ImportUndoBanner';
import { HoldingsPieChart } from '@/components/holdings/HoldingsPieChart';
import { PortfolioDashboard } from '@/components/holdings/PortfolioDashboard';
import { PortfolioHealthCard } from '@/components/holdings/PortfolioHealthCard';
import { PortfolioRiskAnalysis } from '@/components/holdings/PortfolioRiskAnalysis';
import { PortfolioPerformanceChart } from '@/components/holdings/PortfolioPerformanceChart';
import { PerformanceCalendarCard } from '@/components/holdings/performance-calendar/PerformanceCalendarCard';
import { DividendIncomeCard } from '@/components/holdings/DividendIncomeCard';
import { TodayInsightCard } from '@/components/holdings/TodayInsightCard';
import { liveDay } from '@/lib/holdings/daily-performance';
import { todayET } from '@/lib/dates/calendar-format';
import { useHoldings, useHoldingSales } from '@/hooks/use-holdings';
import { isOpenPosition } from '@/lib/holdings/open-position';
import { totalReturn } from '@/lib/holdings/total-return';
import { useIsOvernight, useTradingSession } from '@/hooks/use-trading-session';
import { OvernightBadge, OvernightNotice } from '@/components/market/OvernightNotice';
import { fetchHoldingQuotes } from '@/lib/holdings/holding-quotes';
import { useCashValue } from '@/hooks/use-cash-value';
import { useAuth } from '@/hooks/use-auth';
import { useLivePrices } from '@/hooks/use-live-prices';
import { useThrottle } from '@/hooks/use-throttle';
import { createBrowserClient } from '@/lib/supabase/client';
import { useQuery } from '@tanstack/react-query';
import { HoldingsIcon } from '@/components/icons/holdings';
import { LiveIcon } from '@/components/icons/live';
import { ConnectIcon } from '@/components/icons/connect';
import { RefreshIcon } from '@/components/icons/refresh';
import type { HoldingWithPrice } from '@/components/holdings/types';
import { useBrokerageAccounts, useBrokerageConnect } from '@/hooks/use-brokerage';
import { BrokerageConnect } from '@/components/brokerage/BrokerageConnect';
import { useEntitlements } from '@/hooks/use-entitlements';
import { UpgradeCTA } from '@/components/billing/UpgradeCTA';
import { convertCurrency, listingToUsd, type CurrencyCode } from '@/lib/currency/currency-conversion';
import { useExchangeRates } from '@/hooks/use-exchange-rates';
import { useUserSettings } from '@/hooks/use-user-settings';
import { CashBalanceDialog } from '@/components/holdings/CashBalanceDialog';
import { listingMic } from '@/lib/assets/asset-type';

export default function HoldingsPage() {
  const { t } = useTranslation('holdings');
  const { user, isAuthenticated } = useAuth();
  const { data: allHoldings, isLoading: holdingsLoading } = useHoldings({ includeClosed: true });

  // Selling down to 0 shares zeroes out quantity rather than deleting the row
  // (see holdings-db.ts sellHolding) so undo and historical chart reconstruction
  // still work — but a fully-sold position shouldn't linger in the active table.
  // A never-set quantity (manually-tracked position with no share count) is kept.
  const holdings = useMemo(
    () => (allHoldings ?? []).filter(isOpenPosition),
    [allHoldings]
  );
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [hoveredSector, setHoveredSector] = useState<string | null>(null);
  const session = useTradingSession();
  const overnight = useIsOvernight();
  const isPreMarket = session === 'pre-market';
  // Broader than isPreMarket: covers pre-market, after-hours, AND the fully-closed
  // overnight/weekend gap. TwelveData only returns the extended-hours print (the
  // actual last trade) when prepost=true is requested — without it, the batch quote
  // falls back to the plain regular-session close and misses any after-hours move,
  // which is exactly the gap the stock detail page's live-price seed (isOutsideRegularSessionET
  // in lib/twelvedata/twelvedata-client.ts) was built to avoid. Mirrors that same logic
  // here so My Holdings' day change matches the stock detail page at all hours.
  const wantsExtendedPricing = session !== 'regular';

  // Brokerage connect — used for the compact header button
  const { data: brokerageData } = useBrokerageAccounts();
  const connectMutation = useBrokerageConnect();
  const isBrokerageConnected = (brokerageData?.accounts ?? []).some((a) => a.is_active);
  const brokerageConfigured = brokerageData?.configured !== false;
  const canConnectBrokerage = useEntitlements().can('brokerage');

  // Resolve the user's preferred display currency
  const homeCurrency = useMemo((): CurrencyCode => {
    const settings = (user?.settings as Record<string, unknown>) ?? {};
    const c = settings.default_currency as string | undefined;
    if (!c || c === 'exchange') return 'USD';
    return c as CurrencyCode;
  }, [user]);

  // A EUR listing needs EUR→USD even for a USD user, so fetch rates whenever one is
  // held or was sold (sales stay in total P/L and the chart).
  const { data: sales } = useHoldingSales();
  const hasForeignListings = [...holdings, ...(sales ?? [])].some((h) => (h.trading_currency ?? 'USD') !== 'USD');
  const exchangeRates = useExchangeRates(homeCurrency, hasForeignListings);
  const ratesPending = exchangeRates.isLoading;

  // Without rates the math below runs at 1 to 1, so every amount is in dollars and has
  // to say so. A failed request resolves to null and lands here too: the page then
  // stays in USD instead of showing dollars under another currency's name.
  const canConvert = homeCurrency === 'USD' || !!exchangeRates.data;
  const userCurrency: CurrencyCode = canConvert ? homeCurrency : 'USD';

  // Scalar rate: 1 USD = X userCurrency at today's rates (1 when USD). Hoisted out of
  // holdingsWithPrices so PortfolioPerformanceChart can convert its own USD-denominated
  // candle-derived P/L the same way, without duplicating the exchangeRates fetch.
  const currentFxRate = useMemo(
    () =>
      userCurrency === 'USD' || !exchangeRates.data
        ? 1
        : convertCurrency(1, 'USD', userCurrency, exchangeRates.data),
    [userCurrency, exchangeRates.data]
  );

  const { cashBalance } = useUserSettings();
  const cashValue = useCashValue(userCurrency, currentFxRate, !!exchangeRates.data);
  const [isCashDialogOpen, setIsCashDialogOpen] = useState(false);

  // Live price stream — updates prices in real time via WsManager SSE.
  // Holdings pinned to a specific listing (mic_code set) are excluded: the WS
  // tick stream has no mic_code concept and would key off the bare symbol,
  // silently overwriting a correctly mic_code-pinned REST price (from the
  // quotesData query below) with a price for the wrong listing.
  const holdingSymbols = useMemo(
    () => (holdings ?? []).filter((h) => !listingMic(h.mic_code)).map((h) => h.symbol),
    [holdings]
  );
  const livePrices = useLivePrices(holdingSymbols);
  // Throttle the live price Map so the holdingsWithPrices memo (and every downstream
  // component) re-renders at most once every 3 s instead of on every WS tick.
  const throttledLivePrices = useThrottle(livePrices, 3000);

  // Fetch quotes and sectors for all holdings (shared cache with HoldingsTable).
  // Logos are NOT fetched here — they arrive already attached on `holdings` from
  // getHoldings() (lib/holdings/holdings-db.ts), so they render on the first paint
  // instead of waiting on this second, holdings-gated query.
  const quotesData = useQuery({
    queryKey: ['holdings-quotes', holdings?.map((h) => h.symbol), wantsExtendedPricing],
    queryFn: async () => {
      if (!holdings || holdings.length === 0) return { quotes: {}, sectors: {} };

      const supabase = createBrowserClient();
      const sectorMap: Record<string, string | null> = {};

      const tickers = holdings.map((h) => h.symbol);

      // Fetch cached sectors + companies (for sector fallback) in parallel
      const [{ data: companiesData }, { data: cachedSectors }] = await Promise.all([
        supabase.from('companies').select('ticker, sector').in('ticker', tickers),
        supabase.from('ticker_sectors').select('ticker, sector').in('ticker', tickers),
      ]);

      const dbCompanyMap = new Map(
        (companiesData || []).map((c) => [c.ticker, c])
      );

      // Pre-populate sectorMap from ticker_sectors cache (covers tickers absent from companies)
      for (const row of cachedSectors || []) {
        sectorMap[row.ticker] = row.sector;
      }

      // Only enrich tickers with no sector in either source
      const nullSectorTickers = tickers.filter(
        (t) => !dbCompanyMap.get(t)?.sector && !(t in sectorMap)
      );
      if (nullSectorTickers.length > 0) {
        try {
          const enrichRes = await fetch('/api/companies/enrich-sectors', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tickers: nullSectorTickers }),
          });
          if (enrichRes.ok) {
            const enrichData = await enrichRes.json();
            Object.assign(sectorMap, enrichData.sectors ?? {});
          }
        } catch {
          // Non-critical — sectors will show as 'Other' this load and retry next time
        }
      }

      for (const ticker of tickers) {
        const company = dbCompanyMap.get(ticker);
        if (!(ticker in sectorMap)) sectorMap[ticker] = company?.sector ?? null;
      }

      const quotes = await fetchHoldingQuotes(tickers, holdings, wantsExtendedPricing);
      return { quotes, sectors: sectorMap };
    },
    enabled: !!holdings && holdings.length > 0,
    // During pre-market, re-anchor previousClose every 90 s so drift doesn't accumulate.
    // Regular session: 3-minute cache is fine (WebSocket handles real-time).
    // After-hours / closed: 10-minute cache — we just want today's close, no rushing.
    staleTime: isPreMarket ? 90 * 1000 : session === 'regular' ? 3 * 60 * 1000 : 10 * 60 * 1000,
    refetchInterval: isPreMarket ? 90 * 1000 : false,
    gcTime: 5 * 60 * 1000,
  });

  // Combine holdings with quotes, apply currency conversion, and calculate derived values
  const holdingsWithPrices = useMemo((): HoldingWithPrice[] => {
    if (!holdings) return [];

    const quotesMap = quotesData.data?.quotes || {};
    const sectorsMap = quotesData.data?.sectors || {};

    const conv = (usd: number) => usd * currentFxRate;

    // Quotes and avg_price are in the listing's own currency (EUR for a Frankfurt
    // listing); everything below adds up in USD, so convert where they come in.
    const toUsd = (h: { trading_currency: string | null }) => listingToUsd(h.trading_currency, exchangeRates.data);

    // Allocation — use live price where available so the percentages stay current.
    const totalMarketValueUSD = holdings.reduce((sum, holding) => {
      const lp = throttledLivePrices.get(holding.symbol);
      const bq = quotesMap[holding.symbol];
      const price = lp?.price ?? bq?.price;
      return price && holding.quantity ? sum + price * holding.quantity * toUsd(holding) : sum;
    }, cashValue / currentFxRate);

    return holdings.map((holding) => {
      const liveQuote = throttledLivePrices.get(holding.symbol);
      const batchQuote = quotesMap[holding.symbol];
      const logoUrl = holding.logo_url ?? null;
      const sector = sectorsMap[holding.symbol] ?? null;

      const fx = toUsd(holding);
      const currentPriceNative = liveQuote?.price ?? batchQuote?.price;
      const currentPriceUSD = currentPriceNative !== undefined ? currentPriceNative * fx : undefined;

      // batchQuote.stale means the REST fetch missed this symbol and it came
      // from the shared last-price cache instead — only worth flagging when
      // there's also no live tick (a live tick always wins in currentPriceNative
      // above, so the row is truly showing a fresh price either way).
      const isPriceStale = !liveQuote && !!batchQuote?.stale;

      // previousClose anchor — lets us recompute dayChange live as the price moves.
      // Prefer the batch REST quote (price − change); fall back to the live SSE
      // tick's previousClose, which the stream seeds within ~0.5s of page load.
      // (Previously this used only the batch quote, so the column showed 0%/blank
      //  for any symbol the batch missed until it eventually arrived.)
      const previousCloseNative =
        batchQuote && batchQuote.price > 0 && batchQuote.change !== undefined
          ? batchQuote.price - batchQuote.change
          : liveQuote && liveQuote.previousClose > 0
            ? liveQuote.previousClose
            : undefined;

      // Recompute change from live price whenever we have a previous close anchor,
      // else fall back to whatever change the batch or live tick already carries.
      const dayChangeNative =
        currentPriceNative !== undefined && previousCloseNative !== undefined
          ? currentPriceNative - previousCloseNative
          : batchQuote?.change ?? liveQuote?.change;
      const dayChangeUSD = dayChangeNative !== undefined ? dayChangeNative * fx : undefined;

      const dayChangePercent =
        currentPriceNative !== undefined && previousCloseNative && previousCloseNative > 0
          ? ((currentPriceNative - previousCloseNative) / previousCloseNative) * 100
          : batchQuote?.changePercent ?? liveQuote?.changePercent;

      const marketValueUSD =
        currentPriceUSD && holding.quantity ? currentPriceUSD * holding.quantity : undefined;

      // FX-aware P&L: cost basis uses the rate at purchase, current value uses today's rate.
      // The stored rate is USD→purchase_currency on the purchase date, so it only applies to
      // a USD listing still shown in the currency it was saved for. Otherwise (no stored rate,
      // display currency changed since, or a non-USD listing) cost converts at today's rate:
      // the P/L then leaves out the currency move rather than inventing one. A rate of 1 saved
      // in USD and read as USD→NOK showed AAPL at +1074%.
      const purchaseFxRate =
        (holding.trading_currency ?? 'USD') === 'USD' &&
        holding.purchase_currency === userCurrency &&
        holding.purchase_fx_rate != null
          ? holding.purchase_fx_rate
          : currentFxRate;

      const costBasisHome =
        holding.avg_price != null && holding.quantity != null
          ? holding.avg_price * fx * holding.quantity * purchaseFxRate
          : undefined;

      const currentValueHome =
        currentPriceUSD !== undefined && holding.quantity != null
          ? currentPriceUSD * holding.quantity * currentFxRate
          : undefined;

      const unrealizedPL =
        currentValueHome !== undefined && costBasisHome !== undefined
          ? currentValueHome - costBasisHome
          : undefined;

      const unrealizedPLPercent =
        unrealizedPL !== undefined && costBasisHome && costBasisHome > 0
          ? (unrealizedPL / costBasisHome) * 100
          : undefined;

      const allocation =
        marketValueUSD && totalMarketValueUSD > 0
          ? (marketValueUSD / totalMarketValueUSD) * 100
          : undefined;

      return {
        ...holding,
        currentPrice: currentPriceUSD !== undefined ? conv(currentPriceUSD) : undefined,
        currentPriceUSD,
        currentPriceNative,
        dayChange: dayChangeUSD !== undefined ? conv(dayChangeUSD) : undefined,
        dayChangeNative,
        dayChangePercent,
        marketValue: marketValueUSD !== undefined ? conv(marketValueUSD) : undefined,
        unrealizedPL,
        unrealizedPLPercent,
        allocation,
        logoUrl,
        sector,
        isPriceStale,
      };
    });
  }, [holdings, quotesData.data, currentFxRate, exchangeRates.data, userCurrency, throttledLivePrices, cashValue]);

  // Throttle at 3 s so live WebSocket ticks don't thrash the entire UI on every price event.
  // The portfolio value widget updates instantly (it reads livePrices directly via the memo),
  // but the table rows and dashboard stats re-render at most once every 3 seconds.
  const fresh = useMemo(
    () => ({ rows: holdingsWithPrices, currency: userCurrency, rates: exchangeRates.data }),
    [holdingsWithPrices, userCurrency, exchangeRates.data]
  );
  const paced = useThrottle(fresh, 3000);
  // The paced copy trails by up to 3 seconds. Right after a currency switch or when the
  // rates arrive it still holds the old amounts, so the fresh rows are used until it catches up.
  const throttledHoldings =
    paced.currency === userCurrency && paced.rates === exchangeRates.data ? paced.rows : holdingsWithPrices;
  const hasPricedHoldings = throttledHoldings.some((h) => h.currentPrice !== undefined);
  const statsLoading = holdingsLoading || ratesPending || quotesData.isLoading || (!!holdings?.length && !hasPricedHoldings);

  // HoldingsTable and PortfolioRiskAnalysis label amounts with the currency in settings
  // themselves, so without a rate they get no amount ("—") rather than dollars.
  const labelSafe = (rows: HoldingWithPrice[]) =>
    canConvert ? rows : rows.map((h) => ({ ...h, marketValue: undefined, unrealizedPL: undefined }));
  const homeCash = canConvert ? cashValue : cashBalance?.currency === homeCurrency ? cashBalance.amount : null;

  // One "total P/L" for the stat card and the chart's all-time view.
  const total = useMemo(
    () => totalReturn(throttledHoldings, sales, currentFxRate, exchangeRates.data),
    [throttledHoldings, sales, currentFxRate, exchangeRates.data],
  );

  // Today's calendar cell from the same numbers as the Day Change column. Only
  // while a session is live: after the close the fetched daily bar is the real
  // close, and overnight/weekends have no session to show.
  const liveToday = useMemo(
    () => (session === 'pre-market' || session === 'regular' ? liveDay(todayET(), throttledHoldings) : null),
    [session, throttledHoldings]
  );

  if (!isAuthenticated) {
    return (
      <AuthGate
        source="holdings"
        preview={<HoldingsPreview />}
        icon={<HoldingsIcon className="h-7 w-7" />}
        title={t('holdingsGateTitle')}
        description={t('holdingsGateBody')}
      />
    );
  }

  return (
    <div className="container mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      {/* Header. Stacks on phones: side by side, the brokerage button ran
          past the right edge and squeezed the title onto two lines. */}
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:justify-between sm:gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10">
            <HoldingsIcon className="h-5 w-5 text-primary" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 mb-0.5">
              <h1 className="text-2xl font-bold tracking-tight">{t('holdingsTableTitle')}</h1>
              {isPreMarket ? (
                <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-500 bg-amber-500/10 border border-amber-500/20 rounded-full px-2.5 py-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
                  {t('holdingsBadgePreMarket')}
                </span>
              ) : session === 'regular' && livePrices.size > 0 ? (
                <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-500 bg-emerald-500/10 border border-emerald-500/20 rounded-full px-2.5 py-1">
                  <LiveIcon className="h-3 w-3 animate-pulse" />
                  {t('holdingsBadgeLive')}
                </span>
              ) : overnight ? (
                <OvernightBadge />
              ) : null}
            </div>
            {overnight ? (
              <OvernightNotice className="max-w-[60ch]" />
            ) : (
              <p className="text-sm text-muted-foreground">
                {isPreMarket ? t('holdingsSubtitlePreMarket') : t('holdingsSubtitle')}
              </p>
            )}
          </div>
        </div>

        {/* Compact brokerage connect button — only when configured and not yet connected */}
        {brokerageConfigured && !isBrokerageConnected && (
          canConnectBrokerage ? (
            <button
              onClick={() => connectMutation.mutate()}
              disabled={connectMutation.isPending}
              className="shrink-0 flex items-center gap-2 px-3.5 py-2 rounded-lg border border-border/60 bg-card text-sm font-medium text-muted-foreground hover:text-foreground hover:border-border hover:bg-muted/40 transition-all duration-150 disabled:opacity-50"
            >
              {connectMutation.isPending ? (
                <RefreshIcon className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ConnectIcon className="h-3.5 w-3.5" />
              )}
              {t('holdingsConnectBrokerage')}
            </button>
          ) : (
            <UpgradeCTA label={t('holdingsConnectBrokeragePro')} variant="outline" />
          )
        )}
      </div>

      {/* Undo the most recent import, for 24h after it commits */}
      <ImportUndoBanner />

      {/* Connected brokerage — manage, sync, or disconnect (only shown once connected) */}
      {brokerageConfigured && isBrokerageConnected && <BrokerageConnect />}

      {/* One true fact about these stocks, new each day. Waits for the quotes,
          which warm the price cache the server reads. */}
      {holdings.length > 0 && (
        <TodayInsightCard enabled={quotesData.isFetched && !ratesPending} currency={userCurrency} fxRate={currentFxRate} />
      )}

      {/* Stats row — 4 cards */}
      <PortfolioDashboard holdings={throttledHoldings} currency={userCurrency} isLoading={statsLoading} cashValue={cashValue} total={total} />

      {/* Positions come straight after the totals: this page is where you
          manage them, and Home already covers the at-a-glance view. They sat
          fifth, 1,463px down on desktop. */}
      <HoldingsTable
        holdingsWithPrices={labelSafe(holdingsWithPrices)}
        isPricesLoading={quotesData.isLoading}
        onAddClick={() => setIsAddModalOpen(true)}
        onImportClick={() => setIsImportModalOpen(true)}
        hoveredSector={hoveredSector}
        cashValue={cashBalance ? homeCash : null}
        onCashClick={() => setIsCashDialogOpen(true)}
      />
      {throttledHoldings.length > 0 && <PushPrompt context="holding" />}


      {/* Performance chart + Allocation side-by-side */}
      {(statsLoading || throttledHoldings.length > 0) && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-stretch">
          <div className="xl:col-span-2 flex flex-col">
            <PortfolioPerformanceChart holdings={throttledHoldings} currency={userCurrency} fxRate={currentFxRate} rates={exchangeRates.data} isLoading={statsLoading} liveTotal={total} />
          </div>
          <div className="flex flex-col">
            <HoldingsPieChart holdings={throttledHoldings} currency={userCurrency} onSectorHover={setHoveredSector} isLoading={statsLoading} cashValue={cashValue} />
          </div>
        </div>
      )}

      {/* Portfolio-level Financial Health bloom */}
      {(statsLoading || throttledHoldings.length > 0) && (
        <PortfolioHealthCard holdings={throttledHoldings} isLoading={statsLoading} />
      )}

      {/* Day-by-day performance calendar */}
      {throttledHoldings.length > 0 && (
        <PerformanceCalendarCard currency={userCurrency} fxRate={currentFxRate} liveToday={liveToday} />
      )}

      {/* Dividend hub: next payment per holding; Pro adds the 12-month income calendar */}
      {holdings.length > 0 && <DividendIncomeCard symbols={holdingSymbols} />}

      {/* AI risk analysis */}
      {throttledHoldings.length > 0 && (
        <Suspense fallback={null}>
          <PortfolioRiskAnalysis holdings={labelSafe(throttledHoldings)} />
        </Suspense>
      )}

      {/* Add Modal */}
      <AddHoldingModal open={isAddModalOpen} onOpenChange={setIsAddModalOpen} />
      <CashBalanceDialog open={isCashDialogOpen} onOpenChange={setIsCashDialogOpen} displayCurrency={homeCurrency} />
      {/* Import Modal */}
      <CSVImportModal open={isImportModalOpen} onOpenChange={setIsImportModalOpen} />
    </div>
  );
}
