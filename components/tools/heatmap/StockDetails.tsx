'use client';

import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { StockMark } from '@/components/company/StockMark';
import { PriceUpIcon } from '@/components/icons/price-up';
import { PriceDownIcon } from '@/components/icons/price-down';
import { slugToAssetPath } from '@/lib/assets/asset-type';
import type { ColorBy, Timeframe } from '@/lib/heatmap/layout';
import type { Session } from '@/app/api/market/heatmap/stream/route';
import { cn } from '@/lib/utils';
import { fmtDay, fmtSignedPct, fmtSignedUsd, fmtUsd, fmtVolume, metricSentence, sessionLabel, type LiveStock } from './model';

// ─── Floating tooltip (mouse) ─────────────────────────────────────────────────

export function FloatingTooltip({
  stock,
  x,
  y,
  session,
  colorBy,
  tf,
  owned,
}: {
  stock: LiveStock;
  x: number;
  y: number;
  session: Session;
  colorBy: ColorBy;
  tf: Timeframe;
  owned: boolean;
}) {
  const { t, i18n } = useTranslation('tools');
  const extended = sessionLabel(session, t);
  const absChange = stock.previousClose != null && stock.previousClose > 0 ? stock.price - stock.previousClose : null;
  const metric = metricSentence(colorBy, stock, t, tf);
  // Flip to the cursor's left near the right edge so the card never runs off screen.
  const flip = typeof window !== 'undefined' && x > window.innerWidth - 260;

  return (
    <div
      className="pointer-events-none fixed z-50 w-[240px] rounded-xl border border-border/60 bg-background/95 p-3 shadow-2xl backdrop-blur-md"
      style={{ left: flip ? x - 256 : x + 16, top: y - 8 }}
    >
      <div className="flex items-center gap-2">
        <CompanyLogo name={stock.name} ticker={stock.ticker} logoUrl={stock.logoUrl ?? null} size={24} decorative />
        <p className="text-sm font-bold text-foreground">{stock.ticker}</p>
        {extended && (
          <span className="rounded-full border border-amber-500/20 bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-500">
            {extended}
          </span>
        )}
      </div>
      {stock.name && stock.name !== stock.ticker && (
        // clamp-ok: company name is a short label, the stock page has it in full
        <p className="mt-1 truncate text-xs text-muted-foreground">{stock.name}</p>
      )}
      <div className="mt-2 space-y-1 text-xs">
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">{t('heatmapTooltipPrice', 'Price')}</span>
          <span className="font-mono font-semibold tabular-nums">{fmtUsd(stock.price)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">{t('heatmapTooltipChange', 'Change')}</span>
          <span
            className={cn(
              'font-mono font-semibold tabular-nums',
              stock.change >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
            )}
          >
            {fmtSignedPct(stock.change)}
            {absChange != null && (
              <span className="ml-1 font-normal text-muted-foreground">({fmtSignedUsd(absChange)})</span>
            )}
          </span>
        </div>
        {stock.previousClose != null && stock.previousClose > 0 && (
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">{t('heatmapTooltipPrevClose', 'Prev Close')}</span>
            <span className="font-mono tabular-nums">{fmtUsd(stock.previousClose)}</span>
          </div>
        )}
        {stock.volume != null && stock.volume > 0 && (
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">{t('heatmapTooltipVolume', 'Volume')}</span>
            <span className="font-mono tabular-nums">{fmtVolume(stock.volume)}</span>
          </div>
        )}
      </div>
      {(metric || stock.earningsDate || owned) && (
        <div className="mt-2 space-y-1 border-t border-border/50 pt-2 text-xs text-foreground">
          {metric && <p>{metric}</p>}
          {stock.earningsDate && (
            <p className="flex items-center gap-1.5">
              <StockMark kind="earnings" size={14} />
              {t('heatmapEarningsOn', 'Reports earnings {{date}}', {
                date: fmtDay(stock.earningsDate, i18n.language),
              })}
            </p>
          )}
          {owned && (
            <p className="flex items-center gap-1.5">
              <StockMark kind="owned" size={14} />
              {t('heatmapYouOwnThis', 'You own this stock')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Phone card ───────────────────────────────────────────────────────────────
// A tap on a touch screen opens this instead of leaving the map: on a phone
// there is no hover, so jumping straight to the stock page made the map
// impossible to browse.

export function StockCard({
  stock,
  peers,
  colorBy,
  tf,
  owned,
  onPeer,
  onClose,
}: {
  stock: LiveStock | null;
  peers: { list: LiveStock[]; byIndustry: boolean };
  colorBy: ColorBy;
  tf: Timeframe;
  owned: boolean;
  onPeer: (ticker: string) => void;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation('tools');
  const absChange = stock?.previousClose != null && stock.previousClose > 0 ? stock.price - stock.previousClose : null;
  const metric = stock ? metricSentence(colorBy, stock, t, tf) : null;

  return (
    <Sheet open={!!stock} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="bottom"
        // Opened by a tap: focus the card itself, not the first peer chip,
        // which drew a focus ring nobody asked for. Tab still reaches the chips.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
        className="max-h-[85dvh] focus:outline-none overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5"
      >
        {stock && (
          <>
            <SheetHeader className="flex-row items-center gap-3 p-0 pr-10 text-left">
              <CompanyLogo
                name={stock.name}
                ticker={stock.ticker}
                logoUrl={stock.logoUrl ?? null}
                size={40}
                decorative
              />
              <div className="min-w-0">
                <SheetTitle className="text-base leading-snug">{stock.name}</SheetTitle>
                <SheetDescription className="text-xs">
                  <span className="font-mono">{stock.ticker}</span>
                  {stock.industry ? ` · ${stock.industry}` : ''}
                </SheetDescription>
              </div>
            </SheetHeader>

            <div className="mt-4 flex items-baseline gap-3">
              <span className="font-mono text-2xl font-semibold tabular-nums">{fmtUsd(stock.price)}</span>
              <span
                className={cn(
                  'flex items-center gap-1 font-mono text-sm font-semibold tabular-nums',
                  stock.change >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                )}
              >
                {stock.change >= 0 ? (
                  <PriceUpIcon className="h-3.5 w-3.5" aria-hidden />
                ) : (
                  <PriceDownIcon className="h-3.5 w-3.5" aria-hidden />
                )}
                {fmtSignedPct(stock.change)}
                {absChange != null && (
                  <span className="ml-1 font-normal text-muted-foreground">({fmtSignedUsd(absChange)})</span>
                )}
              </span>
            </div>

            {(metric || stock.earningsDate || owned) && (
              <div className="mt-3 space-y-1.5 text-sm">
                {metric && <p>{metric}</p>}
                {stock.earningsDate && (
                  <p className="flex items-center gap-1.5">
                    <StockMark kind="earnings" size={16} />
                    {t('heatmapEarningsOn', 'Reports earnings {{date}}', {
                      date: fmtDay(stock.earningsDate, i18n.language),
                    })}
                  </p>
                )}
                {owned && (
                  <p className="flex items-center gap-1.5">
                    <StockMark kind="owned" size={16} />
                    {t('heatmapYouOwnThis', 'You own this stock')}
                  </p>
                )}
              </div>
            )}

            {peers.list.length > 0 && (
              <div className="mt-5">
                <p className="mb-2 text-xs font-medium text-muted-foreground">
                  {peers.byIndustry && stock.industry
                    ? t('heatmapPeersIn', 'Others in {{industry}}', {
                        industry: stock.industry,
                      })
                    : t('heatmapPeersSector', 'Others in {{sector}}', {
                        sector: stock.sector,
                      })}
                </p>
                <div className="flex flex-wrap gap-2">
                  {peers.list.map((p) => (
                    <button
                      key={p.ticker}
                      type="button"
                      onClick={() => onPeer(p.ticker)}
                      className="flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 text-sm transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <CompanyLogo name={p.name} ticker={p.ticker} logoUrl={p.logoUrl ?? null} size={20} decorative />
                      <span className="font-mono font-semibold">{p.ticker}</span>
                      <span
                        className={cn(
                          'font-mono text-xs tabular-nums',
                          p.change >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                        )}
                      >
                        {fmtSignedPct(p.change)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <Button asChild className="mt-5 h-11 w-full">
              <Link href={slugToAssetPath(stock.ticker)}>
                {t('heatmapOpenStock', 'Open {{ticker}}', {
                  ticker: stock.ticker,
                })}
              </Link>
            </Button>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
