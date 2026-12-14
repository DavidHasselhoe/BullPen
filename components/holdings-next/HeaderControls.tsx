'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/hooks/use-auth';
import type { CurrencyCode } from '@/lib/currency/currency-conversion';
import { createBrowserClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';

/** Dollars or the reader's own currency, for this visit. The saved setting is untouched. */
export function CurrencySwitch({ options, value, onChange }: { options: CurrencyCode[]; value: CurrencyCode; onChange: (c: CurrencyCode) => void }) {
  const { t } = useTranslation('holdings');
  return (
    <div role="group" aria-label={t('nextCurrency')} className="inline-flex rounded-[9px] bg-secondary p-[3px]">
      {options.map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={c === value}
          onClick={() => onChange(c)}
          className={cn(
            'hn-hit h-[30px] rounded-[7px] px-3 text-xs font-medium transition-colors max-sm:px-[9px]',
            c === value ? 'bg-(--segment-on) text-foreground' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {c}
        </button>
      ))}
    </div>
  );
}

/** Light or dark, saved to the account like the switch in Settings. */
export function ThemeButton() {
  const { t } = useTranslation('holdings');
  const { user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const toggle = async () => {
    if (!user) return;
    const root = document.documentElement;
    const dark = !root.classList.contains('dark');
    // Switch at once, save behind it, and switch back if the save fails.
    root.classList.toggle('dark', dark);
    setFailed(false);
    setSaving(true);
    try {
      const supabase = createBrowserClient();
      const { data: row, error } = await supabase.from('users').select('settings').eq('id', user.id).single();
      if (error) throw error;
      const { error: saveError } = await supabase
        .from('users')
        .update({ settings: { ...((row?.settings as Record<string, unknown>) ?? {}), theme: dark ? 'dark' : 'light' } })
        .eq('id', user.id);
      if (saveError) throw saveError;
      window.dispatchEvent(new Event('auth:refresh'));
    } catch {
      root.classList.toggle('dark', !dark);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {failed && <span role="alert" className="text-xs text-destructive">{t('nextThemeFailed')}</span>}
      <button
        type="button"
        onClick={toggle}
        disabled={saving}
        aria-label={t('nextTheme')}
        title={t('nextTheme')}
        className="hn-hit flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border text-foreground transition-colors hover:border-muted-foreground"
      >
        <svg aria-hidden viewBox="0 0 16 16" className="h-[15px] w-[15px] dark:hidden" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
          <path d="M13.5 9.8A5.8 5.8 0 0 1 6.2 2.5a5.8 5.8 0 1 0 7.3 7.3z" />
        </svg>
        <svg aria-hidden viewBox="0 0 16 16" className="hidden h-[15px] w-[15px] dark:block" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <circle cx="8" cy="8" r="3" />
          <path d="M8 1v1.6M8 13.4V15M1 8h1.6M13.4 8H15M3 3l1.1 1.1M11.9 11.9L13 13M13 3l-1.1 1.1M4.1 11.9L3 13" />
        </svg>
      </button>
    </>
  );
}
