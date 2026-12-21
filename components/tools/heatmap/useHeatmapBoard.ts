'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import type { HeatmapResponse, HeatmapStock } from '@/app/api/tools/heatmap/route';
import type { Session } from '@/app/api/market/heatmap/stream/route';
import { useAuth } from '@/components/auth/AuthProvider';
import { useHeatmapStream } from '@/hooks/use-heatmap-stream';
import { useHoldings } from '@/hooks/use-holdings';
import { useIsOvernight } from '@/hooks/use-trading-session';
import { slugToAssetPath } from '@/lib/assets/asset-type';
import { todayET } from '@/lib/dates/calendar-format';
import type { ColorBy, Timeframe } from '@/lib/heatmap/layout';
import { capWeighted, moveOver, reportsSoon, type HeatmapMode, type LiveStock, type MarkKind, type SectorView } from './model';

/** Everything the Heatmap page knows and does, for the old page and the new one: the choices, the live board, hover, tap and search. */
export function useHeatmapBoard() {
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const { data: holdings } = useHoldings();
  const [mode, setMode] = useState<HeatmapMode>('sp500');
  const [colorBy, setColorBy] = useState<ColorBy>('today');
  const [tf, setTf] = useState<Timeframe>('1D');
  const [sectorFilter, setSectorFilter] = useState<string | null>(null);
  const [spotlightPick, setSpotlight] = useState<MarkKind | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const { prices: livePrices, session: liveSession, connected } = useHeatmapStream();
  const [hover, setHover] = useState<{
    ticker: string;
    x: number;
    y: number;
  } | null>(null);
  const [cardTicker, setCardTicker] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useQuery<HeatmapResponse>({
    queryKey: ['heatmap', mode],
    queryFn: () => fetch(`/api/tools/heatmap?mode=${mode}`).then((r) => r.json()),
    staleTime: 3 * 60_000,
    refetchInterval: false,
  });

  // Open positions only: useHoldings() drops sold (quantity 0) rows.
  const owned = useMemo(() => new Set((holdings ?? []).map((h) => h.symbol.toUpperCase())), [holdings]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setSearchQuery('');
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const session: Session = liveSession !== 'closed' ? liveSession : (data?.session ?? 'closed');
  const overnight = useIsOvernight();

  // Snapshot merged with live prices, grouped by sector, sector move weighted by cap.
  const allSectors = useMemo<SectorView[]>(
    () =>
      (data?.sectors ?? []).map((sector) => {
        const stocks: LiveStock[] = sector.stocks.map((stock) => {
          const live = livePrices.get(stock.ticker);
          const merged: HeatmapStock & { volume?: number } = live
            ? {
                ...stock,
                change: live.changePercent ?? stock.change,
                price: live.price ?? stock.price,
                previousClose: live.previousClose ?? stock.previousClose,
                volume: live.volume,
              }
            : stock;
          return { ...merged, move: moveOver(tf, merged) };
        });
        return { name: sector.name, stocks, change: capWeighted(stocks) };
      }),
    [data?.sectors, livePrices, tf]
  );

  const visibleSectors = useMemo(
    () => (sectorFilter ? allSectors.filter((s) => s.name === sectorFilter) : allSectors),
    [allSectors, sectorFilter]
  );
  const visibleStocks = useMemo(() => visibleSectors.flatMap((s) => s.stocks), [visibleSectors]);
  const today = todayET();
  const marks = (['owned', 'earnings'] as const).filter((kind) =>
    visibleStocks.some((s) => (kind === 'owned' ? owned.has(s.ticker) : reportsSoon(s, today)))
  );
  // A sector with none of the picked stocks would otherwise dim its whole map.
  const spotlight = spotlightPick && marks.includes(spotlightPick) ? spotlightPick : null;
  const byTicker = useMemo(
    () => new Map(allSectors.flatMap((s) => s.stocks.map((x) => [x.ticker, x] as const))),
    [allSectors]
  );

  // Cells navigate with router.push, so nothing prefetches them: a mouse
  // resting on a tile for 150ms warms its stock page.
  const prefetchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleHover = useCallback(
    (ticker: string | null, x: number, y: number) => {
      setHover(ticker ? { ticker, x, y } : null);
      if (prefetchTimer.current) clearTimeout(prefetchTimer.current);
      if (ticker) prefetchTimer.current = setTimeout(() => router.prefetch(slugToAssetPath(ticker)), 150);
    },
    [router]
  );

  const handlePick = useCallback(
    (ticker: string, pointerType: string) => {
      if (pointerType === 'mouse') router.push(slugToAssetPath(ticker));
      else {
        setHover(null);
        setCardTicker(ticker);
      }
    },
    [router]
  );

  const handleSectorSelect = useCallback((name: string) => {
    setSectorFilter((cur) => (cur === name ? null : name));
  }, []);

  const searchTicker = searchQuery.trim();
  const searchMiss = !!searchTicker && byTicker.size > 0 && !byTicker.has(searchTicker);

  const cardStock = cardTicker ? (byTicker.get(cardTicker) ?? null) : null;
  const peers = useMemo(() => {
    if (!cardStock) return { list: [], byIndustry: false };
    const pool = [...byTicker.values()]
      .filter((s) => s.ticker !== cardStock.ticker)
      .sort((a, b) => b.marketCap - a.marketCap);
    // Apple is alone in Consumer Electronics: under two industry peers, show the sector's biggest.
    const industry = cardStock.industry ? pool.filter((s) => s.industry === cardStock.industry) : [];
    if (industry.length >= 2) return { list: industry.slice(0, 6), byIndustry: true };
    return {
      list: pool.filter((s) => s.sector === cardStock.sector).slice(0, 6),
      byIndustry: false,
    };
  }, [cardStock, byTicker]);

  const hoverStock = hover ? byTicker.get(hover.ticker) : undefined;

  return {
    isAuthenticated, mode, setMode, colorBy, setColorBy, tf, setTf, sectorFilter, setSectorFilter,
    searchQuery, setSearchQuery, searchTicker, searchMiss, byTicker,
    data, isLoading, isError, refetch, session, overnight, connected,
    allSectors, visibleSectors, visibleStocks, marks, spotlight, setSpotlight, owned,
    hover, hoverStock, handleHover, handlePick, handleSectorSelect, cardStock, setCardTicker, peers,
  };
}
