'use client';

import { useCallback } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { PriceUpIcon } from '@/components/icons/price-up';
import { PriceDownIcon } from '@/components/icons/price-down';
import { PriceFlatIcon } from '@/components/icons/price-flat';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { TickerPreview } from '@/components/company/TickerPreview';
import { slugToAssetPath } from '@/lib/assets/asset-type';
import { cn } from '@/lib/utils';
import { displayCompanyName } from '@/lib/market-data/company-name';
import { useLivePrice, useLivePricesArrived } from './LivePriceContext';
import type { TickerItem } from '@/lib/discover/discover-config';
import { PriceFlash } from '@/components/ui/price-flash';

interface Props {
  item: TickerItem;
  /** Optional href override — for non-stock symbols like crypto/commodities where slugToAssetPath needs the canonical symbol */
  href?: string;
  /**
   * Show the item's `reason` line instead of the company name. Curated
   * collections earn their place by carrying why the name is on the list —
   * "12.4× forward earnings vs 19.8× typical for Technology" is a reason to
   * click; a company name the reader already knows is not.
   */
  showReason?: boolean;
}

// Pinned to en-US: these are USD prices, and leaving the locale to the runtime
// means a non-US server/browser locale renders "2 957" (space-grouped) instead
// of "2,957" for anything over $1,000 — invisible while every listed price was
// under four digits, but real once a 52-week list surfaces something like AZO.
function formatPrice(p: number): string {
  if (p >= 1000) return p.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (p >= 1) return p.toFixed(2);
  if (p >= 0.01) return p.toFixed(4);
  return p.toFixed(6);
}

function formatPct(p: number): string {
  const sign = p > 0 ? '+' : p < 0 ? '−' : '';
  return `${sign}${Math.abs(p).toFixed(2)}%`;
}

/** Subtle shimmer placeholder used while live prices haven't streamed in yet. */
function PriceSkeleton({ wide = false }: { wide?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-block h-3 rounded-full animate-shimmer',
        wide ? 'w-12' : 'w-8'
      )}
    />
  );
}

export function TickerCard({ item, href, showReason = false }: Props) {
  const live = useLivePrice(item.symbol);
  const pricesArrived = useLivePricesArrived();
  const queryClient = useQueryClient();
  const prefetch = useCallback(() => {
    queryClient.prefetchQuery({
      queryKey: ['stock-snapshot', item.ticker],
      queryFn: () => fetch(`/api/stock/${item.ticker}/snapshot`).then(r => r.json()),
      staleTime: 30_000,
    });
  }, [queryClient, item.ticker]);

  // Live SSE tick wins; fall back to server-hydrated seeds so the card never
  // renders empty (markets closed → no WS ticks; SSE seed not yet delivered).
  const rawPrice = live?.price ?? item.previousClose ?? null;
  const rawChange = live?.changePercent ?? item.changePercent ?? null;
  const price: number | null = rawPrice != null && isFinite(rawPrice) ? rawPrice : null;
  const changePct: number | null = rawChange != null && isFinite(rawChange) ? rawChange : null;

  const direction: 'up' | 'down' | 'flat' =
    changePct == null ? 'flat' : changePct > 0.01 ? 'up' : changePct < -0.01 ? 'down' : 'flat';

  const dirClass =
    direction === 'up'
      ? 'text-emerald-700 dark:text-emerald-400'
      : direction === 'down'
      ? 'text-red-600 dark:text-red-400'
      : 'text-muted-foreground';

  const DirIcon = direction === 'up' ? PriceUpIcon : direction === 'down' ? PriceDownIcon : PriceFlatIcon;

  const name = displayCompanyName(item.name, item.ticker);
  const computedHref = href ?? slugToAssetPath(item.ticker);
  // Stocks and ETFs get the company preview on hover; crypto and commodities route to /asset/ and have no profile.
  const previewed = computedHref.startsWith('/stock/');
  const label = `${name}, ${item.ticker}${changePct != null ? `, ${formatPct(changePct)}` : ''}`;

  const cardClass = cn(
        // Fluid width: every surface that renders this is now a grid, so the
        // grid owns the sizing. (It used to be pinned to a 168px rail slot.)
        'group flex h-full w-full min-w-0 flex-col justify-between',
        'min-h-[100px] rounded-xl border border-border/50 bg-card/50',
        'p-3 transition-all duration-200',
        'hover:border-border hover:bg-card hover:-translate-y-0.5 hover:shadow-md hover:shadow-black/20',
        'active:scale-[0.97] active:shadow-none active:translate-y-0',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background',
  );

  const body = (
    <>
      {/* Name first, ticker under it: beginners know "Johnson & Johnson", not
          JNJ. A ticker with no known name shows once, not twice. */}
      <div className="flex items-start gap-2 min-w-0">
        <CompanyLogo
          name={item.name}
          ticker={item.ticker}
          logoUrl={item.logoUrl ?? null}
          size={28}
          className="shrink-0"
        />
        <div className="min-w-0">
          {/* clamp-ok: a company name, not prose; two lines fit "Johnson & Johnson", full name in title */}
          <div className="line-clamp-2 break-words text-sm font-semibold leading-tight text-foreground" title={previewed ? undefined : item.name}>
            {name}
          </div>
          {name !== item.ticker && (
            <div className="mt-0.5 font-mono text-xs leading-tight text-muted-foreground">{item.ticker}</div>
          )}
        </div>
      </div>

      {showReason && item.reason && (
        <div className="text-xs leading-snug text-muted-foreground line-clamp-2" title={item.reason}>
          {item.reason}
        </div>
      )}

      <div className="flex items-baseline justify-between gap-1.5">
        {price != null ? (
          <span className="font-mono text-sm font-semibold tabular-nums text-foreground/90">
            {/* live?.price, not price: the switch from last close to the first tick doesn't flash. */}
            <PriceFlash value={live?.price}>{formatPrice(price)}</PriceFlash>
          </span>
        ) : pricesArrived ? (
          <span className="font-mono text-sm text-muted-foreground">—</span>
        ) : (
          <PriceSkeleton wide />
        )}

        {changePct != null ? (
          <span
            className={cn(
              'inline-flex items-center gap-0.5 font-mono text-xs font-semibold tabular-nums',
              dirClass,
            )}
          >
            <DirIcon className="h-3 w-3" strokeWidth={2.5} aria-hidden />
            {formatPct(changePct)}
          </span>
        ) : pricesArrived ? null : (
          <PriceSkeleton />
        )}
      </div>
    </>
  );

  // Discover is where people meet stocks they don't know yet, so a stock card
  // previews the company on hover (TickerPreview). Crypto and commodities route to
  // /asset/ pages and have no company profile to show.
  if (previewed) {
    return (
      <TickerPreview ticker={item.ticker} card aria-label={label} onPointerEnter={prefetch} className={cardClass}>
        {body}
      </TickerPreview>
    );
  }
  return (
    <Link href={computedHref} aria-label={label} onMouseEnter={prefetch} className={cardClass}>
      {body}
    </Link>
  );
}
