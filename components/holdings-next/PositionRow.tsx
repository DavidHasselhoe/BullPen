'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { AlertDialog } from '@/components/alerts/AlertDialog';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import type { HoldingWithPrice } from '@/components/holdings/types';
import { BoughtIcon } from '@/components/icons/bought';
import { EditIcon } from '@/components/icons/edit';
import { LinkOutIcon } from '@/components/icons/link-out';
import { MoreIcon } from '@/components/icons/more';
import { SoldIcon } from '@/components/icons/sold';
import { TrashIcon } from '@/components/icons/trash';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { slugToAssetPath } from '@/lib/assets/asset-type';
import type { CurrencyCode } from '@/lib/currency/currency-conversion';
import { direction, type Direction } from '@/lib/holdings/day-move';
import { cn } from '@/lib/utils';
import { glyph, holdingName, listingPrice, money, positionDayChange, shareCount, signedMoney, signedPct, toneClass } from './format';

export const outlineButton =
  'hn-hit inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-border px-3.5 text-[13px] font-medium text-foreground transition-[border-color,transform] duration-150 hover:border-muted-foreground active:scale-[0.97]';
export const solidButton =
  'hn-hit inline-flex h-9 items-center justify-center whitespace-nowrap rounded-lg bg-primary px-3.5 text-[13px] font-medium text-primary-foreground transition-[background-color,transform] duration-150 hover:bg-primary/90 active:scale-[0.97]';
export const menuPanel = 'min-w-[200px] rounded-xl p-1.5 shadow-[0_12px_32px_-12px_oklch(0_0_0/0.25)]';

/** Every line of the table: its own two columns on phones, the table's shared columns from lg. */
export const rowGrid = 'grid grid-cols-[minmax(0,1fr)_auto] items-center max-lg:gap-x-3 px-1 lg:col-span-full lg:grid-cols-subgrid lg:px-3';
export const rowGroup = 'border-t border-(--border-subtle) lg:col-span-full lg:grid lg:grid-cols-subgrid';

const figure = 'font-mono tabular-nums whitespace-nowrap';
const dash = <span className="text-muted-foreground">-</span>;

/** Tints the row for 0.7s when its price changes. The page sends new prices at most every 3 seconds. */
function useTickTint(price: number | undefined) {
  const ref = useRef<HTMLDivElement>(null);
  const prev = useRef(price);
  useEffect(() => {
    const before = prev.current;
    prev.current = price;
    if (before === undefined || price === undefined || price === before) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const tint = `color-mix(in oklab, var(${price > before ? '--gain' : '--loss'}) 10%, transparent)`;
    ref.current?.animate([{ backgroundColor: tint }, { backgroundColor: tint, offset: 0.4 }, {}], { duration: 700, easing: 'ease-out' });
  }, [price]);
  return ref;
}

/** The last 30 daily closes. Coloured by that stretch's own move, so a stock up today can still draw red. */
function Spark({ symbol, closes, className }: { symbol: string; closes: number[] | undefined; className: string }) {
  const { t } = useTranslation('holdings');
  if (!closes || closes.length < 2 || !closes[0]) return null;
  const min = Math.min(...closes), span = Math.max(...closes) - min || 1;
  const pct = (closes[closes.length - 1] / closes[0] - 1) * 100;
  const d = closes.map((c, i) => `${i ? 'L' : 'M'}${((i / (closes.length - 1)) * 100).toFixed(1)} ${(3 + (1 - (c - min) / span) * 26).toFixed(1)}`).join('');
  return (
    <svg role="img" aria-label={t(`nextSpark_${direction(pct, 1)}`, { symbol, pct: Math.abs(pct).toFixed(1) })} viewBox="0 0 100 32" preserveAspectRatio="none" className={cn('overflow-visible', className)}>
      <path d={d} fill="none" stroke={pct >= 0 ? 'var(--gain)' : 'var(--loss)'} strokeWidth={1.4} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export interface RowActions {
  onBuy: () => void;
  onSell: () => void;
  onEdit: () => void;
  onRemove: () => void;
}

interface Props extends RowActions {
  h: HoldingWithPrice;
  currency: CurrencyCode;
  round: boolean;
  detailed: boolean;
  loading: boolean;
  lastSession: boolean;
  /** The largest share in the table: its bar is full width. */
  maxShare: number;
  closes: number[] | undefined;
  open: boolean;
  onToggle: () => void;
}

export function PositionRow({ h, currency, round, detailed, loading, lastSession, maxShare, closes, open, onToggle, ...actions }: Props) {
  const { t } = useTranslation('holdings');
  const locale = useIntlLocale();
  const row = useTickTint(h.currentPriceNative);
  const panelId = `holding-${h.id}`;
  const day = positionDayChange(h);
  const foreign = h.trading_currency && h.trading_currency !== 'USD' ? h.trading_currency : null;
  const stale = h.isPriceStale ? t('nextRowOldPrice') : undefined;

  const dayDir = direction(h.dayChangePercent ?? 0, round ? 1 : 2);
  // An old price is grey, not a faded red or green: faded text is too hard to read.
  const dayTone = stale ? 'text-muted-foreground' : toneClass(dayDir);
  const dayPct = h.dayChangePercent === undefined ? null : <><Arrow dir={dayDir} />{signedPct(h.dayChangePercent, round)}</>;
  const value = h.marketValue === undefined ? dash : money(h.marketValue, currency, round);
  const gainDir = direction(h.unrealizedPL ?? 0, round ? 0 : 2);
  const gain = h.unrealizedPL === undefined ? null : <><Arrow dir={gainDir} />{signedMoney(h.unrealizedPL, currency, round)}</>;
  const share = h.allocation === undefined ? null : `${h.allocation.toFixed(round ? 0 : 1)}%`;

  return (
    <div role="rowgroup" className={rowGroup}>
      {/* A click anywhere opens the row. The name is the real button: its click bubbles up to here. */}
      <div ref={row} role="row" onClick={onToggle} className={cn(rowGrid, 'cursor-pointer rounded-xl py-3 transition-colors duration-150 hover:bg-muted lg:my-0.5 lg:py-2.5')}>
        <div role="cell" className="min-w-0">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? panelId : undefined}
            className="flex w-full min-w-0 items-center gap-3 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring lg:gap-3.5"
          >
            <CompanyLogo name={h.company_name} ticker={h.symbol} logoUrl={h.logoUrl || null} size={40} className="max-sm:size-9! max-sm:min-h-9! max-sm:min-w-9!" decorative />
            <span className="min-w-0">
              <span className="flex items-center gap-1.5">
                <span className="whitespace-nowrap font-mono text-sm font-semibold">{h.symbol}</span>
                {foreign && <Tag title={t('nextRowListed', { code: foreign, currency })}>{foreign}</Tag>}
                {h.source === 'snaptrade' && <Tag>{t('holdingsTableSynced')}</Tag>}
                {/* clamp-ok: a company name beside its ticker; opening the row links to the full page. */}
                <span className="truncate text-[13px] text-muted-foreground lg:hidden">{holdingName(h)}</span>
              </span>
              {/* clamp-ok: a company name is a short label; the full name is on hover. */}
              <span className="block truncate text-[13px] text-muted-foreground max-lg:hidden" title={h.company_name ?? undefined}>{holdingName(h)}</span>
              <span className={cn(figure, 'mt-0.5 block text-sm lg:hidden')}>{loading ? <Skeleton className="h-5 w-20" /> : value}</span>
            </span>
          </button>
        </div>

        {detailed && (
          <>
            <Cell className="text-[13px]">{h.quantity == null ? dash : shareCount(h.quantity)}</Cell>
            <Cell className="text-[13px]">{h.avg_price == null ? dash : listingPrice(h.avg_price, h.trading_currency, round)}</Cell>
            <Cell loading={loading} title={stale}>
              {h.currentPriceNative === undefined ? dash : <span className="block text-[13px]">{listingPrice(h.currentPriceNative, h.trading_currency, round)}</span>}
              {dayPct && <span className={cn('block text-xs', dayTone)}>{dayPct}</span>}
            </Cell>
          </>
        )}
        <Cell loading={loading} className="text-sm font-medium">{value}</Cell>
        {/* Phones always show today's move; the detailed table has it under the price instead. */}
        <div role="cell" title={stale} className={cn(figure, 'text-right', dayTone, detailed && 'lg:hidden')}>
          {loading ? <TwoLines /> : dayPct ? (
            <>
              <span className="block text-sm font-medium">{dayPct}</span>
              {day !== undefined && <span className="block text-xs max-lg:mt-0.5">{signedMoney(day, currency, round)}</span>}
            </>
          ) : dash}
        </div>
        <Cell loading={loading} className={toneClass(gainDir)}>
          {gain ? (
            <>
              <span className="block text-sm font-medium">{gain}</span>
              {h.unrealizedPLPercent !== undefined && <span className="block text-xs">{signedPct(h.unrealizedPLPercent, round)}</span>}
            </>
          ) : dash}
        </Cell>
        <Cell loading={loading} className="text-xs text-(--body)">
          {share ? (
            <span className="flex items-center justify-end gap-2">
              <span aria-hidden className="h-[3px] w-11 rounded-full bg-border">
                <span className="block h-full rounded-full bg-foreground" style={{ width: `${((h.allocation ?? 0) / maxShare) * 100}%` }} />
              </span>
              <span className="min-w-[5ch] text-right">{share}</span>
            </span>
          ) : dash}
        </Cell>
        <div role="cell" className="max-lg:hidden"><Spark symbol={h.symbol} closes={closes} className="h-7 w-20" /></div>
        {/* Menus are portals, but their clicks still bubble through React, so this keeps them from opening the row. */}
        <div role="cell" className="-mr-1 text-right max-lg:hidden" onClick={(e) => e.stopPropagation()}><RowMenu h={h} {...actions} /></div>
      </div>

      {open && (
        <div role="row" id={panelId} className="lg:col-span-full">
          <div role="cell" className="hn-pop mb-3 grid grid-cols-2 gap-x-4 gap-y-4 rounded-[14px] bg-muted p-4 lg:mb-4 lg:ml-[66px] lg:mr-3 lg:grid-cols-3 lg:gap-x-6 lg:px-[22px] lg:py-5 xl:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
            <Fact label={t('nextRowYouOwn')} sub={h.avg_price == null ? t('nextRowNoPaid') : t('nextRowPaid', { price: listingPrice(h.avg_price, h.trading_currency, round) })}>
              {h.quantity == null
                ? t('nextRowNotSet')
                : h.asset_type === 'crypto'
                  ? `${shareCount(h.quantity)} ${h.symbol.split('/')[0]}`
                  : t('nextRowShares', { count: h.quantity, n: shareCount(h.quantity) })}
            </Fact>
            <Fact
              label={t('nextRowPriceNow')}
              sub={stale ?? (dayPct && <span className={dayTone}><span className={figure}>{dayPct}</span> {t(lastSession ? 'nextRowDay_last' : 'nextRowDay_today')}</span>)}
            >
              {loading ? <Skeleton className="h-5 w-20" /> : h.currentPriceNative === undefined ? dash : listingPrice(h.currentPriceNative, h.trading_currency, round)}
            </Fact>
            <Fact label={t('nextLedgerGain')} sub={h.date_purchased ? t('nextRowSinceDate', { date: new Date(`${h.date_purchased.slice(0, 10)}T12:00:00Z`).toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) }) : t('nextRowSince')}>
              {loading ? <Skeleton className="h-5 w-24" /> : gain ? <span className={toneClass(gainDir)}>{gain}</span> : dash}
            </Fact>
            <div className="lg:hidden"><Fact label={t('nextRowShareOf')}>{share ?? dash}</Fact></div>
            {closes && (
              <div className="col-span-2 flex items-center justify-between gap-4 lg:hidden">
                <Spark symbol={h.symbol} closes={closes} className="h-[30px] w-[120px]" />
                <span className="text-xs text-muted-foreground">{t('nextRow30')}</span>
              </div>
            )}
            <PanelActions h={h} lastSession={lastSession} {...actions} />
          </div>
        </div>
      )}
    </div>
  );
}

function PanelActions({ h, lastSession, ...actions }: RowActions & { h: HoldingWithPrice; lastSession: boolean }) {
  const { t } = useTranslation('holdings');
  const { open: openBull } = useAIPanel();
  return (
    <div className="col-span-full flex flex-wrap items-center gap-2 xl:col-span-1 xl:self-end">
      <button
        type="button"
        onClick={() => openBull({ query: t(`nextRowAsk_${lastSession ? 'last' : 'today'}`, { symbol: h.symbol }) })}
        className={cn(solidButton, 'hn-ai max-sm:w-full')}
      >
        {t('nextRowWhy')}
      </button>
      {/* A synced holding is bought and sold at the broker, so it can't be changed here. */}
      {h.source === 'manual' && (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger className={cn(outlineButton, 'max-sm:flex-1')}>{t('nextRowTrade')}</DropdownMenuTrigger>
          <DropdownMenuContent align="start" className={menuPanel}><TradeItems {...actions} /></DropdownMenuContent>
        </DropdownMenu>
      )}
      <AlertDialog
        symbol={h.symbol}
        companyName={holdingName(h)}
        trigger={<button type="button" className={cn(outlineButton, 'max-sm:flex-1')}>{t('nextRowAlert')}</button>}
      />
      <span className="lg:hidden"><RowMenu h={h} {...actions} /></span>
      <Link href={slugToAssetPath(h.symbol)} className="hn-hit whitespace-nowrap px-1.5 text-[13px] font-medium text-foreground underline decoration-border underline-offset-[3px] hover:decoration-muted-foreground max-sm:px-0">
        {t('nextRowOpen', { symbol: h.symbol })}
      </Link>
    </div>
  );
}

function TradeItems({ onBuy, onSell }: Pick<RowActions, 'onBuy' | 'onSell'>) {
  const { t } = useTranslation('holdings');
  return (
    <>
      <DropdownMenuItem onSelect={onBuy}><BoughtIcon />{t('holdingsTableAddPurchase')}</DropdownMenuItem>
      <DropdownMenuItem onSelect={onSell}><SoldIcon />{t('holdingsTableSellShares')}</DropdownMenuItem>
    </>
  );
}

function RowMenu({ h, onEdit, onRemove, ...trade }: RowActions & { h: HoldingWithPrice }) {
  const { t } = useTranslation('holdings');
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        aria-label={t('holdingsTableActionsFor', { symbol: h.symbol })}
        className="hn-hit inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-card hover:text-foreground data-[state=open]:bg-card data-[state=open]:text-foreground max-lg:h-9 max-lg:w-9 max-lg:border max-lg:border-border"
      >
        <MoreIcon className="h-4 w-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={menuPanel}>
        <DropdownMenuItem asChild><Link href={slugToAssetPath(h.symbol)}><LinkOutIcon />{t('nextRowOpen', { symbol: h.symbol })}</Link></DropdownMenuItem>
        {h.source === 'manual' && <TradeItems {...trade} />}
        <DropdownMenuItem onSelect={onEdit}><EditIcon />{t('holdingsTableEditHolding')}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={onRemove}><TrashIcon />{t('holdingsTableRemoveHolding')}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A figure column: from lg only, phones have the same numbers in the row's first cell and its panel. */
function Cell({ loading, className, title, children }: { loading?: boolean; className?: string; title?: string; children: ReactNode }) {
  return <div role="cell" title={title} className={cn(figure, 'text-right max-lg:hidden', className)}>{loading ? <TwoLines /> : children}</div>;
}

const TwoLines = () => <span className="flex flex-col items-end gap-1.5"><Skeleton className="h-4 w-16" /><Skeleton className="h-3 w-12" /></span>;

/** Drawn small and in the text face: the mono font's own triangle is larger than the figures. */
const Arrow = ({ dir }: { dir: Direction }) => dir === 'flat' ? null : <span className="mr-1.5 inline-block -translate-y-px font-sans text-[0.72em]">{glyph(dir)}</span>;

const Tag = ({ title, children }: { title?: string; children: ReactNode }) => (
  <span title={title} className="rounded border border-border px-[5px] font-mono text-[10px] leading-4 text-muted-foreground">{children}</span>
);

function Fact({ label, sub, children }: { label: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="mb-1 text-xs text-muted-foreground lg:mb-1.5">{label}</div>
      <div className="font-mono text-sm font-medium tabular-nums lg:text-[15px]">{children}</div>
      {sub && <div className="mt-0.5 text-xs text-muted-foreground lg:mt-1">{sub}</div>}
    </div>
  );
}
