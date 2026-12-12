'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { EarningsCalendar } from '@/components/stock/EarningsCalendar';
import { EarningsEmailLanding } from '@/components/stock/EarningsEmailSignup';
import { EarningsStory } from '@/components/stock/EarningsStory';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { IndexBadges } from '@/components/stock/IndexBadges';
import type { IndexBadgeFact } from '@/lib/market-data/index-events';
import { heldIndexFunds, type IndexId } from '@/lib/market-data/index-membership';
import { isOpenPosition } from '@/lib/holdings/open-position';
import { Separator } from '@/components/ui/separator';
import { DeepDiveIcon } from '@/components/icons/deep-dive';
import { IfYouBoughtHereIcon } from '@/components/icons/if-you-bought-here';
import { ArrowLeftIcon } from '@/components/icons/arrow';
import { MoreIcon } from '@/components/icons/more';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { AlertDialog } from '@/components/alerts/AlertDialog';
import Link from 'next/link';
import { ExperienceLevelToggle } from '@/components/ui/ExperienceLevelToggle';
import { ExperienceOnboardingBanner } from '@/components/stock/ExperienceOnboardingBanner';
import { useRecentlyViewed } from '@/hooks/use-recently-viewed';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { Button } from '@/components/ui/button';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { EmptyState } from '@/components/ui/EmptyState';
import { useBackground } from '@/hooks/use-background';
import { AddToListPicker } from '@/components/watchlist/AddToListPicker';
import { PinToggleButton } from '@/components/navigation/PinToggleButton';
import { ThesisSection, fetchTheses } from '@/components/social/ThesisSection';
import { useAuth } from '@/hooks/use-auth';
import { useStockSnapshot } from '@/hooks/use-stock-snapshot';
import { useCurrentPrice } from '@/hooks/use-current-price';
import { useHoldings } from '@/hooks/use-holdings';
import { YourPositionCard } from '@/components/stock/YourPositionCard';
import dynamic from 'next/dynamic';
import type { Company } from '@/lib/types/database';
import type { SignalValue } from '@/lib/finance/health-score';
import { postStockVisit } from '@/lib/discover/post-stock-visit';
import { StockSectionBoundary } from '@/components/stock/StockSectionBoundary';
import { LazySection } from '@/components/stock/LazySection';
import { StockNavSidebar, type StockNavSection } from '@/components/stock/StockNavSidebar';
import { displayCompanyName } from '@/lib/market-data/company-name';
import { slugToSymbol, inferAssetType, hasFinancials } from '@/lib/assets/asset-type';

const StockPricePanel = dynamic(
  () => import('@/components/stock/StockPricePanel').then((m) => ({ default: m.StockPricePanel })),
  { ssr: false, loading: () => <div className="mb-8 h-[340px] animate-shimmer rounded-2xl" /> }
);

/**
 * Holds a section's height while its code chunk loads. Without it the section is
 * 0px tall for that moment, which pulls the next LazySection into view, which
 * collapses too: the whole page loaded (and spent credits) without a scroll.
 * Heights match each section's LazySection `minHeight` below.
 */
const sectionPlaceholder = (height: number) => {
  const SectionPlaceholder = () => <div className="mb-8 animate-shimmer rounded-2xl" style={{ height }} aria-hidden="true" />;
  return SectionPlaceholder;
};

const StatisticsGrid = dynamic(
  () => import('@/components/stock/StatisticsGrid').then((m) => ({ default: m.StatisticsGrid })),
  { ssr: false, loading: sectionPlaceholder(600) }
);

const FinancialsSection = dynamic(
  () => import('@/components/stock/FinancialsSection').then((m) => ({ default: m.FinancialsSection })),
  { ssr: false, loading: sectionPlaceholder(400) }
);

const CompanyProfileCard = dynamic(
  () => import('@/components/stock/CompanyProfileCard').then((m) => ({ default: m.CompanyProfileCard })),
  { ssr: false, loading: sectionPlaceholder(300) }
);

const InsiderTransactionsCard = dynamic(
  () => import('@/components/stock/InsiderTransactionsCard').then((m) => ({ default: m.InsiderTransactionsCard })),
  { ssr: false, loading: sectionPlaceholder(300) }
);

const HealthScoreCard = dynamic(
  () => import('@/components/stock/HealthScoreCard').then((m) => ({ default: m.HealthScoreCard })),
  { ssr: false, loading: sectionPlaceholder(220) }
);

const WashingtonActivityCard = dynamic(
  () => import('@/components/stock/WashingtonActivityCard').then((m) => ({ default: m.WashingtonActivityCard })),
  { ssr: false }
);
const SankeyCard = dynamic(
  () => import('@/components/stock/SankeyCard').then((m) => ({ default: m.SankeyCard })),
  { ssr: false, loading: sectionPlaceholder(300) }
);

const CompetitorPills = dynamic(
  () => import('@/components/stock/CompetitorsCard').then((m) => ({ default: m.CompetitorPills })),
  { ssr: false }
);

interface CompanyResponse {
  success: boolean;
  company?: Company;
  error?: string;
}

export default function StockPageClient({ initialName, delisted = false, indices = [], indexFacts, subpages }: {
  initialName?: string;
  /** TwelveData confirmed to the server that the symbol has no listing. From the
   *  server because a signed-out /api snapshot never asks (lib/stock/snapshot.ts). */
  delisted?: boolean;
  indices?: IndexId[];
  indexFacts?: Partial<Record<IndexId, IndexBadgeFact>>;
  /** Which of /stock/[ticker]/dividends, /congress-trades, /fund-holders have data, for the side nav. */
  subpages?: { dividends: boolean; congress: boolean; funds: boolean };
} = {}) {
  const params = useParams();
  const router = useRouter();
  const { t, i18n } = useTranslation('stock');
  const rawTicker = (params.ticker as string) ?? '';
  const ticker = rawTicker.toUpperCase();

  // Redirect crypto/commodity slugs to the universal asset page,
  // and redirect ETFs (detected from snapshot) to the canonical /etf/ route.
  useEffect(() => {
    if (!rawTicker) return;
    const sym = slugToSymbol(ticker);
    const type = inferAssetType(sym);
    if (type !== 'stock' && type !== 'etf' && type !== 'unknown') {
      router.replace(`/asset/${ticker}`);
    }
  }, [rawTicker, ticker, router]);

  const { hasAnimatedBackground } = useBackground();
  const { add: addRecentlyViewed } = useRecentlyViewed();
  const { setAIContext } = useAIPanel();
  // Holders get their position right under the price. Fully sold rows keep a
  // zero quantity for history, so they don't count.
  const { data: holdings } = useHoldings();
  const isHeld = !!holdings?.some((h) => h.symbol.toUpperCase() === ticker && (h.quantity ?? 0) > 1e-9);
  // Index funds the user holds that already own this stock ("through VOO").
  const heldFunds = heldIndexFunds(indices, (holdings ?? []).filter(isOpenPosition).map((h) => h.symbol));

  // Signals flow: HealthScoreCard → signals state → StatisticsGrid (no extra fetch needed)
  const [metricSignals, setMetricSignals] = useState<Record<string, SignalValue> | undefined>(undefined);

  // Batch-fetch quote + statistics + earnings in one TwelveData /batch call,
  // then seed each component's individual query cache so they skip extra requests.
  const snapshot = useStockSnapshot(ticker);
  // The header's price, for every other card that marks "now" (Key Numbers' year range).
  const currentPrice = useCurrentPrice(ticker);

  // Derive asset type once the snapshot resolves (quote response includes instrument_type).
  // While loading, treat type as 'unknown' so ETF-irrelevant sections stay unmounted.
  // After loading, fall back to 'stock' if instrumentType is absent — /stock/[ticker]
  // routing has already screened out crypto/commodity, so this is a safe assumption.
  const snapshotAssetType = snapshot.data?.instrumentType
    ? inferAssetType(ticker, snapshot.data.instrumentType)
    : snapshot.isLoading
      ? 'unknown'
      : 'stock';
  const isEtf = snapshotAssetType === 'etf';
  const showFundamentals = !snapshot.isLoading && !isEtf && hasFinancials(snapshotAssetType);

  // Once the snapshot confirms an ETF, hand off to the dedicated /etf/ route.
  useEffect(() => {
    if (isEtf) router.replace(`/etf/${ticker}`);
  }, [isEtf, ticker, router]);

  // Hot Picks visit is recorded further down — only once the symbol is confirmed
  // real, so bogus tickers never pollute "Trending this week".

  // Fire-and-forget: check TwelveData last_changes (1 credit, throttled 1×/hr)
  // to expire any cached fundamental data that has actually been updated.
  // Runs after mount so it never blocks the initial render.
  useEffect(() => {
    if (!ticker) return;
    fetch(`/api/stock/${ticker}/freshness`).catch(() => {});
  }, [ticker]);

  const { data: company, isLoading: companyLoading } = useQuery({
    queryKey: ['company-info', ticker],
    queryFn: async (): Promise<Company | null> => {
      const response = await fetch(`/api/stock/${ticker}`);
      const data: CompanyResponse = await response.json();
      return data.success && data.company ? data.company : null;
    },
    enabled: !!ticker,
    staleTime: 60 * 1000,
  });

  // Fetch TwelveData profile for the short/common company name.
  // Key matches CompanyProfileCard so both share the same cache entry.
  const { data: profileData, isLoading: profileLoading } = useQuery<{
    success: boolean;
    profile?: { name: string; sector: string | null; industry: string | null };
    /** True only when Twelve Data positively confirmed this symbol doesn't exist. */
    invalidSymbol?: boolean;
  }>({
    queryKey: ['company-profile', ticker, i18n.language],
    queryFn: async () => {
      const res = await fetch(`/api/stock/${ticker}/company-profile?lang=${i18n.language}`);
      return res.json();
    },
    enabled: !!ticker,
    staleTime: 24 * 60 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
  });

  // Prefer TwelveData short name over the full legal name in Supabase
  // The name people know the company by, as the movers lists show it: listing
  // names carry legal and share-class wording ("Nebius Group N.V. Class A
  // Ordinary Shares"). The full name stays on the heading's hover.
  const legalName = profileData?.profile?.name ?? company?.name ?? initialName ?? ticker;
  const displayName = displayCompanyName(legalName, ticker);

  // Prefer the TwelveData profile for sector/industry — the Supabase `companies`
  // row is scoped to SEC-filing-ingested companies (a small hand-ingested
  // subset) and is null for most tickers. Fall back to it only if the profile
  // fetch itself failed.
  const resolvedSector = profileData?.profile?.sector ?? company?.sector ?? null;
  const resolvedIndustry = profileData?.profile?.industry ?? company?.industry ?? null;

  // Scroll to hash anchor (e.g. #earnings or #news from AI assistant links)
  useEffect(() => {
    const hash = typeof window !== 'undefined' ? window.location.hash.slice(1) : '';
    if (!hash) return;
    const t = setTimeout(() => {
      document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
    return () => clearTimeout(t);
  }, [ticker]);

  // Set AI context + recently viewed when company loads
  useEffect(() => {
    if (!ticker) return;
    setAIContext({ tickers: [ticker], label: displayName });
    return () => setAIContext(null);
  }, [ticker, displayName, setAIContext]);

  // A real symbol resolves at least one of: a Supabase company row, a TwelveData
  // profile, or a live quote (price > 0). The snapshot request returns
  // success:true even for a bogus ticker, so key off actual quote data, not the
  // request flag. If, once everything has settled, none of the three know the
  // symbol, it isn't a real ticker → show not-found.
  const hasRealQuote = (snapshot.data?.quote?.price ?? 0) > 0;
  // Root cause of the 2026-08-27 $SNOW false-positive 404: a transient TwelveData
  // fetch failure on the profile/quote requests looked identical to a genuinely
  // invalid ticker (both surface as "no profile" / "no quote"). isNotFound below
  // only trusts invalidSymbol/quoteConfirmedInvalid, which the API routes only
  // set when Twelve Data has positively said the symbol doesn't exist — see
  // TwelveDataInvalidSymbolError in lib/twelvedata/twelvedata-client.ts. A plain
  // failed fetch (network blip, rate limit) no longer gets treated as evidence
  // of invalidity; it just leaves the page showing whatever data did resolve.
  const profileConfirmedInvalid = profileData?.invalidSymbol === true;
  const quoteConfirmedInvalid = snapshot.data?.quoteConfirmedInvalid === true;
  // Companies with no row in the Supabase `companies` table (long-tail tickers
  // TwelveData still knows about) render fine here from profile/quote data
  // alone — gating on company?.ticker meant those visits never made it into
  // "recently viewed" even though the page displayed real data for them.
  const confirmedReal = company != null || !!profileData?.profile || hasRealQuote;
  useEffect(() => {
    if (confirmedReal && displayName) {
      const instrType = snapshotAssetType !== 'unknown' ? snapshotAssetType : undefined;
      addRecentlyViewed(ticker, displayName, company?.logo_url, instrType);
    }
  }, [confirmedReal, ticker, displayName, company?.logo_url, snapshotAssetType, addRecentlyViewed]);

  const isNotFound =
    !companyLoading && !profileLoading && !snapshot.isLoading &&
    company === null &&
    profileData !== undefined &&
    !profileData?.profile &&
    profileConfirmedInvalid &&
    snapshot.data?.success === true &&
    !hasRealQuote &&
    quoteConfirmedInvalid;

  // Record a Hot Picks visit only once the symbol is confirmed real (a company
  // row, a profile, or a live quote resolved) — never for invalid tickers. The
  // ref keys on the ticker so it records once per symbol and resets on change.
  const recordedVisitTicker = useRef<string | null>(null);
  useEffect(() => {
    if (!ticker || recordedVisitTicker.current === ticker) return;
    if (!confirmedReal) return;
    recordedVisitTicker.current = ticker;
    void postStockVisit(ticker).catch(() => { /* a missed visit only skews Trending slightly */ });
  }, [ticker, confirmedReal]);

  // Member theses show only where someone wrote one: an empty "Be the first" on
  // every stock page read as a community nobody is in (1 thesis ever, Nov 2026).
  // ThesesIfAny fetches them lazily near the bottom of the page; this only
  // reads that cache entry, so the sidebar entry appears once they're in.
  const { isAuthenticated } = useAuth();
  const { data: theses } = useQuery({
    queryKey: ['theses', ticker, 'all'],
    queryFn: () => fetchTheses(ticker),
    enabled: false,
  });
  const showTheses = (theses?.length ?? 0) > 0;

  // Visuals lead: data sections come first, prose (Profile) trails just
  // before Community — see PRODUCT.md "visual, not text-and-numbers" goal.
  // Memoized so StockNavSidebar's scroll-spy effect (IntersectionObserver +
  // scroll listener) doesn't tear down and rebuild on every re-render this
  // page gets from live price ticks — a fresh array identity here every few
  // seconds was making that effect's own bottom-of-page detection racier.
  const navSections: StockNavSection[] = useMemo(() => [
    { id: 'nav-overview',    label: t('stockNavOverview') },
    ...(showFundamentals ? [{ id: 'nav-health', label: t('stockNavHealth') }] : []),
    { id: 'nav-statistics',  label: t('stockNavKeyNumbers') },
    ...(showFundamentals ? [
      { id: 'nav-financials', label: t('stockNavFinancials') },
      { id: 'nav-revenue',    label: t('stockNavRevenue') },
      { id: 'nav-earnings',   label: t('stockNavEarnings') },
      { id: 'nav-insiders',   label: t('stockNavInsiders') },
    ] : []),
    { id: 'nav-profile',    label: t('stockNavProfile') },
    ...(showTheses ? [{ id: 'nav-community', label: t('stockNavCommunity') }] : []),
  ], [showFundamentals, showTheses, t]);
  // Not memoized: the sidebar's scroll-spy effect keys on `sections` only.
  const subpageLinks = [
    ...(subpages?.dividends ? [{ href: `/stock/${ticker}/dividends`, label: t('subnavDividends') }] : []),
    ...(subpages?.congress ? [{ href: `/stock/${ticker}/congress-trades`, label: t('subnavCongress') }] : []),
    ...(subpages?.funds ? [{ href: `/stock/${ticker}/fund-holders`, label: t('subnavFunds') }] : []),
  ];

  if (isNotFound) {
    return (
      <div className="min-h-screen bg-background">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="mb-6">
            <button
              onClick={() => router.back()}
              className="flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              <ArrowLeftIcon className="h-4 w-4" />
              {t('stockBack')}
            </button>
          </div>
          <div className="py-20">
            <EmptyState
              pose="error"
              title={t('stockNotFoundTitle', { ticker })}
              description={t('stockNotFoundBody')}
            >
              <Button onClick={() => router.push('/dashboard')}>{t('stockNotFoundCta')}</Button>
            </EmptyState>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen ${hasAnimatedBackground ? '' : 'bg-background'}`}>
      <div className="mx-auto max-w-[1520px] px-4 py-8 sm:px-6 lg:px-8">

        {/* Back button */}
        <div className="mb-6">
          <button
            onClick={() => router.back()}
            className="flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeftIcon className="h-4 w-4" />
            Back
          </button>
        </div>

        <div className="xl:grid xl:grid-cols-[160px_1fr] xl:gap-8 items-start">

          {/* Left nav — sticky, hidden below xl */}
          <aside className="hidden xl:block sticky top-20 self-start pt-1">
            <StockNavSidebar sections={navSections} links={subpageLinks} />
          </aside>

          {/* Main content */}
          <div className="min-w-0">

            {/* Experience level onboarding — shown once when level has never been set */}
            <ExperienceOnboardingBanner />

            {/* Company header loading skeleton — shown until both DB and TwelveData profile resolve */}
            {/* Not with initialName: the real header below already renders from it,
                and this card vanishing when the data landed shifted the page (CLS 0.15). */}
            {companyLoading && !company && !profileData && !initialName && (
              <Card className="mb-8">
                <CardHeader>
                  <div className="flex items-center gap-3">
                    <Skeleton className="h-16 w-16 rounded-full" />
                    <div className="space-y-2">
                      <Skeleton className="h-7 w-48" />
                      <Skeleton className="h-4 w-32" />
                    </div>
                  </div>
                </CardHeader>
              </Card>
            )}

            {/* Company header */}
            <div id="nav-overview" className="scroll-mt-20">
              {(company || initialName || (!companyLoading && ticker)) && (
                <Card className="mb-8">
                  <CardHeader className="relative">
                    {/* Stacks when the card is narrow, measured on the card itself:
                        side by side, the action row was clipped on phones (x 449-924
                        at 390px), and with the Why panel open a wide screen left a
                        ~540px card that squeezed the name onto four lines. */}
                    <div className="flex flex-col gap-4 @2xl:flex-row @2xl:items-start @2xl:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-3">
                          <CompanyLogo
                            name={displayName}
                            ticker={ticker}
                            logoUrl={company?.logo_url}
                            size={64}
                            loading="eager"
                          />
                          <div>
                            <h1 className="text-3xl font-semibold text-foreground @max-2xl:pr-12" title={legalName !== displayName ? legalName : undefined}>{displayName}</h1>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                              <Badge variant="outline" className="font-mono text-sm">
                                {ticker}
                              </Badge>
                              {resolvedSector && (
                                <span className="text-sm text-muted-foreground">
                                  {resolvedSector}
                                  {resolvedIndustry && ` • ${resolvedIndustry}`}
                                </span>
                              )}
                              <IndexBadges indices={indices} facts={indexFacts} />
                            </div>
                            {heldFunds.length > 0 && (
                              <p className="mt-1 text-xs text-muted-foreground">
                                {t('indexFundOverlap', { funds: new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(heldFunds) })}
                              </p>
                            )}
                            <CompetitorPills ticker={ticker} />
                          </div>
                        </div>
                      </div>
                      {/* Watch leads: it is the everyday action. Ask Bull lives in the
                          floating button on every page, so it is not repeated here. */}
                      {/* Stacked, the More button sits in the card's top corner beside the
                          name: left in the row, it wrapped onto a line of its own at 390px. */}
                      <div className="flex flex-wrap items-center gap-2 @max-2xl:gap-1.5 @2xl:shrink-0 @2xl:justify-end [&_button]:max-sm:h-10 [&_a]:max-sm:h-10 [&_button]:max-sm:gap-1.5 [&_a]:max-sm:gap-1.5 [&_button]:max-sm:px-2 [&_a]:max-sm:px-2">
                        <AddToListPicker symbol={ticker} companyName={displayName} />
                        <AlertDialog symbol={ticker} companyName={displayName} />
                        <EarningsEmailLanding symbol={ticker} name={displayName} />
                        {/* Outside the lazy Earnings card, so ?story=earnings opens at the top of the page. */}
                        {showFundamentals && <EarningsStory ticker={ticker} name={displayName} />}
                        {showFundamentals && (
                          <Button asChild variant="outline" size="sm" className="gap-2">
                            <Link href={`/tools/deep-dive/${ticker}?new=1`}>
                              <DeepDiveIcon className="h-4 w-4" />
                              {t('stockDeepDive')}
                            </Link>
                          </Button>
                        )}
                        <Popover>
                          <PopoverTrigger asChild>
                            <Button variant="outline" size="sm" className="px-2 max-sm:w-10 @max-2xl:absolute @max-2xl:right-6 @max-2xl:top-0" aria-label={t('stockMoreActions')}>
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
                  </CardHeader>
                  {company?.description && (
                    <CardContent>
                      <Separator className="mb-4" />
                      <p className="text-sm leading-relaxed text-muted-foreground">{company.description}</p>
                    </CardContent>
                  )}
                </Card>
              )}

              {/* Price panel — needs only ticker, not DB record */}
              {delisted && !hasRealQuote ? (
                <Card className="mb-8">
                  <CardContent>
                    <h2 className="text-lg font-semibold tracking-tight text-foreground">{t('stockDelistedTitle', { ticker })}</h2>
                    <p className="mt-1 max-w-prose text-sm leading-relaxed text-muted-foreground">{t('stockDelistedBody')}</p>
                  </CardContent>
                </Card>
              ) : (
                <StockPricePanel ticker={ticker} />
              )}
              {isHeld && <YourPositionCard ticker={ticker} />}
            </div>

            {/* Financial Health Score — only for stocks with financials */}
            {showFundamentals && (
              <div id="nav-health" className="scroll-mt-20">
                <LazySection key={`health-${ticker}`} minHeight={220}>
                  <StockSectionBoundary>
                    <HealthScoreCard ticker={ticker} onSignalsReady={setMetricSignals} />
                  </StockSectionBoundary>
                </LazySection>
              </div>
            )}

            {/* Key Numbers (TwelveData statistics) — available for both stocks and ETFs */}
            <div id="nav-statistics" className="scroll-mt-20">
              <StockSectionBoundary>
                <StatisticsGrid
                  ticker={ticker}
                  signals={metricSignals}
                  currentPrice={currentPrice}
                  sector={resolvedSector}
                  industry={resolvedIndustry}
                />
              </StockSectionBoundary>
            </div>

            {/* Financials, Sankey, Earnings, Insiders — stocks only */}
            {showFundamentals && (
              <>
                <div id="nav-financials" className="scroll-mt-20">
                  <LazySection key={`financials-${ticker}`} minHeight={400}>
                    <StockSectionBoundary>
                      <FinancialsSection ticker={ticker} />
                    </StockSectionBoundary>
                  </LazySection>
                </div>

                <div id="nav-revenue" className="scroll-mt-20">
                  <LazySection key={`sankey-${ticker}`} minHeight={300}>
                    <StockSectionBoundary>
                      <SankeyCard ticker={ticker} />
                    </StockSectionBoundary>
                  </LazySection>
                </div>

                <div id="nav-earnings" className="scroll-mt-20">
                  <LazySection key={`earnings-${ticker}`} minHeight={300}>
                    <StockSectionBoundary>
                      <EarningsCalendar ticker={ticker} companyName={displayName} />
                    </StockSectionBoundary>
                  </LazySection>
                </div>

                <div id="nav-insiders" className="scroll-mt-20">
                  <LazySection key={`insiders-${ticker}`} minHeight={300}>
                    <StockSectionBoundary>
                      <InsiderTransactionsCard ticker={ticker} />
                    </StockSectionBoundary>
                  </LazySection>
                </div>

                {/* Renders nothing for the many stocks no tracked politician traded. */}
                <LazySection key={`washington-${ticker}`} minHeight={0}>
                  <StockSectionBoundary>
                    <WashingtonActivityCard ticker={ticker} />
                  </StockSectionBoundary>
                </LazySection>
              </>
            )}

            {/* Company Profile (TwelveData: description, executives, facts) — prose trails the data */}
            <div id="nav-profile" className="scroll-mt-20">
              <LazySection key={`profile-${ticker}`} minHeight={300}>
                <StockSectionBoundary>
                  <CompanyProfileCard ticker={ticker} />
                </StockSectionBoundary>
              </LazySection>
            </div>

            {/* Community theses */}
            {isAuthenticated && (
            <div id="nav-community" className="scroll-mt-20">
              <LazySection key={`community-${ticker}`} minHeight={1}>
                <ThesesIfAny symbol={ticker} />
              </LazySection>
            </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}

/** The Community card: fetched only once a reader scrolls near it, shown only if the stock has a visible thesis. */
function ThesesIfAny({ symbol }: { symbol: string }) {
  const { data: theses } = useQuery({
    queryKey: ['theses', symbol, 'all'],
    queryFn: () => fetchTheses(symbol),
    staleTime: 60_000,
  });
  if (!theses?.length) return null;
  return (
    <StockSectionBoundary>
      <Card>
        <CardContent className="pt-6">
          <ThesisSection symbol={symbol} />
        </CardContent>
      </Card>
    </StockSectionBoundary>
  );
}
