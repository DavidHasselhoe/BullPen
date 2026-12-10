'use client';

import { useMemo, useState } from 'react';
import { SpinnerIcon } from '@/components/icons/spinner';
import { useTranslation } from 'react-i18next';
import { AiPaywallDialog } from '@/components/billing/AiPaywallDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { TickerSelector, type SearchResult } from '@/components/tools/buy-here/TickerSelector';
import { AlertTypePicker } from './AlertTypePicker';
import { describeAlert, FREE_ACTIVE_ALERT_LIMIT, type AlertType, type CreateAlertPayload } from '@/types/alerts';

interface Props {
  onCreated: () => void;
  onCancel: () => void;
  onCreate: (payload: CreateAlertPayload) => Promise<{ ok: boolean; error?: string }>;
  /** Pre-fill and lock the ticker field (e.g. when opened from a stock page). */
  initialTicker?: { ticker: string; name: string };
  /** Pre-select a condition (e.g. opened from the chart's alert tool). */
  initialAlertType?: AlertType;
  /** Pre-fill the target price (dollars) for price conditions. */
  initialThreshold?: number;
  /** Hide the condition picker and keep initialAlertType (the watchlist plan only sets a buy-below price). */
  lockAlertType?: boolean;
}

export function CreateAlertForm({ onCreated, onCancel, onCreate, initialTicker, initialAlertType, initialThreshold, lockAlertType = false }: Props) {
  const { t } = useTranslation('alerts');
  const [ticker, setTicker] = useState<SearchResult | null>(
    initialTicker
      ? { ticker: initialTicker.ticker, name: initialTicker.name, cik: '', has_data: true }
      : null
  );
  const [alertType, setAlertType] = useState<AlertType | null>(initialAlertType ?? null);
  const [rawValue, setRawValue] = useState(initialThreshold != null ? String(initialThreshold) : '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [limitReached, setLimitReached] = useState(false);

  const needsThreshold = alertType !== null && alertType !== 'all_time_high';
  const isPriceType   = alertType === 'price_above' || alertType === 'price_below';
  const isPctType     = alertType === 'pct_change_up' || alertType === 'pct_change_down' ||
                        alertType === 'near_52w_high' || alertType === 'near_52w_low';

  /** Normalises the raw input into the on-wire `threshold` shape: price = dollars,
   *  pct/proximity = decimal (5 → 0.05). */
  const parsedThreshold = useMemo<number | null>(() => {
    if (!alertType) return null;
    if (alertType === 'all_time_high') return 0;
    const n = parseFloat(rawValue);
    if (!isFinite(n) || n < 0) return null;
    return isPriceType ? n : n / 100;
  }, [alertType, rawValue, isPriceType]);

  const canSubmit = ticker !== null && alertType !== null && parsedThreshold !== null && !submitting;

  const preview = useMemo(() => {
    if (!ticker || !alertType || parsedThreshold === null) return null;
    return t('previewText', {
      ticker: ticker.ticker,
      description: describeAlert({ alertType, threshold: parsedThreshold }, t).toLowerCase(),
    });
  }, [ticker, alertType, parsedThreshold, t]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit || !ticker || !alertType || parsedThreshold === null) return;
    setSubmitting(true);
    setError(null);
    setLimitReached(false);
    const res = await onCreate({
      symbol: ticker.ticker,
      companyName: ticker.name,
      alertType,
      threshold: parsedThreshold,
    });
    setSubmitting(false);
    if (res.ok) {
      onCreated();
    } else if (res.code === 'free_limit_reached') {
      setLimitReached(true);
    } else {
      setError(res.error ?? t('genericCreateError'));
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-border/50 bg-card/40 p-5 space-y-5"
    >
      {/* Step 1 — stock */}
      {initialTicker ? (
        <div className="flex items-center gap-2.5 rounded-xl border border-border/50 bg-muted/30 px-3 py-2.5">
          <CompanyLogo name={initialTicker.name} ticker={initialTicker.ticker} logoUrl={null} size={24} className="rounded-md" />
          <span className="font-mono font-bold text-sm text-foreground">{initialTicker.ticker}</span>
          <span className="text-xs text-muted-foreground truncate">{initialTicker.name}</span>
        </div>
      ) : (
        <div className="space-y-1.5">
          <label className="block text-sm font-medium">
            {t('stepStock')}
          </label>
          <TickerSelector
            value={ticker}
            onChange={setTicker}
            placeholder={t('searchStockPlaceholder')}
          />
        </div>
      )}

      {/* Step 2 — condition. Skipped when the caller fixed it (the watchlist plan's buy-below). */}
      {!lockAlertType && (
        <div className="space-y-2">
          <label className="block text-sm font-medium">
            {t('stepCondition')}
          </label>
          <AlertTypePicker value={alertType} onChange={setAlertType} />
        </div>
      )}

      {/* Step 3 — threshold (only when needed) */}
      {needsThreshold && (
        <div className="space-y-1.5">
          <label className="block text-sm font-medium">
            {isPriceType ? t('stepTargetPrice') : t('stepThresholdPercent')}
          </label>
          <div className="relative">
            {isPriceType && (
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground font-mono pointer-events-none">
                $
              </span>
            )}
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              step={isPriceType ? '0.01' : '0.1'}
              value={rawValue}
              onChange={(e) => setRawValue(e.target.value)}
              placeholder={isPriceType ? '200.00' : isPctType ? '5' : ''}
              className={isPriceType ? 'pl-7 font-mono tabular-nums' : 'font-mono tabular-nums'}
              autoFocus
            />
            {isPctType && (
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground font-mono pointer-events-none">
                %
              </span>
            )}
          </div>
        </div>
      )}

      {/* Live preview */}
      {preview && (
        <div className="rounded-lg border border-border/60 bg-muted/30 px-3 py-2">
          <p className="text-xs text-foreground/85 leading-relaxed">
            <span className="mr-1.5 font-semibold text-foreground">{t('previewLabel')}</span>
            {preview}
          </p>
        </div>
      )}

      <AiPaywallDialog
        open={limitReached}
        onOpenChange={setLimitReached}
        featureName="Price Alerts"
        preview="Price Alerts"
        headline={t('limitReachedTitle', { limit: FREE_ACTIVE_ALERT_LIMIT })}
        note={t('limitReachedNote')}
        previewContext={{
          ticker: ticker?.ticker,
          companyName: ticker?.name,
          alertCondition: alertType && parsedThreshold !== null
            ? describeAlert({ alertType, threshold: parsedThreshold }, t)
            : undefined,
        }}
      />

      {/* Generic error */}
      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/[0.06] px-3 py-2">
          <p className="text-xs text-red-300">{error}</p>
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={submitting}>
          {t('cancelButton')}
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={!canSubmit}
          className="bg-emerald-500 hover:bg-emerald-600 text-white"
        >
          {submitting ? <><SpinnerIcon className="h-3.5 w-3.5 mr-1.5 animate-spin" />{t('creatingButton')}</> : t('submitCreateButton')}
        </Button>
      </div>
    </form>
  );
}
