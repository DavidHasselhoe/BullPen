'use client';

import { useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { AlertDialog } from '@/components/alerts/AlertDialog';
import { AiPaywallDialog } from '@/components/billing/AiPaywallDialog';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { outlineButton } from '@/components/holdings-next/PositionRow';
import { glyph, signedPct, toneClass } from '@/components/holdings-next/format';
import { textLink } from '@/components/holdings-next/UpCard';
import { CloseIcon } from '@/components/icons/close';
import { PriceAlertIcon } from '@/components/icons/price-alert';
import { PriceTargetIcon } from '@/components/icons/price-target';
import { ClampedText } from '@/components/ui/ClampedText';
import { Sparkline } from '@/components/viz/Sparkline';
import { StockPlanDialog, formatQuotePrice } from '@/components/watchlist/StockPlan';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import type { EnhancedDataMap } from '@/hooks/use-watchlist-enhanced';
import { useWhyTodayGate } from '@/hooks/use-why-today-gate';
import { WHY_TODAY_MIN_MOVE, whyBullets } from '@/lib/ai/why-today-shared';
import { trackEvent } from '@/lib/analytics/track';
import { slugToAssetPath } from '@/lib/assets/asset-type';
import { direction } from '@/lib/holdings/day-move';
import { boxTint } from '@/lib/holdings/map-boxes';
import { cn } from '@/lib/utils';
import { useListWhy, type Named, type Quote } from './ListOpening';

type Q = Quote & { stale?: boolean };

interface Props {
  items: (Named & { company_name: string })[];
  quotes: Record<string, Q | null | undefined>;
  seed: Record<string, Quote> | undefined;
  enhanced: EnhancedDataMap | undefined;
  sinceAdded: Record<string, number | null>;
  buyBelow: (symbol: string) => number | null;
  sparklines: Record<string, number[]> | undefined;
  previousSession: string[] | undefined;
  onRemove: (symbol: string) => void;
}

/** A tile's tint: the Holdings map's scale (6% to 36%, full at a 4% move), so a move looks the same on both pages. */
const tint = (pct: number) => {
  const d = direction(pct);
  if (d === 'flat') return 'var(--card)';
  return `color-mix(in oklab, var(${d === 'up' ? '--gain' : '--loss'}) ${boxTint(pct)}%, var(--card))`;
};
/** The map's text colours on a tint: the signal mixed toward ink, so it stays readable at 36% in Night. */
const TILE_TONE = { up: 'hn-box-up', down: 'hn-box-down', flat: 'hn-box-flat' } as const;

/** "1.9% above your $140", or "At or below your buy price of $140". */
export function buyLine(t: (k: string, o?: Record<string, unknown>) => string, price: number | undefined, buy: number | null, fmt: (p: number) => string) {
  if (buy == null || price == null) return null;
  return price <= buy ? t('planCardReached', { price: fmt(buy) }) : t('wlNextAboveBuy', { pct: ((price / buy - 1) * 100).toFixed(1), price: fmt(buy) });
}

/**
 * The list as tiles tinted by today's move. Tapping one opens its row below:
 * why it moved, the buy price, earnings and health, and what can be done with it.
 */
export function StockTiles({ items, quotes, seed, enhanced, sinceAdded, buyBelow, sparklines, previousSession, onRemove }: Props) {
  const { t } = useTranslation('watchlist');
  const locale = useIntlLocale();
  const { whyFor } = useListWhy(items, seed);
  const { requestWhyToday, paywallOpen, setPaywallOpen, paywallQuota } = useWhyTodayGate();
  // Opens on the biggest mover. A pick that leaves the list falls back to it.
  const biggest = [...items].sort((a, b) => Math.abs(quotes[b.symbol]?.changePercent ?? 0) - Math.abs(quotes[a.symbol]?.changePercent ?? 0))[0];
  const [chosen, setChosen] = useState<string | null>(null);
  const open = items.find((i) => i.symbol === chosen) ?? biggest;

  const choose = (symbol: string) => {
    setChosen(symbol);
    // On a phone the row is below every tile: bring it up.
    requestAnimationFrame(() => document.getElementById('wl-open-row')?.scrollIntoView({
      block: 'nearest',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    }));
  };

  if (!open) return null;
  const q = quotes[open.symbol];
  const e = enhanced?.[open.symbol];
  const fmt = (p: number) => formatQuotePrice(p, open.symbol, locale);
  const why = whyFor(open.symbol);
  const whyText = why && why !== 'loading' && why.status === 'ready' ? whyBullets(why.text).join(' ') : null;
  const writing = why === 'loading' || (why != null && why.status === 'pending');
  const big = q && Math.abs(q.changePercent) >= WHY_TODAY_MIN_MOVE;
  const since = sinceAdded[open.symbol];
  const buy = buyLine(t, q?.price, buyBelow(open.symbol), fmt);
  const days = e?.daysToEarnings;
  const facts = [
    buy,
    days != null && days <= 14 ? (days === 0 ? t('watchlistEarningsToday') : t('wlNextEarningsIn', { count: days })) : null,
    e?.healthScore ? t('wlNextHealth', { grade: e.healthScore.grade, label: e.healthScore.label }) : null,
  ].filter(Boolean);
  const spark = sparklines?.[open.symbol];
  const qDir = direction(q?.changePercent ?? 0);

  return (
    <div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-2.5 lg:grid-cols-4">
        {items.map((i) => {
          const iq = quotes[i.symbol];
          const d = direction(iq?.changePercent ?? 0);
          const on = i.symbol === open.symbol;
          return (
            <button
              key={i.symbol}
              type="button"
              aria-pressed={on}
              aria-controls="wl-open-row"
              onClick={() => choose(i.symbol)}
              title={i.name}
              className={cn(
                'flex min-h-24 flex-col justify-between rounded-[14px] border p-3 text-left transition-[border-color,transform] duration-150 active:scale-[0.98] sm:p-3.5',
                on ? 'border-foreground' : 'border-border hover:border-muted-foreground',
                iq?.stale && 'opacity-60',
              )}
              style={{ background: iq ? tint(iq.changePercent) : 'var(--card)' } as CSSProperties}
            >
              <span className="flex items-baseline justify-between gap-2">
                <span className="font-mono text-[13px] font-semibold text-foreground">{i.symbol}</span>
                <span className="font-mono text-xs tabular-nums text-(--body)">{iq ? formatQuotePrice(iq.price, i.symbol, locale) : ''}</span>
              </span>
              <span className={cn('font-(family-name:--font-display) text-[22px] leading-none tabular-nums sm:text-2xl', TILE_TONE[d])}>
                {/* Read as "+4.12%": the drawn arrow and unsigned number are for the eye. */}
                {iq ? <span aria-hidden>{d !== 'flat' && <span className="mr-1 align-[0.14em] text-[0.6em]">{glyph(d)}</span>}{Math.abs(iq.changePercent).toFixed(2)}%</span> : '-'}
                {iq && <span className="sr-only">{signedPct(iq.changePercent)}</span>}
              </span>
            </button>
          );
        })}
      </div>

      <section id="wl-open-row" aria-label={open.name} className="mt-4 grid scroll-mt-24 gap-4 border-t border-border pt-5 md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="flex min-w-0 gap-3.5">
          <CompanyLogo ticker={open.symbol} name={open.company_name} logoUrl={open.logoUrl} size={40} />
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-baseline gap-x-2 text-[15px]">
              <Link href={slugToAssetPath(open.symbol)} className="font-semibold text-foreground hover:underline">{open.name}</Link>
              {q && <span className="font-mono text-sm tabular-nums text-muted-foreground">{fmt(q.price)}</span>}
              {q && (
                <span className={cn('text-sm tabular-nums', toneClass(qDir))}>
                  {qDir !== 'flat' && <span aria-hidden className="mr-0.5 text-[0.75em]">{glyph(qDir)}</span>}
                  {signedPct(q.changePercent)}
                </span>
              )}
              {since != null && <span className="text-xs text-muted-foreground">{t('wlNextSinceAdded', { pct: signedPct(since) })}</span>}
            </p>
            {whyText ? (
              <ClampedText lines={3} className="mt-1.5 max-w-[62ch]" textClassName="text-pretty font-(family-name:--font-display) text-[17px] leading-[1.45] text-foreground">
                {whyText}
              </ClampedText>
            ) : writing ? (
              <p className="mt-1.5 text-sm text-muted-foreground">{t('wlNextWhyWriting')}</p>
            ) : big ? (
              <button
                type="button"
                onClick={() => {
                  trackEvent('watchlist_why_clicked', { ticker: open.symbol, from: 'tile' });
                  requestWhyToday({ ticker: open.symbol, price: q!.price, change: q!.change, changePct: q!.changePercent });
                }}
                className={cn(textLink, 'mt-1.5 inline-block')}
              >
                {t('wlNextWhyMoved', { ticker: open.symbol })}
              </button>
            ) : (
              <p className="mt-1.5 text-sm text-(--body)">{t('wlNextQuietDay', { pct: WHY_TODAY_MIN_MOVE })}</p>
            )}
            {facts.length > 0 && <p className="mt-2 text-xs text-muted-foreground">{facts.join(' · ')}</p>}
            {spark && spark.length > 1 && (
              <Sparkline
                data={spark}
                direction={qDir === 'flat' ? undefined : qDir}
                baseline={previousSession?.includes(open.symbol) && q ? q.price - q.change : undefined}
                area
                className="mt-3 h-10 w-full max-w-[360px]"
                ariaLabel={previousSession?.includes(open.symbol)
                  ? t('watchlistSparklineSinceLastOpenAriaLabel', { symbol: open.symbol })
                  : t('watchlistSparklineAriaLabel', { symbol: open.symbol })}
              />
            )}
          </div>
        </div>
        <div className="flex flex-wrap content-start items-start gap-2 md:justify-end">
          <StockPlanDialog
            symbol={open.symbol}
            companyName={open.company_name}
            price={q?.price ?? null}
            week52Low={e?.week52Low ?? null}
            week52High={e?.week52High ?? null}
            thesisText={e?.thesisText ?? null}
            thesisSentiment={e?.thesisSentiment ?? null}
            trigger={<button type="button" className={cn(outlineButton, 'pointer-coarse:h-11')}><PriceTargetIcon className="h-3.5 w-3.5" aria-hidden />{t('wlNextPlan')}</button>}
          />
          <AlertDialog
            symbol={open.symbol}
            companyName={open.company_name}
            trigger={
              <button type="button" aria-label={t('watchlistAlertsAriaLabel', { symbol: open.symbol })} title={t('watchlistAlertsTitle', { symbol: open.symbol })} className={cn(outlineButton, 'w-9 px-0 pointer-coarse:h-11 pointer-coarse:w-11')}>
                <PriceAlertIcon className="h-3.5 w-3.5" aria-hidden />
              </button>
            }
          />
          <Link href={slugToAssetPath(open.symbol)} className={cn(outlineButton, 'pointer-coarse:h-11')}>{t('wlNextOpen', { ticker: open.symbol })}</Link>
          <button
            type="button"
            onClick={() => { setChosen(null); onRemove(open.symbol); }}
            aria-label={t('watchlistRemoveFromWatchlistAriaLabel', { symbol: open.symbol })}
            title={t('watchlistRemoveFromWatchlistAriaLabel', { symbol: open.symbol })}
            className={cn(outlineButton, 'w-9 px-0 hover:border-destructive hover:text-destructive pointer-coarse:h-11 pointer-coarse:w-11')}
          >
            <CloseIcon className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      </section>
      <AiPaywallDialog open={paywallOpen} onOpenChange={setPaywallOpen} featureName="Why Today" preview="Why Today" quota={paywallQuota} />
    </div>
  );
}
