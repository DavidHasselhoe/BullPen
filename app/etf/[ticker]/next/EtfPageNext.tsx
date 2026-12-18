'use client';

// The ETF page in Paper and Night (direction A from the ETF board,
// https://claude.ai/artifact/W83qB75Peg2iFNQoUdDq1P): the new stock page's
// opening and price stage, with what the fund holds. Lives beside the old
// client page (../page.tsx) until the switch, when it becomes that page.
// ponytail: the identity logic (redirects, recently viewed, visits, not found)
// is copied from the old page, which is deleted at the switch.

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { AlertDialog } from '@/components/alerts/AlertDialog';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { useCalm } from '@/components/holdings-next/first-visit';
import { IfYouBoughtHereIcon } from '@/components/icons/if-you-bought-here';
import { MoreIcon } from '@/components/icons/more';
import { PinToggleButton } from '@/components/navigation/PinToggleButton';
import { ExperienceOnboardingBanner } from '@/components/stock/ExperienceOnboardingBanner';
import { StockSectionBoundary } from '@/components/stock/StockSectionBoundary';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ExperienceLevelToggle } from '@/components/ui/ExperienceLevelToggle';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { AddToListPicker } from '@/components/watchlist/AddToListPicker';
import { useHoldings } from '@/hooks/use-holdings';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { useRecentlyViewed } from '@/hooks/use-recently-viewed';
import { useStockSnapshot } from '@/hooks/use-stock-snapshot';
import { fundLabel, inferAssetType, slugToSymbol } from '@/lib/assets/asset-type';
import { postStockVisit } from '@/lib/discover/post-stock-visit';
import type { FundInside } from '@/lib/etf/fund-inside';
import { secFundName } from '@/lib/etf/fund-name';
import { displayCompanyName } from '@/lib/market-data/company-name';
import type { Company } from '@/lib/types/database';
import { StockBullNote, StockHeadline, StockLedger, useStockMove } from '../../../stock/[ticker]/next/StockOpening';
import { StockStage } from '../../../stock/[ticker]/next/StockStage';
import { StockPosition } from '../../../stock/[ticker]/next/StockUpClose';

interface CompanyResponse { success: boolean; company?: Company; error?: string }

/** The fund's holdings, fee and size from its SEC filings. In the first render from the server; null when SEC has none (SPY, GLD). */
export function useFundInside(ticker: string) {
  return useQuery<FundInside | null>({
    queryKey: ['etf-inside', ticker],
    queryFn: async () => {
      const res = await fetch(`/api/etf/${encodeURIComponent(ticker)}/inside`);
      if (!res.ok) throw new Error(`inside ${res.status}`);
      return ((await res.json()) as { inside: FundInside | null }).inside;
    },
    enabled: !!ticker,
    staleTime: 60 * 60 * 1000,
  });
}

/** What Bull notices about a fund: worked out from its holdings, never written by AI. */
function useFundFacts(ticker: string, inside: FundInside | null | undefined): string[] {
  const { t } = useTranslation('stock');
  const locale = useIntlLocale();
  if (!inside) return [];
  const pct = (v: number) => `${v.toLocaleString(locale, { maximumFractionDigits: v >= 10 ? 0 : 1 })}%`;
  const out: string[] = [];
  const top = inside.holdings[0];
  const top10 = inside.holdings.slice(0, 10).reduce((s, h) => s + h.weight, 0);
  if (inside.kind !== 'bonds' && inside.count > 20) out.push(t('etfNextFactTop10', { ticker, pct: pct(top10), count: inside.count.toLocaleString(locale) }));
  if (inside.kind === 'stocks' && top && top.weight >= 3) out.push(t('etfNextFactBiggest', { ticker, name: displayCompanyName(top.name, top.tickers[0]), pct: pct(top.weight) }));
  const government = inside.mix.find((m) => m.kind === 'government')?.weight ?? 0;
  if (inside.kind === 'bonds' && government >= 20) out.push(t('etfNextFactGovernment', { ticker, pct: pct(government) }));
  const abroad = 100 - (inside.countries.find((c) => c.code === 'US')?.weight ?? 100);
  if (inside.kind === 'stocks' && abroad >= 10) out.push(t('etfNextFactAbroad', { ticker, pct: pct(abroad) }));
  if (inside.fee != null) out.push(t('etfNextFactFee', { ticker, cost: `$${(inside.fee * 100).toLocaleString(locale, { maximumFractionDigits: 2 })}` }));
  return out;
}

export default function EtfPageNext({ initialName }: { initialName?: string }) {
  const params = useParams();
  const router = useRouter();
  const { t, i18n } = useTranslation('stock');
  const rawTicker = (params.ticker as string) ?? '';
  const ticker = rawTicker.toUpperCase();

  // Crypto and commodities go to the asset page.
  useEffect(() => {
    if (!rawTicker) return;
    const type = inferAssetType(slugToSymbol(ticker));
    if (type === 'crypto' || type === 'commodity' || type === 'forex') router.replace(`/asset/${ticker}`);
  }, [rawTicker, ticker, router]);

  const { add: addRecentlyViewed } = useRecentlyViewed();
  const { setAIContext } = useAIPanel();
  const { data: holdings } = useHoldings();
  const isHeld = !!holdings?.some((h) => h.symbol.toUpperCase() === ticker && (h.quantity ?? 0) > 1e-9);

  const snapshot = useStockSnapshot(ticker);
  const snapshotAssetType = snapshot.data?.instrumentType
    ? inferAssetType(ticker, snapshot.data.instrumentType)
    : snapshot.isLoading ? 'unknown' : 'etf';
  // A stock that landed here goes to its own page.
  useEffect(() => {
    if (!snapshot.isLoading && snapshotAssetType === 'stock') router.replace(`/stock/${ticker}`);
  }, [snapshotAssetType, snapshot.isLoading, ticker, router]);

  const { data: company, isLoading: companyLoading } = useQuery({
    queryKey: ['company-info', ticker],
    queryFn: async (): Promise<Company | null> => {
      const data: CompanyResponse = await (await fetch(`/api/stock/${ticker}`)).json();
      return data.success && data.company ? data.company : null;
    },
    enabled: !!ticker,
    staleTime: 60 * 1000,
  });
  const { data: profileData, isLoading: profileLoading } = useQuery<{ success: boolean; profile?: { name: string }; invalidSymbol?: boolean }>({
    queryKey: ['company-profile', ticker, i18n.language],
    queryFn: async () => (await fetch(`/api/stock/${ticker}/company-profile?lang=${i18n.language}`)).json(),
    enabled: !!ticker,
    staleTime: 24 * 60 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
  });
  const { data: inside } = useFundInside(ticker);

  const fundName = initialName ?? profileData?.profile?.name ?? company?.name ?? (inside ? secFundName(inside.fundName) : ticker);

  // #anchors Bull links to.
  useEffect(() => {
    const hash = typeof window !== 'undefined' ? window.location.hash.slice(1) : '';
    if (!hash) return;
    const id = setTimeout(() => document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
    return () => clearTimeout(id);
  }, [ticker]);

  useEffect(() => {
    if (!ticker) return;
    setAIContext({ tickers: [ticker], label: fundName });
    return () => setAIContext(null);
  }, [ticker, fundName, setAIContext]);

  const hasRealQuote = (snapshot.data?.quote?.price ?? 0) > 0;
  const confirmedReal = company != null || !!profileData?.profile || hasRealQuote;
  useEffect(() => {
    if (confirmedReal && fundName) addRecentlyViewed(ticker, fundName, company?.logo_url, 'ETF');
  }, [confirmedReal, ticker, fundName, company?.logo_url, addRecentlyViewed]);

  const isNotFound =
    !companyLoading && !profileLoading && !snapshot.isLoading &&
    company === null && profileData !== undefined && !profileData?.profile &&
    snapshot.data?.success === true && !hasRealQuote;

  const recordedVisitTicker = useRef<string | null>(null);
  useEffect(() => {
    if (!ticker || recordedVisitTicker.current === ticker || !confirmedReal) return;
    recordedVisitTicker.current = ticker;
    void postStockVisit(ticker).catch(() => { /* a missed visit only skews Trending slightly */ });
  }, [ticker, confirmedReal]);

  const move = useStockMove(ticker);
  const calm = useCalm(move.hasPrice, 'stock');
  const stats = snapshot.data?.statistics as Record<string, unknown> | null | undefined;
  const facts = useFundFacts(ticker, inside);

  if (isNotFound) {
    return (
      <div className="mx-auto max-w-[1104px] px-5 py-20 sm:px-8">
        <EmptyState pose="error" title={t('etfNextNotFoundTitle', { ticker })} description={t('etfNextNotFoundBody')}>
          <Button onClick={() => router.push('/dashboard')}>{t('stockNotFoundCta')}</Button>
        </EmptyState>
      </div>
    );
  }

  return (
    // No background of its own: the paper grain shows through.
    <div className="min-h-screen">
      <main className="mx-auto max-w-[1104px] px-5 pb-10 pt-4 sm:px-8 sm:pt-5">
        <ExperienceOnboardingBanner />

        {/* Which fund this is, and what you can do about it. */}
        <header id="nav-overview" className="scroll-mt-20">
          <div className="flex items-center gap-3">
            <CompanyLogo name={fundName} ticker={ticker} logoUrl={company?.logo_url} size={44} loading="eager" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[17px] font-semibold leading-tight text-foreground" title={fundName}>{/* clamp-ok: a fund name in the header row */}{fundName}</p>
              <p className="truncate text-[13px] text-muted-foreground">{/* clamp-ok: ticker and fund type */}
                <span className="font-mono">{ticker}</span> <span aria-hidden>·</span> {fundLabel(snapshot.data?.instrumentType ?? undefined)}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 [&_a]:max-sm:h-11 [&_button]:max-sm:h-11">
              {/* Icons only on a phone: font-size 0 hides the words but keeps them as the buttons' names. */}
              <span className="contents max-sm:[&_button]:w-11 max-sm:[&_button]:gap-0 max-sm:[&_button]:px-0 max-sm:[&_button]:text-[0px]">
                <AddToListPicker symbol={ticker} companyName={fundName} />
                <AlertDialog symbol={ticker} companyName={fundName} />
              </span>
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
                  <Link
                    href={`/tools/buy-here?ticker=${encodeURIComponent(ticker)}&name=${encodeURIComponent(fundName)}`}
                    className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                  >
                    <IfYouBoughtHereIcon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                    {t('stockBuyHereLink', { ticker })}
                  </Link>
                </PopoverContent>
              </Popover>
            </div>
          </div>
        </header>

        {/* "QQQ rose 4.48% today.": a fund is known by its ticker, the board's choice. */}
        <StockHeadline name={ticker} ticker={ticker} move={move} delisted={false} calm={calm} />
        <StockBullNote ticker={ticker} name={ticker} stats={stats} move={move} calm={calm} facts={facts} source={t('etfNextSource')} />
        <StockLedger
          ticker={ticker}
          stats={stats}
          price={move.whyMove.price || move.price}
          isLoading={snapshot.isLoading && !stats}
          fund={{ netAssets: inside?.netAssets ?? null, allClasses: inside?.allClasses ?? false, asOf: inside?.asOf ?? '', fee: inside?.fee ?? null }}
        />

        <div className="mt-10">
          {hasRealQuote || snapshot.isLoading ? <StockStage ticker={ticker} name={ticker} move={move} calm={calm} fund /> : null}
          {isHeld && <StockSectionBoundary><StockPosition ticker={ticker} /></StockSectionBoundary>}
        </div>
      </main>
    </div>
  );
}
