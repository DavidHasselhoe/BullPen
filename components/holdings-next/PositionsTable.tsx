'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { ProBadge } from '@/components/billing/ProBadge';
import { AddPurchaseModal } from '@/components/holdings/AddPurchaseModal';
import { CashIcon } from '@/components/holdings/CashIcon';
import { DeleteHoldingDialog } from '@/components/holdings/DeleteHoldingDialog';
import { EditHoldingModal } from '@/components/holdings/EditHoldingModal';
import { buildHoldingsTable } from '@/components/holdings/HoldingsTable';
import { SellHoldingModal } from '@/components/holdings/SellHoldingModal';
import { SoldPositionsModal } from '@/components/holdings/SoldPositionsModal';
import type { HoldingWithPrice } from '@/components/holdings/types';
import { CashIcon as AddCashIcon } from '@/components/icons/cash';
import { ChevronDownIcon } from '@/components/icons/chevron';
import { ConnectIcon } from '@/components/icons/connect';
import { DownloadIcon } from '@/components/icons/download';
import { SearchIcon } from '@/components/icons/search';
import { UploadIcon } from '@/components/icons/upload';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { useEntitlements } from '@/hooks/use-entitlements';
import { useRemoveHolding } from '@/hooks/use-holdings';
import { useHoldingsSparklines } from '@/hooks/use-holdings-sparklines';
import type { CurrencyCode } from '@/lib/currency/currency-conversion';
import { buildCsv, downloadCsv, exportStem } from '@/lib/export/csv';
import { downloadPdf } from '@/lib/export/pdf';
import { sortHoldings, type Sort, type SortKey } from '@/lib/holdings/sort-holdings';
import type { UserHolding } from '@/lib/types/database';
import { cn } from '@/lib/utils';
import { money } from './format';
import { useSinceClose } from './Headline';
import { Segment } from './HeaderControls';
import { menuPanel, outlineButton, PositionRow, rowGrid, rowGroup, solidButton } from './PositionRow';
import { useSavedChoice } from './save-setting';

const DETAIL = ['simple', 'detailed'] as const;

interface Props {
  holdings: HoldingWithPrice[];
  currency: CurrencyCode;
  roundNumbers: boolean;
  /** The holdings themselves haven't arrived yet. */
  isLoading: boolean;
  isPricesLoading: boolean;
  /** Amounts can't be shown in the reader's currency yet. */
  ratesPending: boolean;
  lastSession: boolean;
  /** Null when the reader doesn't track cash. */
  cashValue: number | null;
  onAddClick: () => void;
  onImportClick: () => void;
  onCashClick: () => void;
  /** Connect a brokerage, on phones only: wider screens have it in the header. Left out when there is nothing to connect. */
  onConnect?: () => void;
  connectIsPro: boolean;
  connectFailed: boolean;
}

type Dialog = { kind: 'edit' | 'sell' | 'buy' | 'remove'; holding: HoldingWithPrice };

export function PositionsTable({ holdings, currency, roundNumbers, isLoading, isPricesLoading, ratesPending, lastSession, cashValue, onAddClick, onImportClick, onCashClick, onConnect, connectIsPro, connectFailed }: Props) {
  const { t } = useTranslation('holdings');
  const router = useRouter();
  const { isPro } = useEntitlements();
  const removeHolding = useRemoveHolding();
  const { value: detail, pick: pickDetail, failed: detailFailed } = useSavedChoice('holdings_table', DETAIL);
  const since = useSinceClose();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<Sort>({ key: 'value', reversed: false });
  const [openId, setOpenId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState<string | null>(null);

  const symbols = useMemo(() => holdings.map((h) => h.symbol), [holdings]);
  const sparklines = useHoldingsSparklines(symbols);
  const sorted = useMemo(() => sortHoldings(holdings, sort), [holdings, sort]);
  const q = search.trim().toLowerCase();
  const visible = q ? sorted.filter((h) => `${h.symbol} ${h.display_name ?? ''} ${h.company_name ?? ''}`.toLowerCase().includes(q)) : sorted;

  const detailed = detail === 'detailed';
  const worth = holdings.reduce((sum, h) => sum + (h.marketValue ?? 0), cashValue ?? 0);
  const maxShare = Math.max(...holdings.map((h) => h.allocation ?? 0), 0.1);
  const today = t(lastSession ? 'nextLedgerLast' : 'nextLedgerToday');

  // Every holding, not just the ones the search shows.
  const exportAs = async (kind: 'csv' | 'pdf') => {
    setError(null);
    try {
      const { headers, rows, numericColumns } = buildHoldingsTable(sorted, currency);
      const meta = { Exported: new Date().toISOString().slice(0, 10), Positions: String(sorted.length), Currency: currency };
      const file = `${exportStem('holdings')}.${kind}`;
      if (kind === 'csv') downloadCsv(file, buildCsv({ headers, rows, meta }));
      else await downloadPdf(file, { title: 'Holdings', meta, headers, rows, numericColumns, orientation: 'landscape', maxRows: Number.POSITIVE_INFINITY });
    } catch {
      setError(t('nextExportFailed'));
    }
  };

  // A second click on the same column turns it around.
  const sortBy = (key: SortKey) => setSort((s) => ({ key, reversed: s.key === key && !s.reversed }));
  const heading = (key: SortKey, label: string, className?: string) => {
    const on = sort.key === key;
    const ascending = (key === 'az') !== sort.reversed;
    return (
      <div role="columnheader" aria-sort={on ? (ascending ? 'ascending' : 'descending') : 'none'} className={className}>
        <button type="button" onClick={() => sortBy(key)} className={cn('hn-hit group inline-flex items-center gap-1 rounded transition-colors hover:text-foreground', on && 'text-foreground')}>
          {label}
          {on && <ChevronDownIcon aria-hidden className={cn('h-3 w-3 transition-transform', ascending && 'rotate-180')} />}
        </button>
      </div>
    );
  };

  const dialogProps = (kind: Dialog['kind']) => ({
    open: dialog?.kind === kind,
    onOpenChange: (open: boolean) => { if (!open) setDialog(null); },
    holding: dialog?.kind === kind ? (dialog.holding as unknown as UserHolding) : null,
  });
  // The live price, not the one from when the dialog opened.
  const priceNow = dialog ? holdings.find((h) => h.id === dialog.holding.id)?.currentPriceNative : undefined;

  return (
    <section aria-labelledby="what-you-own-title">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 lg:mb-3.5">
        <div className="flex items-baseline justify-between gap-3 max-sm:w-full">
          <h2 id="what-you-own-title" className="font-(family-name:--font-display) text-2xl font-medium leading-[1.1] tracking-[-0.025em] sm:text-[30px] dark:font-semibold">{t('nextOwnTitle')}</h2>
          <span className="text-right text-xs text-muted-foreground sm:hidden">{lastSession ? today : since}</span>
        </div>
        <div className="flex items-center gap-2 max-sm:w-full">
          <div className="relative flex-1 sm:w-[200px] sm:flex-none">
            <SearchIcon className="pointer-events-none absolute left-[11px] top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('nextOwnSearchShort')}
              aria-label={t('nextOwnSearch')}
              className="h-9 w-full rounded-lg border border-input bg-card pl-8 pr-2.5 text-[13px] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30 max-sm:text-base pointer-coarse:h-11"
            />
            <span role="status" className="sr-only">{q && t('holdingsTableSearchSummary', { filtered: visible.length, count: sorted.length })}</span>
          </div>
          <div className="max-lg:hidden">
            <Segment label={t('nextOwnDetail')} options={DETAIL} names={{ simple: t('nextOwnSimple'), detailed: t('nextOwnDetailed') }} value={detail} onChange={pickDetail} />
          </div>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger className={cn(outlineButton, 'pointer-coarse:h-11')}>{t('nextOwnMore')}</DropdownMenuTrigger>
            <DropdownMenuContent align="end" className={menuPanel}>
              <DropdownMenuItem onSelect={onImportClick}><UploadIcon />{t('holdingsTableImportCsv')}</DropdownMenuItem>
              {isPro ? (
                <>
                  <DropdownMenuItem disabled={!holdings.length} onSelect={() => void exportAs('csv')}><DownloadIcon />{t('nextOwnExportCsv')}</DropdownMenuItem>
                  <DropdownMenuItem disabled={!holdings.length} onSelect={() => void exportAs('pdf')}><DownloadIcon />{t('nextOwnExportPdf')}</DropdownMenuItem>
                </>
              ) : (
                <DropdownMenuItem onSelect={() => router.push('/upgrade')}><DownloadIcon />{t('holdingsTableExport')}<ProBadge className="ml-auto" /></DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={onCashClick}><AddCashIcon />{t(cashValue == null ? 'holdingsTableAddCash' : 'holdingsTableEditCash')}</DropdownMenuItem>
              {onConnect && <DropdownMenuItem onSelect={onConnect} className="sm:hidden"><ConnectIcon />{t('nextConnect')}{connectIsPro && <ProBadge className="ml-auto" />}</DropdownMenuItem>}
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs text-muted-foreground">{t('nextOwnSort')}</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={sort.key} onValueChange={(key) => setSort({ key: key as SortKey, reversed: false })}>
                {([['value', t('nextColValue')], ['today', today], ['gain', t('nextLedgerGain')], ['az', t('nextOwnSortName')]] as const).map(([key, label]) => (
                  <DropdownMenuRadioItem key={key} value={key} className="max-sm:min-h-11 max-sm:text-base">{label}</DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <button type="button" onClick={onAddClick} className={cn(solidButton, 'max-sm:hidden pointer-coarse:h-11')}>{t('nextAddHolding')}</button>
        </div>
      </div>

      {connectFailed && <p role="alert" className="mb-3 text-sm text-destructive sm:hidden">{t('nextConnectFailed')}</p>}
      {(error || detailFailed) && <p role="alert" className="mb-3 text-sm text-destructive">{error ?? t('nextViewFailed')}</p>}

      <div
        role="table"
        aria-labelledby="what-you-own-title"
        aria-busy={isLoading}
        className={cn('lg:grid', detailed ? 'lg:grid-cols-[minmax(0,1fr)_repeat(8,auto)] lg:gap-x-4 xl:gap-x-6' : 'lg:grid-cols-[minmax(0,1fr)_repeat(6,auto)] lg:gap-x-6 xl:gap-x-9')}
      >
        <div role="rowgroup" className="max-lg:hidden lg:col-span-full lg:grid lg:grid-cols-subgrid">
          <div role="row" className={cn(rowGrid, 'pb-2.5 text-right text-xs text-muted-foreground')}>
            {heading('az', t('nextColHolding'), 'text-left')}
            {detailed && (
              <>
                <div role="columnheader">{t('nextColOwned')}</div>
                <div role="columnheader">{t('nextColPaid')}</div>
                <div role="columnheader">{t('nextColPrice')}</div>
              </>
            )}
            {heading('value', t('nextColValue'))}
            {!detailed && heading('today', today)}
            {heading('gain', t('nextLedgerGain'))}
            <div role="columnheader">{t('nextColShare')}</div>
            <div role="columnheader" className="text-left">{t('holdingsTableColTrend30d')}</div>
            <div role="columnheader"><span className="sr-only">{t('holdingsTableColActions')}</span></div>
          </div>
        </div>

        {isLoading && [0, 1, 2, 3, 4].map((i) => (
          <div key={i} className={cn(rowGroup, 'py-3')} aria-hidden>
            <div className="flex items-center justify-between gap-4 px-1 max-lg:min-h-[42px] lg:col-span-full lg:px-3">
              <div className="flex items-center gap-3.5"><Skeleton className="size-9 rounded-full sm:size-10" /><div className="space-y-1.5"><Skeleton className="h-4 w-14" /><Skeleton className="h-3 w-28" /></div></div>
              <div className="space-y-1.5"><Skeleton className="h-4 w-16" /><Skeleton className="h-3 w-16" /></div>
            </div>
          </div>
        ))}

        {visible.map((h) => (
          <PositionRow
            key={h.id}
            h={h}
            currency={currency}
            round={roundNumbers}
            detailed={detailed}
            loading={ratesPending || (isPricesLoading && h.currentPrice === undefined)}
            lastSession={lastSession}
            maxShare={maxShare}
            closes={sparklines[h.symbol]}
            open={openId === h.id}
            onToggle={() => setOpenId((id) => (id === h.id ? null : h.id))}
            onBuy={() => setDialog({ kind: 'buy', holding: h })}
            onSell={() => setDialog({ kind: 'sell', holding: h })}
            onEdit={() => setDialog({ kind: 'edit', holding: h })}
            onRemove={() => setDialog({ kind: 'remove', holding: h })}
          />
        ))}

        {cashValue != null && !q && !isLoading && (
          <div role="rowgroup" className={rowGroup}>
            <div role="row" className={cn(rowGrid, 'py-3')}>
              <div role="cell" className="flex min-w-0 items-center gap-3 lg:gap-3.5">
                <CashIcon size={40} className="max-sm:size-9! bg-muted text-(--body) ring-1 ring-inset ring-(--border-subtle)" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold">{t('holdingsCash')}</div>
                  <div className="text-[13px] text-muted-foreground max-lg:hidden">{t('nextOwnCashReady')}</div>
                  <div className="mt-0.5 font-mono text-sm tabular-nums lg:hidden">{ratesPending ? <Skeleton className="h-4 w-20" /> : money(cashValue, currency, roundNumbers)}</div>
                </div>
              </div>
              <div role="cell" className={cn('text-right font-mono text-sm font-medium tabular-nums max-lg:hidden', detailed ? 'lg:col-start-5' : 'lg:col-start-2')}>
                {ratesPending ? <Skeleton className="ml-auto h-4 w-20" /> : money(cashValue, currency, roundNumbers)}
              </div>
              <div role="cell" className={cn('text-right font-mono text-xs tabular-nums text-(--body) max-lg:hidden', detailed ? 'lg:col-start-7' : 'lg:col-start-5')}>
                {!ratesPending && worth > 0 && `${((cashValue / worth) * 100).toFixed(roundNumbers ? 0 : 1)}%`}
              </div>
              <div role="cell" className="text-right lg:-col-end-1">
                <button type="button" onClick={onCashClick} aria-label={t('holdingsTableEditCash')} className="hn-hit text-[13px] font-medium underline decoration-border underline-offset-[3px] hover:decoration-muted-foreground">{t('nextEdit')}</button>
              </div>
            </div>
          </div>
        )}
      </div>

      {q && !visible.length && <p className="border-t border-(--border-subtle) px-1 py-5 text-sm text-muted-foreground lg:px-3">{t('holdingsTableNoMatch', { search: search.trim() })}</p>}

      <div className="flex items-center justify-between gap-4 border-t border-(--border-subtle) px-1 py-3.5 lg:px-3">
        <button type="button" onClick={onAddClick} className="hn-hit group inline-flex items-center gap-2 text-[13px] font-medium">
          <span aria-hidden className="flex h-7 w-7 items-center justify-center rounded-full border border-dashed border-muted-foreground text-base text-muted-foreground transition-colors group-hover:border-foreground group-hover:text-foreground">+</span>
          {t('nextAddHolding')}
        </button>
        <div className="hn-share"><SoldPositionsModal /></div>
      </div>

      <EditHoldingModal {...dialogProps('edit')} />
      <SellHoldingModal {...dialogProps('sell')} currentListingPrice={priceNow} />
      <AddPurchaseModal {...dialogProps('buy')} currentListingPrice={priceNow} />
      {dialog?.kind === 'remove' && (
        <DeleteHoldingDialog
          open
          onOpenChange={(open) => { if (!open) setDialog(null); }}
          onConfirm={async () => {
            setError(null);
            try {
              await removeHolding.mutateAsync(dialog.holding.id);
            } catch {
              setError(t('nextRemoveFailed', { symbol: dialog.holding.symbol }));
            }
            setDialog(null);
          }}
          symbol={dialog.holding.symbol}
          companyName={dialog.holding.company_name}
          isLoading={removeHolding.isPending}
          hasShares={(dialog.holding.quantity ?? 0) > 0}
        />
      )}
    </section>
  );
}
