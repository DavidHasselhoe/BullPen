'use client';

import { PushPrompt } from '@/components/pwa/PushPrompt';
import { useState } from 'react';
import { PriceAlertIcon } from '@/components/icons/price-alert';
import { PriceAlertOnIcon } from '@/components/icons/price-alert-on';
import { PlusIcon } from '@/components/icons/plus';
import { LinkOutIcon } from '@/components/icons/link-out';
import { PauseIcon } from '@/components/icons/pause';
import { PlayIcon } from '@/components/icons/play';
import { TrashIcon } from '@/components/icons/trash';
import { SpinnerIcon } from '@/components/icons/spinner';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { CreateAlertForm } from './CreateAlertForm';
import { AlertLimitDialog } from './AlertLimitDialog';
import { describeAlert } from '@/types/alerts';
import { isAlertLimitError, useAlerts } from '@/hooks/use-alerts';
import { useAuth } from '@/hooks/use-auth';
import { cn } from '@/lib/utils';
import { Slot } from '@radix-ui/react-slot';
import { useSignupGate, useResumeAction } from '@/components/auth/SignupGate';

interface Props {
  symbol: string;
  companyName?: string;
  /** Rendered as the trigger. Defaults to a bell icon button. */
  trigger?: React.ReactNode;
}

export function AlertDialog({ symbol, companyName, trigger }: Props) {
  const { t } = useTranslation('alerts');
  const { isAuthenticated } = useAuth();
  const openGate = useSignupGate();
  const { alerts, isLoading, create, toggle, remove } = useAlerts();
  const [composerOpen, setComposerOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [open, setOpen] = useState(false);
  // Signed up from this button: open the alert form they were reaching for.
  useResumeAction('alert', (value) => {
    if (value !== symbol.toUpperCase()) return false;
    setOpen(true);
    setComposerOpen(true);
    return true;
  });
  const [busy, setBusy] = useState<string | null>(null);

  const tickerAlerts = alerts.filter(
    (a) => a.symbol.toUpperCase() === symbol.toUpperCase()
  );
  const activeCount = tickerAlerts.filter((a) => a.isActive).length;

  // Optimistic (hooks/use-alerts.ts): pause/resume flips at once and a delete
  // leaves at once; either comes back with a message if the server refuses.
  const [failed, setFailed] = useState<string | null>(null);
  const [limitReached, setLimitReached] = useState(false);
  const handleToggle = async (id: string, isActive: boolean) => {
    setFailed(null);
    try { await toggle(id, isActive); } catch (err) {
      if (isAlertLimitError(err)) setLimitReached(true);
      else setFailed(t('alertUpdateFailed'));
    }
  };

  const handleDelete = async (id: string) => {
    setFailed(null);
    setBusy(`del-${id}`);
    try { await remove(id); } catch { setFailed(t('alertDeleteFailed')); } finally { setBusy(null); }
  };

  const triggerEl = trigger ?? (
    <Button
      variant="outline"
      size="sm"
      className={cn('gap-2 relative', activeCount > 0 && 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400')}
    >
      <PriceAlertIcon className="h-4 w-4" />
      {t('triggerButtonLabel')}
      {activeCount > 0 && (
        <span className="absolute -top-1.5 -right-1.5 h-4 w-4 rounded-full bg-emerald-500 text-[11px] font-bold text-white flex items-center justify-center">
          {activeCount}
        </span>
      )}
    </Button>
  );

  // Guests get the sign-up dialog instead of an alert dialog that could only
  // say "sign in" (SignupGate). Slot keeps whatever trigger the caller passed.
  if (!isAuthenticated) {
    return (
      <Slot onClick={() => openGate({ source: 'alert', context: t('signUpPrompt', { ticker: symbol.toUpperCase() }), resume: `alert:${symbol.toUpperCase()}` })}>
        {triggerEl}
      </Slot>
    );
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) setComposerOpen(false); }}>
      <DialogTrigger asChild>{triggerEl}</DialogTrigger>

      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <PriceAlertOnIcon className="h-4 w-4 text-emerald-500" />
            {t('dialogTitlePrefix')} <span className="font-mono">{symbol}</span>
          </DialogTitle>
        </DialogHeader>

          <div className="space-y-4">
            {failed && <p role="alert" className="text-xs text-red-500 dark:text-red-400">{failed}</p>}
            <AlertLimitDialog
              open={limitReached}
              onOpenChange={setLimitReached}
              previewContext={{ ticker: symbol, companyName }}
            />
            {/* Existing alerts for this ticker */}
            {!isLoading && tickerAlerts.length > 0 && (
              <div className="space-y-2">
                {tickerAlerts.map((alert) => {
                  const isBusy = busy === `del-${alert.id}`;
                  const triggered =
                    alert.lastTriggeredAt !== null &&
                    Date.now() - new Date(alert.lastTriggeredAt).getTime() < 86_400_000;
                  return (
                    <div
                      key={alert.id}
                      className={cn(
                        'flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-opacity',
                        alert.isActive ? 'border-border/50' : 'border-border/30 opacity-60'
                      )}
                    >
                      <span
                        className={cn(
                          'h-2 w-2 shrink-0 rounded-full',
                          !alert.isActive
                            ? 'bg-muted-foreground/30'
                            : triggered
                              ? 'bg-amber-400 animate-pulse'
                              : 'bg-emerald-500'
                        )}
                      />
                      <span className="flex-1 text-xs font-mono text-muted-foreground">
                        {describeAlert(alert, t)}
                      </span>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggle(alert.id, !alert.isActive)}
                          className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                          title={alert.isActive ? t('actionPause') : t('actionResume')}
                        >
                          {alert.isActive ? (
                            <PauseIcon className="h-3 w-3" />
                          ) : (
                            <PlayIcon className="h-3 w-3" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(alert.id)}
                          className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:text-red-400 hover:bg-red-500/10 transition-colors"
                          title={t('actionDelete')}
                        >
                          {isBusy && busy === `del-${alert.id}` ? (
                            <SpinnerIcon className="h-3 w-3 animate-spin" />
                          ) : (
                            <TrashIcon className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Create form or Add button */}
            {composerOpen ? (
              <CreateAlertForm
                initialTicker={{ ticker: symbol, name: companyName ?? symbol }}
                onCreate={create}
                onCreated={() => { setComposerOpen(false); setSaved(true); }}
                onCancel={() => setComposerOpen(false)}
              />
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="w-full gap-2 border-dashed"
                onClick={() => setComposerOpen(true)}
              >
                <PlusIcon className="h-3.5 w-3.5" />
                {tickerAlerts.length === 0 ? t('createAlertButton') : t('addAnotherAlertButton')}
              </Button>
            )}
            {saved && <PushPrompt context="alert" />}

            {/* Link to full alerts page */}
            {tickerAlerts.length > 0 && (
              <div className="pt-1 border-t border-border/30">
                <Link
                  href="/tools/alerts"
                  className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  <LinkOutIcon className="h-3 w-3" />
                  {t('manageAllAlertsLink')}
                </Link>
              </div>
            )}
          </div>
      </DialogContent>
    </Dialog>
  );
}
