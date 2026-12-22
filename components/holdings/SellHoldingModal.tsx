'use client';

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckIcon } from '@/components/icons/check';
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
import { useSellHolding } from '@/hooks/use-holdings';
import type { UserHolding } from '@/lib/types/database';
import { formatListingPrice } from '@/lib/currency/currency-conversion';
import { logger } from '@/lib/utils/logger';
import { CashOption, useCashPayment } from './CashOption';

interface SellHoldingModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  holding: UserHolding | null;
  /** Live market price in USD, if available — prefills the sale price field.
   *  Must stay in USD (never display-currency-converted): avg_price on the
   *  holding is always USD, and realized P/L here and server-side both
   *  subtract this from avg_price directly. */
  currentListingPrice?: number;
}

const QUICK_PERCENTS = [25, 50, 75, 100] as const;

export function SellHoldingModal({ open, onOpenChange, holding, currentListingPrice }: SellHoldingModalProps) {
  const { t } = useTranslation('holdings');
  const [quantity, setQuantity] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [saleDate, setSaleDate] = useState(new Date().toISOString().slice(0, 10));
  const [saved, setSaved] = useState(false);
  const sellHolding = useSellHolding();
  const cash = useCashPayment(open);
  const [cashError, setCashError] = useState(false);

  useEffect(() => {
    // Deliberately excludes currentListingPrice from the deps: this page has a live
    // price feed, so currentListingPrice ticks every few seconds while the modal is
    // open. Populate once per open+holding only — including currentListingPrice
    // here previously wiped the user's typed quantity/price/date back to
    // defaults on every live tick, silently discarding in-progress input.
    if (holding && open) {
      setQuantity('');
      setSalePrice(currentListingPrice != null ? String(currentListingPrice) : (holding.avg_price?.toString() ?? ''));
      setSaleDate(new Date().toISOString().slice(0, 10));
      setSaved(false);
      setCashError(false);
      cash.setEnabled(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- currentListingPrice intentionally excluded, see comment above
  }, [holding, open]);

  if (!holding) return null;

  const heldQty = holding.quantity ?? 0;
  const qtyNum = parseFloat(quantity) || 0;
  const priceNum = parseFloat(salePrice) || 0;
  const realizedPl = holding.avg_price != null ? (priceNum - holding.avg_price) * qtyNum : 0;
  const canSubmit = qtyNum > 0 && qtyNum <= heldQty + 1e-9 && priceNum > 0 && !!saleDate;
  const tradeCurrency = holding.trading_currency ?? 'USD';

  const handlePercent = (pct: number) => {
    const shares = (heldQty * pct) / 100;
    // Round to 6 decimals to avoid float noise like 33.33333333333333.
    setQuantity((Math.round(shares * 1e6) / 1e6).toString());
  };

  const handleClose = () => {
    setQuantity('');
    setSaved(false);
    onOpenChange(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    try {
      await sellHolding.mutateAsync({
        holdingId: holding.id,
        input: { quantitySold: qtyNum, salePrice: priceNum, saleDate },
      });
      setSaved(true);
      try {
        await cash.settle('sell', qtyNum * priceNum, tradeCurrency);
      } catch (cashErr) {
        // The sale is saved; stay open (submit stays disabled) so the user sees cash didn't move.
        logger.error('Error updating cash after sale', cashErr);
        setCashError(true);
        return;
      }
      setTimeout(handleClose, 1000);
    } catch (error) {
      logger.error('Error selling holding', error);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{t('sellHoldingTitle', { symbol: holding.symbol })}</DialogTitle>
          <DialogDescription>
            {t('sellHoldingDescription', {
              heldQty,
              companyName: holding.company_name,
              avgPrice: holding.avg_price != null ? formatListingPrice(holding.avg_price, tradeCurrency) : '—',
            })}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="space-y-2">
            <Label htmlFor="sell-quantity">{t('sellHoldingSharesLabel')}</Label>
            <Input
              id="sell-quantity"
              type="number"
              step="0.000001"
              min="0"
              max={heldQty}
              placeholder={t('sellHoldingUpToPlaceholder', { heldQty })}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
            <div className="flex gap-2">
              {QUICK_PERCENTS.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => handlePercent(pct)}
                  className="rounded-full border border-border/60 px-3 py-1 text-xs font-medium text-muted-foreground hover:border-border hover:text-foreground transition-colors"
                >
                  {pct === 100 ? t('sellHoldingAll') : `${pct}%`}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="sell-price">{t('sellHoldingPriceLabel', { currency: tradeCurrency })}</Label>
            <Input
              id="sell-price"
              type="number"
              step="0.01"
              min="0"
              value={salePrice}
              onChange={(e) => setSalePrice(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="sell-date">{t('sellHoldingDateLabel')}</Label>
            <DatePicker
              id="sell-date"
              max={new Date().toISOString().slice(0, 10)}
              value={saleDate}
              onChange={setSaleDate}
            />
          </div>

          {qtyNum > 0 && priceNum > 0 && holding.avg_price != null && (
            <p className={`text-sm font-medium ${realizedPl >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
              {realizedPl >= 0
                ? t('sellHoldingRealizedGain', { amount: formatListingPrice(realizedPl, tradeCurrency) })
                : t('sellHoldingRealizedLoss', { amount: formatListingPrice(realizedPl, tradeCurrency) })}
            </p>
          )}

          <CashOption payment={cash} mode="sell" amount={qtyNum * priceNum} currency={tradeCurrency} />

          <div className="flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={handleClose}>
              {t('sellHoldingCancel')}
            </Button>
            <Button
              type="submit"
              disabled={!canSubmit || sellHolding.isPending || saved}
              className={saved ? 'bg-emerald-600 hover:bg-emerald-600 text-white' : ''}
            >
              {saved
                ? <><CheckIcon className="h-4 w-4 mr-1.5" />{t('sellHoldingSold')}</>
                : sellHolding.isPending ? t('sellHoldingSelling') : t('sellHoldingConfirm')}
            </Button>
          </div>

          {cashError && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">{t('cashOptionSettleError')}</p>
          )}

          {sellHolding.isError && (
            <div className="text-sm text-red-600 dark:text-red-400">
              {sellHolding.error instanceof Error ? sellHolding.error.message : t('sellHoldingError')}
            </div>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
