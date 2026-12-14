'use client';

// Review copy of My Holdings (direction 2a from the Claude Design round, 2026-12-09).
// Not linked from the nav; /holdings is unchanged. ponytail: the pricing memo below
// is copied from app/holdings/page.tsx. When this replaces /holdings, it becomes that page.

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { HoldingsIcon } from '@/components/icons/holdings';
import { PlusIcon } from '@/components/icons/plus';
import { RefreshIcon } from '@/components/icons/refresh';
import { ConnectIcon } from '@/components/icons/connect';
import { AuthGate } from '@/components/ui/AuthGate';
import { Button } from '@/components/ui/button';
import { HoldingsPreview } from '@/components/billing/HoldingsPreview';
import { ProBadge } from '@/components/billing/ProBadge';
import { AddHoldingModal } from '@/components/holdings/AddHoldingModal';
import { CSVImportModal } from '@/components/holdings/CSVImportModal';
import { CashBalanceDialog } from '@/components/holdings/CashBalanceDialog';
import { ImportUndoBanner } from '@/components/holdings/ImportUndoBanner';
import { BrokerageConnect } from '@/components/brokerage/BrokerageConnect';
import { BullNote, LockedFact } from '@/components/holdings-next/BullNote';
import { CurrencySwitch, ThemeButton } from '@/components/holdings-next/HeaderControls';
import { Headline, SessionPill } from '@/components/holdings-next/Headline';
import { Ledger } from '@/components/holdings-next/Ledger';
import { Stage } from '@/components/holdings-next/Stage';
import { money } from '@/components/holdings-next/format';
import { textLink } from '@/components/holdings-next/UpCard';
import { PositionsTable } from '@/components/holdings-next/PositionsTable';
import { UpClose } from '@/components/holdings-next/UpClose';
import { EmptyHoldings } from '@/components/holdings-next/EmptyHoldings';
import { useCalm } from '@/components/holdings-next/first-visit';
import { liveDay } from '@/lib/holdings/daily-performance';
import { todayET } from '@/lib/dates/calendar-format';
import { useHoldings, useHoldingSales } from '@/hooks/use-holdings';
import { dayMove } from '@/lib/holdings/day-move';
import { isOpenPosition } from '@/lib/holdings/open-position';
import { totalReturn } from '@/lib/holdings/total-return';
import { useIsOvernight, useTradingSession } from '@/hooks/use-trading-session';
import { fetchHoldingQuotes, type BatchQuote } from '@/lib/holdings/holding-quotes';
import { keepLastGood, oldestPrice, streamQuiet } from '@/lib/holdings/quote-age';
import { useCashValue } from '@/hooks/use-cash-value';
import { useAuth } from '@/hooks/use-auth';
import { useLivePrices } from '@/hooks/use-live-prices';
import { useMinute } from '@/hooks/use-minute';
import { useThrottle } from '@/hooks/use-throttle';
import { createBrowserClient } from '@/lib/supabase/client';
import { useBrokerageAccounts, useBrokerageConnect } from '@/hooks/use-brokerage';
import { useEntitlements } from '@/hooks/use-entitlements';
import { convertCurrency, listingToUsd, type CurrencyCode } from '@/lib/currency/currency-conversion';
import { useExchangeRates } from '@/hooks/use-exchange-rates';
import { useUserSettings } from '@/hooks/use-user-settings';
import { listingMic } from '@/lib/assets/asset-type';
import type { HoldingWithPrice } from '@/components/holdings/types';
import { cn } from '@/lib/utils';

const connectButton =
  'hn-hit inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-border px-3.5 text-[13px] font-medium text-foreground transition-colors hover:border-muted-foreground disabled:opacity-50 max-sm:hidden';

interface QuotesData {
  quotes: Record<string, BatchQuote>;
  sectors: Record<string, string | null>;
}

export default function HoldingsNextPage() {
  const { t } = useTranslation('holdings');
  const router = useRouter();
  const { user, isAuthenticated } = useAuth();
  const { data: allHoldings, isError: holdingsError, refetch: refetchHoldings } = useHoldings({ includeClosed: true });
  const holdingsFailed = holdingsError && !allHoldings;
  const holdingsLoading = !allHoldings && !holdingsError;
  const holdings = useMemo(() => (allHoldings ?? []).filter(isOpenPosition), [allHoldings]);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isCashDialogOpen, setIsCashDialogOpen] = useState(false);
  const session = useTradingSession();
  const overnight = useIsOvernight();
  const isPreMarket = session === 'pre-market';
  const wantsExtendedPricing = session !== 'regular';
  const lastSession = session === 'closed' || overnight;
  const { roundNumbers, cashBalance } = useUserSettings();

  const { data: brokerageData } = useBrokerageAccounts();
  const connectMutation = useBrokerageConnect();
  const isBrokerageConnected = (brokerageData?.accounts ?? []).some((a) => a.is_active);
  const brokerageConfigured = brokerageData?.configured !== false;
  const canConnectBrokerage = useEntitlements().can('brokerage');
  const canAddBrokerage = brokerageConfigured && !isBrokerageConnected;

  const homeCurrency = useMemo((): CurrencyCode => {
    const settings = (user?.settings as Record<string, unknown>) ?? {};
    const c = settings.default_currency as string | undefined;
    if (!c || c === 'exchange') return 'USD';
    return c as CurrencyCode;
  }, [user]);
  const [inUsd, setInUsd] = useState(false);
  // Rates that didn't load come back as null, not as an error. Then the page shows dollars and says so.
  const homeRates = useExchangeRates(homeCurrency);
  const homeFailed = homeCurrency !== 'USD' && homeRates.isFetched && !homeRates.data;
  const userCurrency: CurrencyCode = inUsd || homeFailed ? 'USD' : homeCurrency;

  const { data: sales } = useHoldingSales();
  const hasForeignListings = [...holdings, ...(sales ?? [])].some((h) => (h.trading_currency ?? 'USD') !== 'USD');
  const exchangeRates = useExchangeRates(userCurrency, hasForeignListings);
  const currentFxRate = useMemo(
    () => (userCurrency === 'USD' || !exchangeRates.data ? 1 : convertCurrency(1, 'USD', userCurrency, exchangeRates.data)),
    [userCurrency, exchangeRates.data],
  );
  // Until the rates arrive the math runs at 1 to 1, which would show dollars under another currency's name.
  const ratesPending = (userCurrency !== 'USD' || hasForeignListings) && !exchangeRates.data;
  const ratesMissing = ratesPending && exchangeRates.isFetched;
  const cashAmount = useCashValue(userCurrency, currentFxRate, !!exchangeRates.data);
  // Null when cash isn't tracked, or is in a currency we can't convert right now: better left out than shown as 0.
  const cashValue = cashBalance && (cashAmount !== 0 || cashBalance.amount === 0) ? cashAmount : null;

  const holdingSymbols = useMemo(() => holdings.filter((h) => !listingMic(h.mic_code)).map((h) => h.symbol), [holdings]);
  const livePrices = useLivePrices(holdingSymbols);
  const throttledLivePrices = useThrottle(livePrices, 3000);

  // The stream can stop without a word. Off-hours a silence only means nobody traded.
  const minute = useMinute();
  const quiet = (session === 'regular' || isPreMarket) && streamQuiet(livePrices.values(), minute);

  // Same query key as /holdings, so the two pages share the cached quotes.
  const queryClient = useQueryClient();
  const quotesData = useQuery({
    queryKey: ['holdings-quotes', holdings?.map((h) => h.symbol), wantsExtendedPricing],
    queryFn: async (): Promise<QuotesData> => {
      if (!holdings || holdings.length === 0) return { quotes: {}, sectors: {} };
      const supabase = createBrowserClient();
      const sectorMap: Record<string, string | null> = {};
      const tickers = holdings.map((h) => h.symbol);
      const [{ data: companiesData }, { data: cachedSectors }] = await Promise.all([
        supabase.from('companies').select('ticker, sector').in('ticker', tickers),
        supabase.from('ticker_sectors').select('ticker, sector').in('ticker', tickers),
      ]);
      type SectorRow = { ticker: string; sector: string | null };
      const dbCompanyMap = new Map(((companiesData ?? []) as SectorRow[]).map((c) => [c.ticker, c]));
      for (const row of (cachedSectors ?? []) as SectorRow[]) sectorMap[row.ticker] = row.sector;
      const nullSectorTickers = tickers.filter((tk) => !dbCompanyMap.get(tk)?.sector && !(tk in sectorMap));
      if (nullSectorTickers.length > 0) {
        try {
          const enrichRes = await fetch('/api/companies/enrich-sectors', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tickers: nullSectorTickers }),
          });
          if (enrichRes.ok) Object.assign(sectorMap, (await enrichRes.json()).sectors ?? {});
        } catch {
          // Non-critical: sectors show as 'Other' this load and retry next time.
        }
      }
      for (const ticker of tickers) {
        if (!(ticker in sectorMap)) sectorMap[ticker] = dbCompanyMap.get(ticker)?.sector ?? null;
      }
      // A failed refresh freezes the last good prices, also when the session just changed and the key with it.
      const last = queryClient.getQueryCache().findAll({ queryKey: ['holdings-quotes'] })
        .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)[0]?.state.data as QuotesData | undefined;
      const fetched = await fetchHoldingQuotes(tickers, holdings, wantsExtendedPricing).catch(() => ({}));
      return { quotes: keepLastGood(fetched, last?.quotes, Date.now()), sectors: sectorMap };
    },
    enabled: !!holdings && holdings.length > 0,
    staleTime: isPreMarket ? 90 * 1000 : session === 'regular' ? 3 * 60 * 1000 : 10 * 60 * 1000,
    refetchInterval: (query) => {
      const quotes = Object.values(query.state.data?.quotes ?? {});
      if (quotes.length > 0 && quotes.every((q) => q.stale)) return 60 * 1000;
      return isPreMarket || quiet ? 90 * 1000 : false;
    },
    placeholderData: keepPreviousData,
    gcTime: 5 * 60 * 1000,
  });

  // Copied from app/holdings/page.tsx: see the comments there for the FX and day-change rules.
  const holdingsWithPrices = useMemo((): (HoldingWithPrice & { pricedAt?: number })[] => {
    const quotesMap = quotesData.data?.quotes || {};
    const sectorsMap = quotesData.data?.sectors || {};
    const conv = (usd: number) => usd * currentFxRate;
    const toUsd = (h: { trading_currency: string | null }) => listingToUsd(h.trading_currency, exchangeRates.data);
    // A live price wins, until the stream has gone quiet and the last refresh is newer.
    const tickFor = (symbol: string) => {
      const tick = throttledLivePrices.get(symbol);
      return tick && quiet && (quotesMap[symbol]?.asOf ?? 0) > (tick.at ?? 0) ? undefined : tick;
    };
    const totalMarketValueUSD = holdings.reduce((sum, holding) => {
      const price = tickFor(holding.symbol)?.price ?? quotesMap[holding.symbol]?.price;
      return price && holding.quantity ? sum + price * holding.quantity * toUsd(holding) : sum;
    }, cashAmount / currentFxRate);

    return holdings.map((holding) => {
      const liveQuote = tickFor(holding.symbol);
      const batchQuote = quotesMap[holding.symbol];
      const fx = toUsd(holding);
      const currentPriceNative = liveQuote?.price ?? batchQuote?.price;
      const currentPriceUSD = currentPriceNative !== undefined ? currentPriceNative * fx : undefined;
      const isPriceStale = !!batchQuote?.stale && (!liveQuote || quiet);
      const previousCloseNative =
        batchQuote && batchQuote.price > 0 && batchQuote.change !== undefined
          ? batchQuote.price - batchQuote.change
          : liveQuote && liveQuote.previousClose > 0
            ? liveQuote.previousClose
            : undefined;
      const dayChangeNative =
        currentPriceNative !== undefined && previousCloseNative !== undefined
          ? currentPriceNative - previousCloseNative
          : batchQuote?.change ?? liveQuote?.change;
      const dayChangeUSD = dayChangeNative !== undefined ? dayChangeNative * fx : undefined;
      const dayChangePercent =
        currentPriceNative !== undefined && previousCloseNative && previousCloseNative > 0
          ? ((currentPriceNative - previousCloseNative) / previousCloseNative) * 100
          : batchQuote?.changePercent ?? liveQuote?.changePercent;
      const marketValueUSD = currentPriceUSD && holding.quantity ? currentPriceUSD * holding.quantity : undefined;
      const purchaseFxRate =
        (holding.trading_currency ?? 'USD') === 'USD' && holding.purchase_currency === userCurrency && holding.purchase_fx_rate != null
          ? holding.purchase_fx_rate
          : currentFxRate;
      const costBasisHome =
        holding.avg_price != null && holding.quantity != null ? holding.avg_price * fx * holding.quantity * purchaseFxRate : undefined;
      const currentValueHome =
        currentPriceUSD !== undefined && holding.quantity != null ? currentPriceUSD * holding.quantity * currentFxRate : undefined;
      const unrealizedPL = currentValueHome !== undefined && costBasisHome !== undefined ? currentValueHome - costBasisHome : undefined;
      const unrealizedPLPercent = unrealizedPL !== undefined && costBasisHome && costBasisHome > 0 ? (unrealizedPL / costBasisHome) * 100 : undefined;
      const allocation = marketValueUSD && totalMarketValueUSD > 0 ? (marketValueUSD / totalMarketValueUSD) * 100 : undefined;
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
        logoUrl: holding.logo_url ?? null,
        sector: sectorsMap[holding.symbol] ?? null,
        isPriceStale,
        pricedAt: liveQuote ? liveQuote.at : batchQuote?.asOf,
      };
    });
  }, [holdings, quotesData.data, currentFxRate, exchangeRates.data, userCurrency, throttledLivePrices, cashAmount, quiet]);

  const fresh = useMemo(
    () => ({ rows: holdingsWithPrices, currency: userCurrency, rates: exchangeRates.data }),
    [holdingsWithPrices, userCurrency, exchangeRates.data],
  );
  const paced = useThrottle(fresh, 3000);
  // The paced copy trails by up to 3 seconds. After a currency switch it would show kroner with a dollar sign, so it waits.
  const throttledHoldings = paced.currency === userCurrency && paced.rates === exchangeRates.data ? paced.rows : holdingsWithPrices;
  const hasPricedHoldings = throttledHoldings.some((h) => h.currentPrice !== undefined);
  // Settled without a single price. Reads the unthrottled rows: the throttled copy trails by up to 3 seconds.
  const pricesFailed =
    !holdingsLoading && holdings.length > 0 && quotesData.isFetched && !quotesData.isFetching &&
    !hasPricedHoldings && !holdingsWithPrices.some((h) => h.currentPrice !== undefined);
  const statsLoading = !pricesFailed && !holdingsFailed && (holdingsLoading || ratesPending || quotesData.isLoading || (!!holdings.length && !hasPricedHoldings));
  const move = useMemo(() => dayMove(throttledHoldings), [throttledHoldings]);
  // A market is open but every price on the page is an old one.
  const priced = throttledHoldings.filter((h) => h.currentPrice !== undefined);
  const delayed = !lastSession && priced.length > 0 && priced.every((h) => h.isPriceStale);
  const pricedAt = delayed ? oldestPrice(priced.map((h) => h.pricedAt)) : null;
  const live = livePrices.size > 0 && !quiet;
  const calm = useCalm(!statsLoading && hasPricedHoldings);
  const insightEnabled = quotesData.isFetched && (userCurrency === 'USD' || !!exchangeRates.data);
  const total = useMemo(
    () => totalReturn(throttledHoldings, sales, currentFxRate, exchangeRates.data),
    [throttledHoldings, sales, currentFxRate, exchangeRates.data],
  );
  const liveToday = useMemo(
    () => (session === 'pre-market' || session === 'regular' ? liveDay(todayET(), throttledHoldings) : null),
    [session, throttledHoldings],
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

  const empty = !!allHoldings && holdings.length === 0;
  const noNumbers = empty || holdingsFailed;

  return (
    <div className="container isolate mx-auto max-w-7xl space-y-9 px-4 pb-8 pt-5 sm:space-y-12 sm:px-6 sm:pb-24 sm:pt-8 lg:px-8">
      <div className="space-y-6">
        <p className="rounded-lg border border-border bg-muted/40 px-4 py-2.5 text-sm text-muted-foreground">
          You&apos;re looking at a preview of the new My Holdings. Same data, new layout.{' '}
          <Link href="/holdings" className="font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground">
            Back to the current page
          </Link>
        </p>

        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-3 sm:gap-x-3">
          <div className="flex items-center gap-2 sm:gap-3">
            <h1 className="whitespace-nowrap text-[15px] font-semibold">{t('nextTitle')}</h1>
            {!noNumbers && <SessionPill session={session} overnight={overnight} live={live} delayed={delayed} />}
          </div>
          {!noNumbers && (
            <div className="flex items-center gap-1.5 sm:gap-2">
              {homeCurrency !== 'USD' && (
                <CurrencySwitch home={homeCurrency} value={userCurrency} onChange={(c) => { setInUsd(c === 'USD'); if (c !== 'USD' && homeFailed) void homeRates.refetch(); }} />
              )}
              <ThemeButton />
              {/* Phones have it in the More menu under "What you own": the header there is one row. */}
              {canAddBrokerage && (canConnectBrokerage ? (
                <button
                  type="button"
                  onClick={() => connectMutation.mutate()}
                  disabled={connectMutation.isPending}
                  className={connectButton}
                >
                  {connectMutation.isPending ? <RefreshIcon className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <ConnectIcon className="h-3.5 w-3.5" aria-hidden />}
                  {t('nextConnect')}
                </button>
              ) : (
                <Link href="/upgrade" className={connectButton}>
                  {t('nextConnect')} <ProBadge />
                </Link>
              ))}
              <button
                type="button"
                onClick={() => setIsAddModalOpen(true)}
                className="hn-hit inline-flex h-9 items-center justify-center rounded-lg bg-primary px-3.5 text-[13px] font-medium text-primary-foreground transition-[background-color,transform] duration-150 hover:bg-primary/90 active:scale-[0.97] max-sm:w-9 max-sm:px-0"
              >
                <PlusIcon className="h-4 w-4 sm:hidden" aria-hidden />
                <span className="max-sm:sr-only">{t('nextAddHolding')}</span>
              </button>
            </div>
          )}
        </div>
        {connectMutation.isError && <p role="alert" className={cn('text-sm text-destructive', !noNumbers && 'max-sm:hidden')}>{t('nextConnectFailed')}</p>}

        {!noNumbers && (ratesMissing || (homeFailed && !inUsd)) && (
          <p role="alert" className="text-sm text-(--body)">
            {t(ratesMissing ? 'nextRatesMissing' : 'nextRatesFailed')}{' '}
            <button type="button" onClick={() => void (ratesMissing ? exchangeRates : homeRates).refetch()} disabled={homeRates.isFetching || exchangeRates.isFetching} className={textLink}>{t('insightRetry')}</button>
          </p>
        )}

        <ImportUndoBanner />
        {brokerageConfigured && isBrokerageConnected && <BrokerageConnect />}

        {holdingsFailed ? (
          <div role="alert" className="pt-1 sm:pt-5">
            <p className="hn-headline">{t('nextHoldingsFailed')}</p>
            <p className="mt-4 max-w-[60ch] text-sm leading-[1.55] text-(--body)">{t('nextHoldingsFailedBody')}</p>
            <Button variant="outline" onClick={() => refetchHoldings()} className="mt-4 max-sm:min-h-11">{t('insightRetry')}</Button>
          </div>
        ) : empty ? (
          <EmptyHoldings
            onAddClick={() => setIsAddModalOpen(true)}
            onImportClick={() => setIsImportModalOpen(true)}
            onConnect={() => connectMutation.mutate()}
            canConnect={canConnectBrokerage}
            brokerageConfigured={brokerageConfigured}
            cash={cashValue === null ? null : money(cashValue, userCurrency, roundNumbers)}
            onCashClick={() => setIsCashDialogOpen(true)}
          />
        ) : (
          <div className={cn('pt-1 sm:pt-5', delayed && 'hn-delayed')}>
            <Headline
              move={move}
              session={session}
              lastSession={lastSession}
              overnight={overnight}
              live={live}
              delayed={delayed}
              pricedAt={pricedAt}
              calm={calm}
              isLoading={statsLoading}
              failed={pricesFailed}
              onRetry={() => quotesData.refetch()}
              roundNumbers={roundNumbers}
            />
            {!pricesFailed && (
              <>
                <BullNote
                  holdings={throttledHoldings}
                  lastSession={lastSession}
                  enabled={insightEnabled}
                  isLoading={statsLoading}
                  currency={userCurrency}
                  fxRate={currentFxRate}
                  calm={calm}
                />
                <Ledger
                  move={move}
                  total={total}
                  cashValue={cashValue}
                  currency={userCurrency}
                  roundNumbers={roundNumbers}
                  lastSession={lastSession}
                  isLoading={statsLoading}
                />
                <LockedFact enabled={insightEnabled} />
              </>
            )}
          </div>
        )}
      </div>

      {!noNumbers && (
        <>
          <Stage
            calm={calm}
            holdings={throttledHoldings}
            cashValue={cashValue ?? 0}
            currency={userCurrency}
            fxRate={currentFxRate}
            rates={exchangeRates.data ?? null}
            isLoading={statsLoading}
            liveTotal={total}
            live={live && !delayed && !lastSession}
            roundNumbers={roundNumbers}
            lastSession={lastSession}
          />
          <PositionsTable
            holdings={holdingsWithPrices}
            currency={userCurrency}
            roundNumbers={roundNumbers}
            isLoading={holdingsLoading}
            isPricesLoading={quotesData.isLoading || quotesData.isPlaceholderData}
            ratesPending={ratesPending}
            lastSession={lastSession}
            cashValue={cashValue}
            onAddClick={() => setIsAddModalOpen(true)}
            onImportClick={() => setIsImportModalOpen(true)}
            onCashClick={() => setIsCashDialogOpen(true)}
            onConnect={canAddBrokerage && !connectMutation.isPending ? () => (canConnectBrokerage ? connectMutation.mutate() : router.push('/upgrade')) : undefined}
            connectIsPro={!canConnectBrokerage}
            connectFailed={connectMutation.isError}
          />
          <UpClose
            holdings={throttledHoldings}
            currency={userCurrency}
            fxRate={currentFxRate}
            cashValue={cashValue ?? 0}
            roundNumbers={roundNumbers}
            isLoading={statsLoading}
            liveToday={liveToday}
          />
        </>
      )}

      <AddHoldingModal open={isAddModalOpen} onOpenChange={setIsAddModalOpen} />
      <CashBalanceDialog open={isCashDialogOpen} onOpenChange={setIsCashDialogOpen} displayCurrency={userCurrency} />
      <CSVImportModal open={isImportModalOpen} onOpenChange={setIsImportModalOpen} />
    </div>
  );
}
