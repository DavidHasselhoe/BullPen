'use client';

// The stock page in Paper and Night (direction A from the stock board,
// https://claude.ai/artifact/4TLBYpq9nj7xpj4fDRmSe4). Lives beside
// StockPageClient until the switch, when it becomes that page.
// ponytail: the identity logic (redirects, recently viewed, visits, not found)
// is copied from StockPageClient, which is deleted at the switch.

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useParams, useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { AlertDialog } from '@/components/alerts/AlertDialog';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { useCalm } from '@/components/holdings-next/first-visit';
import { DeepDiveIcon } from '@/components/icons/deep-dive';
import { IfYouBoughtHereIcon } from '@/components/icons/if-you-bought-here';
import { MoreIcon } from '@/components/icons/more';
import { PinToggleButton } from '@/components/navigation/PinToggleButton';
import { ThesisSection, fetchTheses } from '@/components/social/ThesisSection';
import { EarningsCalendar } from '@/components/stock/EarningsCalendar';
import { EarningsEmailLanding } from '@/components/stock/EarningsEmailSignup';
import { EarningsStory } from '@/components/stock/EarningsStory';
import { ExperienceOnboardingBanner } from '@/components/stock/ExperienceOnboardingBanner';
import { IndexBadges } from '@/components/stock/IndexBadges';
import { LazySection } from '@/components/stock/LazySection';
import { StockSectionBoundary } from '@/components/stock/StockSectionBoundary';
import { YourPositionCard } from '@/components/stock/YourPositionCard';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ExperienceLevelToggle } from '@/components/ui/ExperienceLevelToggle';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { AddToListPicker } from '@/components/watchlist/AddToListPicker';
import { useAuth } from '@/hooks/use-auth';
import { useBackground } from '@/hooks/use-background';
import { useCurrentPrice } from '@/hooks/use-current-price';
import { useHoldings } from '@/hooks/use-holdings';
import { useRecentlyViewed } from '@/hooks/use-recently-viewed';
import { useStockSnapshot } from '@/hooks/use-stock-snapshot';
import { hasFinancials, inferAssetType, slugToSymbol } from '@/lib/assets/asset-type';
import { postStockVisit } from '@/lib/discover/post-stock-visit';
import type { SignalValue } from '@/lib/finance/health-score';
import { isOpenPosition } from '@/lib/holdings/open-position';
import { displayCompanyName } from '@/lib/market-data/company-name';
import type { IndexBadgeFact } from '@/lib/market-data/index-events';
import { heldIndexFunds, type IndexId } from '@/lib/market-data/index-membership';
import type { Company } from '@/lib/types/database';
import { cn } from '@/lib/utils';
import { StockBullNote, StockHeadline, StockLedger, useStockMove } from './StockOpening';

const StockPricePanel = dynamic(
  () => import('@/components/stock/StockPricePanel').then((m) => ({ default: m.StockPricePanel })),
  { ssr: false, loading: () => <div className="mb-8 h-[340px] animate-shimmer rounded-2xl" /> }
);
const sectionPlaceholder = (height: number) => {
  const SectionPlaceholder = () => <div className="mb-8 animate-shimmer rounded-2xl" style={{ height }} aria-hidden="true" />;
  return SectionPlaceholder;
};
const StatisticsGrid = dynamic(() => import('@/components/stock/StatisticsGrid').then((m) => ({ default: m.StatisticsGrid })), { ssr: false, loading: sectionPlaceholder(600) });
const FinancialsSection = dynamic(() => import('@/components/stock/FinancialsSection').then((m) => ({ default: m.FinancialsSection })), { ssr: false, loading: sectionPlaceholder(400) });
const CompanyProfileCard = dynamic(() => import('@/components/stock/CompanyProfileCard').then((m) => ({ default: m.CompanyProfileCard })), { ssr: false, loading: sectionPlaceholder(300) });
const InsiderTransactionsCard = dynamic(() => import('@/components/stock/InsiderTransactionsCard').then((m) => ({ default: m.InsiderTransactionsCard })), { ssr: false, loading: sectionPlaceholder(300) });
const HealthScoreCard = dynamic(() => import('@/components/stock/HealthScoreCard').then((m) => ({ default: m.HealthScoreCard })), { ssr: false, loading: sectionPlaceholder(220) });
const WashingtonActivityCard = dynamic(() => import('@/components/stock/WashingtonActivityCard').then((m) => ({ default: m.WashingtonActivityCard })), { ssr: false });
const SankeyCard = dynamic(() => import('@/components/stock/SankeyCard').then((m) => ({ default: m.SankeyCard })), { ssr: false, loading: sectionPlaceholder(300) });
const CompetitorPills = dynamic(() => import('@/components/stock/CompetitorsCard').then((m) => ({ default: m.CompetitorPills })), { ssr: false });

interface CompanyResponse { success: boolean; company?: Company; error?: string }

export default function StockPageNext({ initialName, delisted = false, indices = [], indexFacts }: {
  initialName?: string;
  delisted?: boolean;
  indices?: IndexId[];
  indexFacts?: Partial<Record<IndexId, IndexBadgeFact>>;
  /** Used by the old page's side nav; the new page links them under "Go deeper" (a later phase). */
  subpages?: { dividends: boolean; congress: boolean; funds: boolean };
} = {}) {
  const params = useParams();
  const router = useRouter();
  const { t, i18n } = useTranslation('stock');
  const rawTicker = (params.ticker as string) ?? '';
  const ticker = rawTicker.toUpperCase();

  // Crypto and commodity slugs go to the asset page, ETFs to /etf/.
  useEffect(() => {
    if (!rawTicker) return;
    const type = inferAssetType(slugToSymbol(ticker));
    if (type !== 'stock' && type !== 'etf' && type !== 'unknown') router.replace(`/asset/${ticker}`);
  }, [rawTicker, ticker, router]);

  const { hasAnimatedBackground } = useBackground();
  const { add: addRecentlyViewed } = useRecentlyViewed();
  const { setAIContext } = useAIPanel();
  const { data: holdings } = useHoldings();
  const isHeld = !!holdings?.some((h) => h.symbol.toUpperCase() === ticker && (h.quantity ?? 0) > 1e-9);
  const heldFunds = heldIndexFunds(indices, (holdings ?? []).filter(isOpenPosition).map((h) => h.symbol));
  const [metricSignals, setMetricSignals] = useState<Record<string, SignalValue> | undefined>(undefined);

  const snapshot = useStockSnapshot(ticker);
  const currentPrice = useCurrentPrice(ticker);
  const snapshotAssetType = snapshot.data?.instrumentType
    ? inferAssetType(ticker, snapshot.data.instrumentType)
    : snapshot.isLoading ? 'unknown' : 'stock';
  const isEtf = snapshotAssetType === 'etf';
  const showFundamentals = !snapshot.isLoading && !isEtf && hasFinancials(snapshotAssetType);
  useEffect(() => {
    if (isEtf) router.replace(`/etf/${ticker}`);
  }, [isEtf, ticker, router]);

  // Expire cached fundamentals that TwelveData has updated (1 credit, throttled server-side).
  useEffect(() => {
    if (!ticker) return;
    fetch(`/api/stock/${ticker}/freshness`).catch(() => {});
  }, [ticker]);

  const { data: company, isLoading: companyLoading } = useQuery({
    queryKey: ['company-info', ticker],
    queryFn: async (): Promise<Company | null> => {
      const data: CompanyResponse = await (await fetch(`/api/stock/${ticker}`)).json();
      return data.success && data.company ? data.company : null;
    },
    enabled: !!ticker,
    staleTime: 60 * 1000,
  });
  const { data: profileData, isLoading: profileLoading } = useQuery<{
    success: boolean;
    profile?: { name: string; sector: string | null; industry: string | null };
    invalidSymbol?: boolean;
  }>({
    queryKey: ['company-profile', ticker, i18n.language],
    queryFn: async () => (await fetch(`/api/stock/${ticker}/company-profile?lang=${i18n.language}`)).json(),
    enabled: !!ticker,
    staleTime: 24 * 60 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
  });

  const legalName = profileData?.profile?.name ?? company?.name ?? initialName ?? ticker;
  const displayName = displayCompanyName(legalName, ticker);
  const resolvedSector = profileData?.profile?.sector ?? company?.sector ?? null;
  const resolvedIndustry = profileData?.profile?.industry ?? company?.industry ?? null;

  // #earnings, #news and the other anchors Bull links to.
  useEffect(() => {
    const hash = typeof window !== 'undefined' ? window.location.hash.slice(1) : '';
    if (!hash) return;
    const id = setTimeout(() => document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
    return () => clearTimeout(id);
  }, [ticker]);

  useEffect(() => {
    if (!ticker) return;
    setAIContext({ tickers: [ticker], label: displayName });
    return () => setAIContext(null);
  }, [ticker, displayName, setAIContext]);

  const hasRealQuote = (snapshot.data?.quote?.price ?? 0) > 0;
  const confirmedReal = company != null || !!profileData?.profile || hasRealQuote;
  useEffect(() => {
    if (confirmedReal && displayName) {
      addRecentlyViewed(ticker, displayName, company?.logo_url, snapshotAssetType !== 'unknown' ? snapshotAssetType : undefined);
    }
  }, [confirmedReal, ticker, displayName, company?.logo_url, snapshotAssetType, addRecentlyViewed]);

  // Only a symbol TwelveData positively says doesn't exist is "not found": a failed fetch is not.
  const isNotFound =
    !companyLoading && !profileLoading && !snapshot.isLoading &&
    company === null && profileData !== undefined && !profileData?.profile &&
    profileData?.invalidSymbol === true && snapshot.data?.success === true &&
    !hasRealQuote && snapshot.data?.quoteConfirmedInvalid === true;

  const recordedVisitTicker = useRef<string | null>(null);
  useEffect(() => {
    if (!ticker || recordedVisitTicker.current === ticker || !confirmedReal) return;
    recordedVisitTicker.current = ticker;
    void postStockVisit(ticker).catch(() => { /* a missed visit only skews Trending slightly */ });
  }, [ticker, confirmedReal]);

  const { isAuthenticated } = useAuth();
  const move = useStockMove(ticker);
  const calm = useCalm(move.hasPrice, 'stock');
  const stats = snapshot.data?.statistics as Record<string, unknown> | null | undefined;

  if (isNotFound) {
    return (
      <div className="mx-auto max-w-[1104px] px-5 py-20 sm:px-8">
        <EmptyState pose="error" title={t('stockNotFoundTitle', { ticker })} description={t('stockNotFoundBody')}>
          <Button onClick={() => router.push('/dashboard')}>{t('stockNotFoundCta')}</Button>
        </EmptyState>
      </div>
    );
  }

  return (
    <div className={cn('min-h-screen', !hasAnimatedBackground && 'bg-background')}>
      <main className="mx-auto max-w-[1104px] px-5 pb-10 pt-4 sm:px-8 sm:pt-5">
        <ExperienceOnboardingBanner />

        {/* Who this is, and what you can do about it. */}
        <header id="nav-overview" className="scroll-mt-20">
          <div className="flex items-center gap-3">
            <CompanyLogo name={displayName} ticker={ticker} logoUrl={company?.logo_url} size={44} loading="eager" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[17px] font-semibold leading-tight text-foreground" title={legalName !== displayName ? legalName : undefined}>{/* clamp-ok: a company name in the header row */}{displayName}</p>
              <p className="truncate text-[13px] text-muted-foreground">{/* clamp-ok: ticker and sector label */}
                <span className="font-mono">{ticker}</span>
                {resolvedSector && <> <span aria-hidden>·</span> {resolvedIndustry ?? resolvedSector}</>}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 [&_a]:max-sm:h-11 [&_button]:max-sm:h-11">
              {/* Icons only on a phone, as on the board: font-size 0 hides the words but keeps them as the buttons' names. */}
              <span className="contents max-sm:[&_button]:w-11 max-sm:[&_button]:gap-0 max-sm:[&_button]:px-0 max-sm:[&_button]:text-[0px]">
                <AddToListPicker symbol={ticker} companyName={displayName} />
                <AlertDialog symbol={ticker} companyName={displayName} />
              </span>
              {/* The confirm and unsubscribe links from earnings emails land here: a toast, nothing on screen otherwise. */}
              <EarningsEmailLanding symbol={ticker} name={displayName} />
              <div className="hidden items-center gap-1.5 md:flex">
                {showFundamentals && (
                  <Button asChild variant="outline" size="sm" className="gap-2">
                    <Link href={`/tools/deep-dive/${ticker}?new=1`}>
                      <DeepDiveIcon className="h-4 w-4" />
                      {t('stockDeepDive')}
                    </Link>
                  </Button>
                )}
              </div>
              {/* Outside the menu: ?story=earnings opens it on arrival. */}
              {showFundamentals && <EarningsStory ticker={ticker} name={displayName} />}
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm" className="w-9 px-0 max-sm:w-11" aria-label={t('stockMoreActions')}>
                    <MoreIcon className="h-4 w-4" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-max min-w-60 max-w-[min(20rem,calc(100vw-2rem))] p-1">
                  <div className="flex items-center justify-between gap-4 py-1 pl-2 pr-1">
                    <span className="text-sm text-muted-foreground">{t('stockViewMode')}</span>
                    <ExperienceLevelToggle />
                  </div>
                  <div className="-mx-1 my-1 h-px bg-border" />
                  <PinToggleButton symbol={ticker} />
                  {showFundamentals && (
                    <Link href={`/tools/deep-dive/${ticker}?new=1`} className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none md:hidden">
                      <DeepDiveIcon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                      {t('stockDeepDive')}
                    </Link>
                  )}
                  <Link
                    href={`/tools/buy-here?ticker=${encodeURIComponent(ticker)}&name=${encodeURIComponent(displayName)}`}
                    className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                  >
                    <IfYouBoughtHereIcon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                    {t('stockBuyHereLink', { ticker })}
                  </Link>
                </PopoverContent>
              </Popover>
            </div>
          </div>
          {(indices.length > 0 || heldFunds.length > 0) && (
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <IndexBadges indices={indices} facts={indexFacts} />
              {heldFunds.length > 0 && <span>{t('indexFundOverlap', { funds: new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(heldFunds) })}</span>}
            </div>
          )}
        </header>

        <StockHeadline name={displayName} ticker={ticker} move={move} delisted={delisted} calm={calm} />
        <StockBullNote ticker={ticker} name={displayName} stats={stats} move={move} calm={calm} />
        <StockLedger ticker={ticker} stats={stats} price={move.whyMove.price || move.price} isLoading={snapshot.isLoading && !stats} />
        <div className="mt-4"><CompetitorPills ticker={ticker} /></div>

        {/* The old page's sections, in its order, until their phases. */}
        <div className="mt-10">
          {!(delisted && !hasRealQuote) && <StockPricePanel ticker={ticker} />}
          {isHeld && <YourPositionCard ticker={ticker} />}

          {showFundamentals && (
            <div id="nav-health" className="scroll-mt-20">
              <LazySection key={`health-${ticker}`} minHeight={220}>
                <StockSectionBoundary><HealthScoreCard ticker={ticker} onSignalsReady={setMetricSignals} /></StockSectionBoundary>
              </LazySection>
            </div>
          )}
          <div id="nav-statistics" className="scroll-mt-20">
            <StockSectionBoundary>
              <StatisticsGrid ticker={ticker} signals={metricSignals} currentPrice={currentPrice} sector={resolvedSector} industry={resolvedIndustry} />
            </StockSectionBoundary>
          </div>
          {showFundamentals && (
            <>
              <div id="nav-financials" className="scroll-mt-20">
                <LazySection key={`financials-${ticker}`} minHeight={400}>
                  <StockSectionBoundary><FinancialsSection ticker={ticker} /></StockSectionBoundary>
                </LazySection>
              </div>
              <div id="nav-revenue" className="scroll-mt-20">
                <LazySection key={`sankey-${ticker}`} minHeight={300}>
                  <StockSectionBoundary><SankeyCard ticker={ticker} /></StockSectionBoundary>
                </LazySection>
              </div>
              <div id="nav-earnings" className="scroll-mt-20">
                <LazySection key={`earnings-${ticker}`} minHeight={300}>
                  <StockSectionBoundary><EarningsCalendar ticker={ticker} companyName={displayName} /></StockSectionBoundary>
                </LazySection>
              </div>
              <div id="nav-insiders" className="scroll-mt-20">
                <LazySection key={`insiders-${ticker}`} minHeight={300}>
                  <StockSectionBoundary><InsiderTransactionsCard ticker={ticker} /></StockSectionBoundary>
                </LazySection>
              </div>
              <LazySection key={`washington-${ticker}`} minHeight={0}>
                <StockSectionBoundary><WashingtonActivityCard ticker={ticker} /></StockSectionBoundary>
              </LazySection>
            </>
          )}
          <div id="nav-profile" className="scroll-mt-20">
            {company?.description && <p className="mb-6 max-w-[70ch] text-sm leading-relaxed text-(--body)">{company.description}</p>}
            <LazySection key={`profile-${ticker}`} minHeight={300}>
              <StockSectionBoundary><CompanyProfileCard ticker={ticker} /></StockSectionBoundary>
            </LazySection>
          </div>
          {isAuthenticated && (
            <div id="nav-community" className="scroll-mt-20">
              <LazySection key={`community-${ticker}`} minHeight={1}>
                <ThesesIfAny symbol={ticker} />
              </LazySection>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

/** The Community card: fetched once a reader scrolls near it, shown only when the stock has a thesis. */
function ThesesIfAny({ symbol }: { symbol: string }) {
  const { data: theses } = useQuery({ queryKey: ['theses', symbol, 'all'], queryFn: () => fetchTheses(symbol), staleTime: 60_000 });
  if (!theses?.length) return null;
  return (
    <StockSectionBoundary>
      <Card><CardContent className="pt-6"><ThesisSection symbol={symbol} /></CardContent></Card>
    </StockSectionBoundary>
  );
}
