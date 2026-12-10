'use client';

import { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import { SearchIcon } from '@/components/icons/search';
import { CloseIcon } from '@/components/icons/close';
import { PlusIcon } from '@/components/icons/plus';
import { UploadIcon } from '@/components/icons/upload';
import { CashIcon as BpCashIcon } from '@/components/icons/cash';
import { EditIcon } from '@/components/icons/edit';
import { ChevronDownIcon } from '@/components/icons/chevron';
import { MoreIcon } from '@/components/icons/more';
import { BoughtIcon } from '@/components/icons/bought';
import { SoldIcon } from '@/components/icons/sold';
import { TrashIcon } from '@/components/icons/trash';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { PriceFlash } from '@/components/ui/price-flash';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { CashIcon } from '@/components/holdings/CashIcon';
import { ExportMenu } from '@/components/export/ExportMenu';
import { SoldPositionsModal } from '@/components/holdings/SoldPositionsModal';
import { EditHoldingModal } from '@/components/holdings/EditHoldingModal';
import { SellHoldingModal } from '@/components/holdings/SellHoldingModal';
import { AddPurchaseModal } from '@/components/holdings/AddPurchaseModal';
import { DeleteHoldingDialog } from '@/components/holdings/DeleteHoldingDialog';
import { buildHoldingsTable } from '@/components/holdings/HoldingsTable';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { useRemoveHolding } from '@/hooks/use-holdings';
import { useEntitlements } from '@/hooks/use-entitlements';
import { buildCsv, downloadCsv, exportStem } from '@/lib/export/csv';
import { downloadPdf } from '@/lib/export/pdf';
import { slugToAssetPath } from '@/lib/assets/asset-type';
import { formatNumber, type CurrencyCode } from '@/lib/currency/currency-conversion';
import type { HoldingWithPrice } from '@/components/holdings/types';
import type { UserHolding } from '@/lib/types/database';
import { cn } from '@/lib/utils';
import { arrow, holdingName, listingPrice, money, positionDayChange, signedMoney, signedPct, tone } from './format';

type SortKey = 'value' | 'today' | 'gain' | 'az';
const SORTS: { key: SortKey; label: string }[] = [
  { key: 'value', label: 'Value' },
  { key: 'today', label: 'Today' },
  { key: 'gain', label: 'Total gain' },
  { key: 'az', label: 'A to Z' },
];

/** Desktop columns: holding, value, today, since bought, chevron. Phones: holding and today. */
const ROW_GRID = 'grid grid-cols-[minmax(0,1fr)_auto_1.25rem] lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_1.25rem] items-center gap-x-4';

interface Props {
  holdings: HoldingWithPrice[];
  currency: CurrencyCode;
  roundNumbers: boolean;
  isPricesLoading: boolean;
  lastSession: boolean;
  cashValue: number | null;
  onAddClick: () => void;
  onImportClick: () => void;
  onCashClick: () => void;
}

export function PositionsTable({ holdings, currency, roundNumbers, isPricesLoading, lastSession, cashValue, onAddClick, onImportClick, onCashClick }: Props) {
  const { isPro } = useEntitlements();
  const removeHolding = useRemoveHolding();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortKey>('value');
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<UserHolding | null>(null);
  const [selling, setSelling] = useState<UserHolding | null>(null);
  const [buying, setBuying] = useState<UserHolding | null>(null);
  const [deleting, setDeleting] = useState<HoldingWithPrice | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const sorted = useMemo(() => {
    const by: Record<SortKey, (h: HoldingWithPrice) => number | string> = {
      value: (h) => h.marketValue ?? 0,
      today: (h) => positionDayChange(h) ?? 0,
      gain: (h) => h.unrealizedPL ?? 0,
      az: (h) => h.symbol,
    };
    const key = by[sort];
    return [...holdings].sort((a, b) => {
      const x = key(a), y = key(b);
      return typeof x === 'string' ? x.localeCompare(y as string) : (y as number) - x;
    });
  }, [holdings, sort]);

  const q = search.trim().toLowerCase();
  const visible = q ? sorted.filter((h) => h.symbol.toLowerCase().includes(q) || (h.company_name ?? '').toLowerCase().includes(q)) : sorted;

  const exportMeta = useMemo(
    () => ({ Exported: new Date().toISOString().slice(0, 10), Positions: String(sorted.length), Currency: currency }),
    [sorted.length, currency],
  );
  const exportCsv = useCallback(() => {
    const { headers, rows } = buildHoldingsTable(sorted, currency);
    downloadCsv(`${exportStem('holdings')}.csv`, buildCsv({ headers, rows, meta: exportMeta }));
  }, [sorted, currency, exportMeta]);
  const exportPdf = useCallback(async () => {
    const { headers, rows, numericColumns } = buildHoldingsTable(sorted, currency);
    await downloadPdf(`${exportStem('holdings')}.pdf`, { title: 'Holdings', meta: exportMeta, headers, rows, numericColumns, orientation: 'landscape', maxRows: Number.POSITIVE_INFINITY });
  }, [sorted, currency, exportMeta]);

  const invested = holdings.reduce((s, h) => s + (h.marketValue ?? 0), 0);
  const toolbarButton = 'inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted/60';

  return (
    <section aria-labelledby="what-you-own-title" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="what-you-own-title" className="text-lg font-semibold tracking-tight">What you own</h2>
        <span className="text-xs text-muted-foreground">
          {holdings.length} {holdings.length === 1 ? 'holding' : 'holdings'}
          {cashValue != null && <> and <span className="font-mono tabular-nums">{money(cashValue, currency, roundNumbers)}</span> in cash</>}
        </span>
      </div>

      {/* Toolbar: search and sort first, the actions after; wraps on phones. */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[12rem] flex-1 sm:max-w-xs">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search your holdings"
            aria-label="Search your holdings"
            className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-8 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/30"
          />
          {search && (
            <button type="button" onClick={() => setSearch('')} aria-label="Clear search" className="absolute right-1 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-foreground">
              <CloseIcon className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          Sort by
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring/30"
          >
            {SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          <button type="button" onClick={onAddClick} className={toolbarButton}><PlusIcon className="h-4 w-4" aria-hidden />Add</button>
          <button type="button" onClick={onImportClick} className={toolbarButton}><UploadIcon className="h-4 w-4" aria-hidden />Import CSV</button>
          {cashValue == null && <button type="button" onClick={onCashClick} className={toolbarButton}><BpCashIcon className="h-4 w-4" aria-hidden />Add cash</button>}
          <ExportMenu
            onExportCsv={exportCsv}
            onExportPdf={exportPdf}
            isPro={isPro}
            label="Export"
            csvLabel="CSV"
            pdfLabel="PDF"
            errorLabel="Export failed. Try again."
            title={isPro ? 'Download your holdings' : 'Export is part of Pro'}
            className={toolbarButton}
          />
          <SoldPositionsModal />
        </div>
      </div>

      {removeError && <p role="alert" className="text-sm text-destructive">{removeError}</p>}

      <div>
        <div className={cn(ROW_GRID, 'hidden border-b border-border px-3 pb-2 text-xs text-muted-foreground lg:grid')}>
          <span>Holding</span>
          <span className="text-right">Value</span>
          <span className="text-right">{lastSession ? 'Last session' : "Since yesterday's close"}</span>
          <span className="text-right">Since you bought</span>
          <span />
        </div>
        {q && visible.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No holding matches &ldquo;{search}&rdquo;.</p>}
        <ul className="divide-y divide-border">
          {visible.map((h) => (
            <PositionRow
              key={h.id}
              h={h}
              currency={currency}
              round={roundNumbers}
              loading={isPricesLoading && h.currentPrice === undefined}
              open={openId === h.id}
              onToggle={() => setOpenId((id) => (id === h.id ? null : h.id))}
              onEdit={() => setEditing(h as unknown as UserHolding)}
              onSell={() => setSelling(h as unknown as UserHolding)}
              onBuy={() => setBuying(h as unknown as UserHolding)}
              onRemove={() => setDeleting(h)}
              lastSession={lastSession}
            />
          ))}
          {cashValue != null && !q && (
            <li className={cn(ROW_GRID, 'px-3 py-3.5')}>
              <span className="flex min-w-0 items-center gap-3">
                <CashIcon size={36} />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">Cash</span>
                  <span className="block text-xs text-muted-foreground">
                    Ready to invest
                    <span className="lg:hidden"> · <span className="font-mono tabular-nums">{invested + cashValue > 0 ? ((cashValue / (invested + cashValue)) * 100).toFixed(1) : '0'}%</span></span>
                  </span>
                </span>
              </span>
              <span className="text-right font-mono text-sm tabular-nums lg:order-none">{money(cashValue, currency, roundNumbers)}</span>
              <span className="hidden lg:block" />
              <span className="hidden text-right lg:block">
                <Button variant="outline" size="sm" onClick={onCashClick}>Edit</Button>
              </span>
              <button type="button" onClick={onCashClick} aria-label="Edit cash" className="flex h-9 w-9 items-center justify-center justify-self-end rounded-md text-muted-foreground hover:bg-muted/60 hover:text-foreground lg:hidden">
                <EditIcon className="h-4 w-4" />
              </button>
            </li>
          )}
        </ul>
      </div>

      <EditHoldingModal open={!!editing} onOpenChange={(o) => !o && setEditing(null)} holding={editing} />
      <SellHoldingModal
        open={!!selling}
        onOpenChange={(o) => !o && setSelling(null)}
        holding={selling}
        currentListingPrice={selling ? holdings.find((x) => x.id === selling.id)?.currentPriceNative : undefined}
      />
      <AddPurchaseModal
        open={!!buying}
        onOpenChange={(o) => !o && setBuying(null)}
        holding={buying}
        currentListingPrice={buying ? holdings.find((x) => x.id === buying.id)?.currentPriceNative : undefined}
      />
      {deleting && (
        <DeleteHoldingDialog
          open
          onOpenChange={(o) => !o && setDeleting(null)}
          onConfirm={async () => {
            setRemoveError(null);
            try {
              await removeHolding.mutateAsync(deleting.id);
            } catch {
              setRemoveError(`Could not remove ${deleting.symbol}. Check your connection and try again.`);
            }
            setDeleting(null);
          }}
          symbol={deleting.symbol}
          companyName={deleting.company_name}
          isLoading={removeHolding.isPending}
          hasShares={(deleting.quantity ?? 0) > 0}
        />
      )}
    </section>
  );
}

interface RowProps {
  h: HoldingWithPrice;
  currency: CurrencyCode;
  round: boolean;
  loading: boolean;
  open: boolean;
  lastSession: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onSell: () => void;
  onBuy: () => void;
  onRemove: () => void;
}

function PositionRow({ h, currency, round, loading, open, lastSession, onToggle, onEdit, onSell, onBuy, onRemove }: RowProps) {
  const { open: openBull } = useAIPanel();
  const day = positionDayChange(h);
  const panelId = `holding-${h.id}`;
  const foreign = h.trading_currency && h.trading_currency !== 'USD' ? h.trading_currency : null;
  const unit = h.asset_type === 'crypto' ? h.symbol.split('/')[0] : h.quantity === 1 ? 'share' : 'shares';
  const perUnit = h.asset_type === 'crypto' ? 'a coin' : 'a share';
  const stale = h.isPriceStale ? 'Last close. A fresh price has not arrived yet.' : undefined;

  const todayCell = loading ? (
    <span className="flex flex-col items-end gap-1"><Skeleton className="h-4 w-14" /><Skeleton className="h-3 w-12" /></span>
  ) : h.dayChangePercent !== undefined ? (
    <span className={cn('text-right font-mono tabular-nums', tone(h.dayChangePercent), h.isPriceStale && 'opacity-60')} title={stale}>
      <span className="block text-sm">{arrow(h.dayChangePercent)} {signedPct(h.dayChangePercent, round)}</span>
      {day !== undefined && <span className="block text-xs">{signedMoney(day, currency, round)}</span>}
    </span>
  ) : <span className="text-right text-sm text-muted-foreground">-</span>;

  const gainCell = h.unrealizedPL !== undefined ? (
    <span className={cn('text-right font-mono tabular-nums', tone(h.unrealizedPL))}>
      <span className="block text-sm">{arrow(h.unrealizedPL)} {signedMoney(h.unrealizedPL, currency, round)}</span>
      {h.unrealizedPLPercent !== undefined && <span className="block text-xs">{signedPct(h.unrealizedPLPercent, round)}</span>}
    </span>
  ) : <span className="text-right text-sm text-muted-foreground">-</span>;

  return (
    <li>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panelId}
        className={cn(ROW_GRID, 'w-full rounded-lg px-3 py-3.5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40')}
      >
        <span className="flex min-w-0 items-center gap-3">
          <CompanyLogo name={h.company_name} ticker={h.symbol} logoUrl={h.logoUrl || null} size={36} />
          <span className="min-w-0">
            <span className="flex items-center gap-1.5">
              <span className="font-mono text-sm font-semibold">{h.symbol}</span>
              {foreign && <span className="rounded border border-border px-1 text-[10px] font-medium leading-4 text-muted-foreground">{foreign}</span>}
              {h.source === 'snaptrade' && <span className="rounded border border-border px-1 text-[10px] font-medium leading-4 text-muted-foreground">Synced</span>}
            </span>
            {/* clamp-ok: a company name is a short label; the full name is on hover. */}
            <span className="block truncate text-xs text-muted-foreground" title={h.company_name ?? undefined}>{holdingName(h)}</span>
            <span className="block font-mono text-sm tabular-nums lg:hidden">
              {loading ? <Skeleton className="mt-1 h-4 w-20" /> : h.marketValue !== undefined ? money(h.marketValue, currency, round) : '-'}
            </span>
          </span>
        </span>
        <span className="hidden text-right font-mono tabular-nums lg:block">
          {loading ? (
            <span className="flex flex-col items-end gap-1"><Skeleton className="h-4 w-20" /><Skeleton className="h-3 w-16" /></span>
          ) : (
            <>
              <span className="block text-sm">{h.marketValue !== undefined ? money(h.marketValue, currency, round) : '-'}</span>
              {h.currentPriceNative !== undefined && (
                <span className={cn('block text-xs text-muted-foreground')} title={stale}>
                  <PriceFlash value={h.currentPriceNative}>{listingPrice(h.currentPriceNative, h.trading_currency, round)}</PriceFlash> {perUnit}
                </span>
              )}
            </>
          )}
        </span>
        {todayCell}
        <span className="hidden lg:block">{gainCell}</span>
        <ChevronDownIcon className={cn('h-4 w-4 justify-self-end text-muted-foreground transition-transform duration-200', open && 'rotate-180')} aria-hidden />
      </button>

      {open && (
        <div id={panelId} className="mx-3 mb-3 grid grid-cols-2 gap-x-6 gap-y-4 rounded-xl bg-muted/50 p-4 sm:grid-cols-4 lg:ml-14">
          <Fact label="You own">{h.quantity != null ? `${formatNumber(h.quantity, round)} ${unit}` : 'Not set'}</Fact>
          <Fact label="You paid on average">{h.avg_price != null ? listingPrice(h.avg_price, h.trading_currency, round) : 'Not set'}</Fact>
          {/* On phones the table has no "Since you bought" column, so the gain lives here. */}
          <div className="lg:hidden">
            <Fact label="Since you bought">{gainCell}</Fact>
          </div>
          <Fact label="First bought">
            {h.date_purchased ? new Date(`${h.date_purchased}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : 'Not set'}
          </Fact>
          <div className="space-y-1.5">
            <span className="block text-xs text-muted-foreground">
              Share of portfolio <span className="font-mono tabular-nums text-foreground">{h.allocation !== undefined ? `${h.allocation.toFixed(1)}%` : '-'}</span>
            </span>
            <span className="block h-1 rounded-full bg-border" aria-hidden>
              <span className="block h-1 rounded-full bg-foreground" style={{ width: `${Math.min(h.allocation ?? 0, 100)}%` }} />
            </span>
          </div>
          <div className="col-span-2 flex flex-wrap items-center gap-2 sm:col-span-4">
            <Button size="sm" onClick={() => openBull({ query: `Why did ${h.symbol} move ${lastSession ? 'in the last session' : 'today'}?` })}>
              Why did it move?
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link href={slugToAssetPath(h.symbol)}>Open {h.symbol}</Link>
            </Button>
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="ghost" aria-label={`More actions for ${h.symbol}`}>
                  <MoreIcon className="h-4 w-4" />
                  More
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-48">
                {h.source === 'manual' && (
                  <>
                    <DropdownMenuItem onSelect={onBuy}><BoughtIcon />Add a purchase</DropdownMenuItem>
                    <DropdownMenuItem onSelect={onSell}><SoldIcon />Sell shares</DropdownMenuItem>
                  </>
                )}
                <DropdownMenuItem onSelect={onEdit}><EditIcon />Edit holding</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={onRemove}><TrashIcon />Remove</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      )}
    </li>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <span className="block text-xs text-muted-foreground">{label}</span>
      <span className="block font-mono text-sm tabular-nums text-foreground">{children}</span>
    </div>
  );
}
