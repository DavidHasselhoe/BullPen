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
import { LazySection } from '@/components/stock/LazySection';
import { StockSectionBoundary } from '@/components/stock/StockSectionBoundary';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ExperienceLevelToggle } from '@/components/ui/ExperienceLevelToggle';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { AddToListPicker } from '@/components/watchlist/AddToListPicker';
import { useAuth } from '@/hooks/use-auth';
import { useHoldings } from '@/hooks/use-holdings';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { useRecentlyViewed } from '@/hooks/use-recently-viewed';
import { useStockSnapshot } from '@/hooks/use-stock-snapshot';
import { fundLabel, inferAssetType, slugToSymbol } from '@/lib/assets/asset-type';
import { postStockVisit } from '@/lib/discover/post-stock-visit';
import type { FundInside } from '@/lib/etf/fund-inside';
import { holdingName, secFundName } from '@/lib/etf/fund-name';
import { displayCompanyName } from '@/lib/market-data/company-name';
import type { Company } from '@/lib/types/database';
import { StockBullNote, StockHeadline, StockLedger, useStockMove } from '../../../stock/[ticker]/next/StockOpening';
import { StockDeeper } from '../../../stock/[ticker]/next/StockDeeper';
import { ThesesIfAny } from '../../../stock/[ticker]/next/StockPageNext';
import { StockStage } from '../../../stock/[ticker]/next/StockStage';
import { StockPosition } from '../../../stock/[ticker]/next/StockUpClose';
import { InsideView, pointsOf, useFundMoves } from './EtfInside';
import { EtfFundsLike, EtfUpClose, useFundCompare } from './EtfUpClose';

interface CompanyResponse { success: boolean; company?: Company; error?: string }

const insideQuery = (ticker: string) => ({
  queryKey: ['etf-inside', ticker],
  queryFn: async (): Promise<FundInside | null> => {
    const res = await fetch(`/api/etf/${encodeURIComponent(ticker)}/inside`);
    if (!res.ok) throw new Error(`inside ${res.status}`);
    return ((await res.json()) as { inside: FundInside | null }).inside;
  },
  staleTime: 60 * 60 * 1000,
});

/** The fund's holdings, fee and size from its SEC filings. In the first render from the server; null when there are none (GLD). */
export function useFundInside(ticker: string) {
  return useQuery({ ...insideQuery(ticker), enabled: !!ticker });
}

/** "You also own VOO. 58% of QQQ is already inside VOO." The other fund you hold that shares the most with this one. */
function FundOverlap({ ticker }: { ticker: string }) {
  const { t } = useTranslation('stock');
  const { data: holdings } = useHoldings();
  const others = [...new Set((holdings ?? []).filter((h) => h.asset_type === 'etf' && h.symbol.toUpperCase() !== ticker && (h.quantity ?? 0) > 1e-9).map((h) => h.symbol.toUpperCase()))].sort().slice(0, 6);
  const { data } = useFundCompare(ticker, others);
  const best = (data ?? [])
    .map((f) => ({ other: f.ticker, pct: f.overlap ?? 0 }))
    .sort((a, b) => b.pct - a.pct)[0];
  if (!best || best.pct < 10) return null;
  return (
    <p className="mt-6 max-w-[70ch] border-l-2 border-border pl-4 text-[15px] leading-relaxed text-(--body)">
      {t('etfNextOverlap', { ticker, other: best.other, pct: `${Math.round(best.pct)}%` })}{' '}
      <Link href={`/etf/${best.other}`} className="font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground">{t('etfNextOverlapOpen', { other: best.other })}</Link>
    </p>
  );
}

/** What Bull notices about a fund: worked out from its holdings, never written by AI. */
function useFundFacts(ticker: string, inside: FundInside | null | undefined, moves: Record<string, number> | undefined): string[] {
  const { t } = useTranslation('stock');
  const locale = useIntlLocale();
  if (!inside) return [];
  const pct = (v: number) => `${v.toLocaleString(locale, { maximumFractionDigits: v >= 10 ? 0 : 1 })}%`;
  const out: string[] = [];
  // The holding that moved the fund most in the latest session, once it is worth a sentence.
  const mover = inside.holdings
    .map((h) => ({ h, points: h.tickers[0] && moves?.[h.tickers[0]] != null ? pointsOf(h.weight, moves[h.tickers[0]]) : 0 }))
    .sort((a, b) => Math.abs(b.points) - Math.abs(a.points))[0];
  if (mover && Math.abs(mover.points) >= 0.15) {
    out.push(t(mover.points > 0 ? 'etfNextFactMover_up' : 'etfNextFactMover_down', {
      ticker, name: holdingName(mover.h), weight: pct(mover.h.weight), points: Math.abs(mover.points).toLocaleString(locale, { maximumFractionDigits: 2 }),
    }));
  }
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

export default function EtfPageNext({ initialName, dividends = false }: { initialName?: string; dividends?: boolean }) {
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

  const { isAuthenticated } = useAuth();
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

  const move = useStockMove(ticker, snapshot.data);
  const calm = useCalm(move.hasPrice, 'stock');
  const stats = snapshot.data?.statistics as Record<string, unknown> | null | undefined;
  const { data: moves } = useFundMoves(ticker, !!inside && inside.kind !== 'bonds');
  const facts = useFundFacts(ticker, inside, moves);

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
        <StockBullNote ticker={ticker} name={ticker} stats={stats} move={move} calm={calm} facts={facts} source={t(inside?.source === 'issuer' ? 'etfNextSourceIssuer' : 'etfNextSource')} />
        <StockLedger
          ticker={ticker}
          stats={stats}
          price={move.whyMove.price || move.price}
          isLoading={snapshot.isLoading && !stats}
          fund={{ netAssets: inside?.netAssets ?? null, allClasses: inside?.allClasses ?? false, asOf: inside?.asOf ?? '', fee: inside?.fee ?? null }}
        />

        <div className="mt-10">
          {hasRealQuote || snapshot.isLoading ? (
            <StockStage
              ticker={ticker}
              name={ticker}
              move={move}
              calm={calm}
              fund
              second={inside ? { label: t('etfNextViewInside'), render: (toggle) => <InsideView ticker={ticker} inside={inside} moves={moves} toggle={toggle} /> } : undefined}
            />
          ) : null}
          {inside && <FundOverlap ticker={ticker} />}
          {isHeld && <StockSectionBoundary><StockPosition ticker={ticker} /></StockSectionBoundary>}
          {inside && (
            <StockSectionBoundary>
              <EtfUpClose ticker={ticker} inside={inside} />
              <EtfFundsLike ticker={ticker} />
            </StockSectionBoundary>
          )}
          <StockDeeper
            ticker={ticker}
            name={fundName}
            fundamentals={false}
            fund
            subpages={{ dividends, congress: false, funds: false }}
            description={company?.description}
            currentPrice={move.price || null}
            sector={null}
            industry={null}
          />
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
