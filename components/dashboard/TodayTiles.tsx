'use client';

import Link from 'next/link';
import { useMemo, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRightIcon } from '@/components/icons/arrow';
import { AiPaywallDialog } from '@/components/billing/AiPaywallDialog';
import { AskBullChips } from '@/components/dashboard/AskBullChips';
import { HomeSection, homePanel } from '@/components/dashboard/HomeSection';
import { MoverRow, useInlineWhy } from '@/components/dashboard/MoverRow';
import { StockMark } from '@/components/company/StockMark';
import { glyph, toneClass } from '@/components/holdings-next/format';
import { useEntitlements } from '@/hooks/use-entitlements';
import { useWhyTodayGate } from '@/hooks/use-why-today-gate';
import { useHomePortfolio, type HomeMover } from '@/hooks/use-home-portfolio';
import { isLastSession } from '@/hooks/use-trading-session';
import { direction } from '@/lib/holdings/day-move';
import { trackEvent } from '@/lib/analytics/track';
import { cn } from '@/lib/utils';

/** Two rows on a laptop. The rest open on a tap. */
const FOLDED = 12;

/**
 * "Your stocks today": every stock the person owns or watches as a tile,
 * best to worst, tinted by how far it moved. A tap opens that stock's row
 * under the grid (the same row and inline "why" as the old Home's movers);
 * the biggest move is open to begin with.
 */
export function TodayTiles() {
  const { t } = useTranslation('discover');
  const home = useHomePortfolio();
  const whyFor = useInlineWhy(home.movers);
  const { requestWhyToday, paywallOpen, setPaywallOpen, paywallQuota } = useWhyTodayGate();
  const canWhy = useEntitlements().can('why_today');
  const [picked, setPicked] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  const tiles = useMemo((): HomeMover[] => {
    const quotes = home.quotes ?? {};
    return home.symbols
      .filter((s) => quotes[s] && Number.isFinite(quotes[s].changePercent))
      .map((s) => ({ symbol: s, ...home.meta.get(s)!, ...quotes[s] }))
      .sort((a, b) => b.changePercent - a.changePercent);
  }, [home.quotes, home.symbols, home.meta]);

  const last = isLastSession(home.session);
  const title = t(last ? 'homeNextTilesTitleLast' : 'homeNextTilesTitle');
  const aside = (
    <Link
      href={home.hasHoldings ? '/holdings' : '/watchlist'}
      className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
    >
      {home.hasHoldings ? t('homePortfolioLink') : t('homeWatchlistLink')}
      <ArrowRightIcon className="h-3.5 w-3.5" aria-hidden />
    </Link>
  );

  if (home.isLoading) {
    return (
      <HomeSection title={title}>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6" aria-hidden>
          {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-[84px] animate-shimmer rounded-xl" />)}
        </div>
      </HomeSection>
    );
  }
  if (home.pricesFailed || tiles.length === 0) {
    return (
      <HomeSection title={title} aside={aside}>
        <p className={cn(homePanel, 'px-5 py-6 text-sm text-muted-foreground')}>
          {t(home.pricesFailed ? 'homePricesFailed' : 'homeMoversEmpty')}
        </p>
      </HomeSection>
    );
  }

  const openSymbol = picked ?? home.movers[0]?.symbol;
  const open = tiles.find((m) => m.symbol === openSymbol) ?? tiles[0];
  const folded = tiles.slice(0, FOLDED);
  // The open tile stays on screen when the grid folds, in its sorted place.
  const shown = all ? tiles : folded.includes(open) ? folded : tiles.filter((m, i) => i < FOLDED - 1 || m === open);

  return (
    <HomeSection title={title} description={t('homeNextTilesHint')} aside={aside}>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {shown.map((m) => {
          const dir = direction(m.changePercent);
          // Paler near zero, strongest at a 4% day: the colour says how far, the arrow says which way.
          // 13% at most keeps the loss figure above 4.5:1 on its own tile in Paper.
          const tint = Math.round(4 + Math.min(Math.abs(m.changePercent) / 4, 1) * 9);
          const bg = dir === 'flat' ? 'var(--card)' : `color-mix(in oklab, var(${dir === 'up' ? '--gain' : '--loss'}) ${tint}%, var(--card))`;
          const pct = `${Math.abs(m.changePercent).toFixed(2)}%`;
          const move = dir === 'flat' ? t('homeNextTileFlat') : t(dir === 'up' ? 'homeNextTileUp' : 'homeNextTileDown', { pct });
          return (
            <li key={m.symbol}>
              <button
                type="button"
                aria-pressed={m === open}
                aria-label={t(m.held ? 'homeNextTileLabelOwned' : 'homeNextTileLabel', { symbol: m.symbol, move })}
                onClick={() => {
                  setPicked(m.symbol);
                  trackEvent('home_tile_opened', { ticker: m.symbol });
                }}
                style={{ background: bg } as CSSProperties}
                className={cn(
                  'flex h-[84px] w-full flex-col justify-between rounded-xl p-3 text-left ring-1 ring-inset ring-border transition-shadow',
                  'hover:ring-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  m === open && 'ring-2 ring-foreground hover:ring-foreground',
                )}
              >
                <span className="flex items-center gap-1.5">
                  <span className="font-mono text-sm font-semibold text-foreground">{m.symbol}</span>
                  {m.held && <StockMark kind="owned" size={14} />}
                </span>
                <span className={cn('font-mono text-sm font-medium tabular-nums', toneClass(dir))}>
                  {dir !== 'flat' && <span aria-hidden className="mr-1 text-[0.7em]">{glyph(dir)}</span>}
                  {pct}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {tiles.length > FOLDED && (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          aria-expanded={all}
          className="mt-2 min-h-11 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:min-h-0 sm:py-1"
        >
          {all ? t('homeNextShowFewer') : t('homeNextShowAll', { count: tiles.length })}
        </button>
      )}

      <ul className={cn(homePanel, 'mt-3 py-1.5')} aria-live="polite">
        <MoverRow
          key={open.symbol}
          mover={open}
          why={whyFor(open.symbol)}
          onWhy={() => {
            trackEvent('home_why_clicked', { ticker: open.symbol, pro: canWhy });
            requestWhyToday({ ticker: open.symbol, price: open.price, change: open.change, changePct: open.changePercent });
          }}
        />
      </ul>

      <AskBullChips movers={home.movers} heldSymbols={home.holdings.map((h) => h.symbol)} />
      <AiPaywallDialog
        open={paywallOpen}
        onOpenChange={setPaywallOpen}
        featureName={t('whyTodayWidgetFeatureName')}
        preview="Why Today"
        quota={paywallQuota}
      />
    </HomeSection>
  );
}
