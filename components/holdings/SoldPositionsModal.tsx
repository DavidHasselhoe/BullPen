'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckIcon } from '@/components/icons/check';
import { ClockIcon } from '@/components/icons/clock';
import { SpinnerIcon } from '@/components/icons/spinner';
import { EditIcon } from '@/components/icons/edit';
import { TrashIcon } from '@/components/icons/trash';
import { UndoIcon } from '@/components/icons/undo';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DatePicker } from '@/components/ui/date-picker';
import { useHoldingSales, useDeleteHoldingSale, useRemoveDetachedHoldingSale, useUpdateHoldingSale } from '@/hooks/use-holdings';
import type { HoldingSale } from '@/lib/types/database';
import { logger } from '@/lib/utils/logger';
import { formatListingPrice } from '@/lib/currency/currency-conversion';
import { displayCompanyName } from '@/lib/market-data/company-name';

function SoldPositionRow({ sale }: { sale: HoldingSale }) {
  const { t } = useTranslation('holdings');
  const [editing, setEditing] = useState(false);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [quantity, setQuantity] = useState(String(sale.quantity_sold));
  const [salePrice, setSalePrice] = useState(String(sale.sale_price));
  const [saleDate, setSaleDate] = useState(sale.sale_date.slice(0, 10));

  const deleteSale = useDeleteHoldingSale();
  const removeSale = useRemoveDetachedHoldingSale();
  // The holding this sale came from was deleted (by hand, or by a replace
  // import), so Undo has nowhere to put the shares back. Removing the record
  // is the only thing that can be done with it.
  const detached = !sale.original_holding_id;
  const updateSale = useUpdateHoldingSale();

  const startEdit = () => {
    setQuantity(String(sale.quantity_sold));
    setSalePrice(String(sale.sale_price));
    setSaleDate(sale.sale_date.slice(0, 10));
    setEditing(true);
  };

  const qtyNum = parseFloat(quantity) || 0;
  const priceNum = parseFloat(salePrice) || 0;
  const canSave = qtyNum > 0 && priceNum > 0 && !!saleDate;

  const handleSave = async () => {
    if (!canSave) return;
    try {
      await updateSale.mutateAsync({
        saleId: sale.id,
        input: { quantitySold: qtyNum, salePrice: priceNum, saleDate },
      });
      setEditing(false);
    } catch (error) {
      logger.error('Error updating sale', error);
    }
  };

  const handleUndo = async () => {
    try {
      await deleteSale.mutateAsync(sale.id);
    } catch (error) {
      logger.error('Error undoing sale', error);
    }
  };

  const handleRemove = async () => {
    try {
      await removeSale.mutateAsync(sale.id);
    } catch (error) {
      logger.error('Error removing sale', error);
    }
  };

  const actionError = deleteSale.error ?? removeSale.error;

  if (editing) {
    return (
      // A form, so Enter in any field saves.
      <form
        onSubmit={(e) => { e.preventDefault(); void handleSave(); }}
        className="space-y-3 rounded-xl border bg-card px-4 py-3"
      >
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-semibold text-foreground" title={sale.company_name ?? undefined}>
            {displayCompanyName(sale.company_name || sale.symbol, sale.symbol)}
          </span>
          <span className="shrink-0 text-xs text-muted-foreground">{sale.symbol}</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div className="space-y-1">
            <Label htmlFor={`qty-${sale.id}`} className="text-xs text-muted-foreground">{t('soldPositionsSharesLabel')}</Label>
            <Input
              id={`qty-${sale.id}`}
              type="number"
              step="0.000001"
              min="0"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="h-8"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`price-${sale.id}`} className="text-xs text-muted-foreground">{t('soldPositionsPriceLabel')}</Label>
            <Input
              id={`price-${sale.id}`}
              type="number"
              step="0.01"
              min="0"
              value={salePrice}
              onChange={(e) => setSalePrice(e.target.value)}
              className="h-8"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`date-${sale.id}`} className="text-xs text-muted-foreground">{t('soldPositionsDateLabel')}</Label>
            <DatePicker
              id={`date-${sale.id}`}
              max={new Date().toISOString().slice(0, 10)}
              value={saleDate}
              onChange={setSaleDate}
              size="sm"
            />
          </div>
        </div>
        {updateSale.isError && (
          <p role="alert" className="text-xs text-red-500">
            {updateSale.error instanceof Error ? updateSale.error.message : t('soldPositionsUpdateError')}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setEditing(false)} disabled={updateSale.isPending}>
            {t('soldPositionsCancel')}
          </Button>
          <Button type="submit" size="sm" disabled={!canSave || updateSale.isPending}>
            {updateSale.isPending
              ? <SpinnerIcon className="h-3.5 w-3.5 animate-spin" />
              : <CheckIcon className="h-3.5 w-3.5" />}
            {t('soldPositionsSave')}
          </Button>
        </div>
      </form>
    );
  }

  const isPos = sale.realized_pl >= 0;

  if (confirmingRemove) {
    return (
      <div className="space-y-3 rounded-xl border bg-card px-4 py-3">
        <div>
          <p className="text-sm font-medium text-foreground">{t('soldPositionsRemoveConfirmTitle', { symbol: sale.symbol })}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{t('soldPositionsRemoveConfirmBody')}</p>
        </div>
        {removeSale.isError && (
          <p role="alert" className="text-xs text-red-500">
            {removeSale.error instanceof Error ? removeSale.error.message : t('soldPositionsRemoveError')}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => { removeSale.reset(); setConfirmingRemove(false); }} disabled={removeSale.isPending}>
            {t('soldPositionsCancel')}
          </Button>
          <Button type="button" variant="destructive" size="sm" onClick={handleRemove} disabled={removeSale.isPending}>
            {removeSale.isPending ? <SpinnerIcon className="h-3.5 w-3.5 animate-spin" /> : <TrashIcon className="h-3.5 w-3.5" />}
            {t('soldPositionsRemoveConfirm')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border bg-card px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-foreground" title={sale.company_name ?? undefined}>
              {displayCompanyName(sale.company_name || sale.symbol, sale.symbol)}
            </span>
            <span className="shrink-0 text-xs text-muted-foreground">{sale.symbol}</span>
          </div>
          <div className="text-xs text-muted-foreground">
            {t('soldPositionsSummary', {
              quantity: sale.quantity_sold,
              price: formatListingPrice(sale.sale_price, sale.trading_currency),
              date: new Date(sale.sale_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
            })}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <span className={`text-sm font-semibold tabular-nums ${isPos ? 'text-emerald-500' : 'text-red-500'}`}>
            {isPos ? '+' : ''}{formatListingPrice(sale.realized_pl, sale.trading_currency)}
          </span>
          <Button variant="ghost" size="sm" onClick={startEdit} title={t('soldPositionsEditTitle')}>
            <EditIcon className="h-4 w-4" />
          </Button>
          {detached ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => { removeSale.reset(); setConfirmingRemove(true); }}
              title={t('soldPositionsRemoveTitle')}
              aria-label={t('soldPositionsRemoveTitle')}
            >
              <TrashIcon className="h-4 w-4" />
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleUndo}
              disabled={deleteSale.isPending}
              title={t('soldPositionsUndoTitle')}
              aria-label={t('soldPositionsUndoTitle')}
            >
              {deleteSale.isPending ? <SpinnerIcon className="h-4 w-4 animate-spin" /> : <UndoIcon className="h-4 w-4" />}
            </Button>
          )}
        </div>
      </div>
      {detached && <p className="mt-1 text-xs text-muted-foreground">{t('soldPositionsDetachedNote')}</p>}
      {actionError && (
        <p role="alert" className="mt-1 text-xs text-red-500">
          {actionError instanceof Error ? actionError.message : t('soldPositionsUndoError')}
        </p>
      )}
    </div>
  );
}

export function SoldPositionsModal() {
  const { t } = useTranslation('holdings');
  const { data: sales, isLoading } = useHoldingSales();
  const [open, setOpen] = useState(false);

  if (isLoading || !sales || sales.length === 0) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 h-8 rounded-lg border border-border/60 bg-muted/30 px-3 text-xs font-medium text-muted-foreground hover:text-foreground hover:border-border hover:bg-muted/60 transition-colors"
      >
        <ClockIcon className="h-3.5 w-3.5" />
        {t('soldPositionsHistoryButton')}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[560px] max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('soldPositionsTitle')}</DialogTitle>
            <DialogDescription>{t('soldPositionsDescription')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {sales.map((sale) => (
              <SoldPositionRow key={sale.id} sale={sale} />
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
