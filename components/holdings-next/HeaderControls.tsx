'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/hooks/use-auth';
import type { CurrencyCode } from '@/lib/currency/currency-conversion';
import { cn } from '@/lib/utils';
import { saveSetting } from './save-setting';

/** A few short choices side by side, one of them on. */
export function Segment<T extends string>({ label, options, names, value, onChange }: {
  label: string;
  options: readonly T[];
  /** What each option is called. Left out, an option is its own name. */
  names?: Record<T, string>;
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-[9px] bg-secondary p-[3px]">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          aria-pressed={o === value}
          onClick={() => onChange(o)}
          className={cn(
            'hn-hit h-[30px] rounded-[7px] px-3 text-xs font-medium transition-colors',
            o === value ? 'bg-(--segment-on) text-foreground' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {names?.[o] ?? o}
        </button>
      ))}
    </div>
  );
}

/** Dollars or the reader's own currency. Phones get one button that swaps: both names don't fit in the header's one row. */
export function CurrencySwitch({ home, value, onChange }: { home: CurrencyCode; value: CurrencyCode; onChange: (next: CurrencyCode) => void }) {
  const { t } = useTranslation('holdings');
  const other = value === 'USD' ? home : 'USD';
  const swap = t('nextCurrencySwitch', { currency: other });
  return (
    <>
      <div className="max-sm:hidden"><Segment label={t('nextCurrency')} options={['USD', home]} value={value} onChange={onChange} /></div>
      <button
        type="button"
        onClick={() => onChange(other)}
        aria-label={`${value}. ${swap}`}
        title={swap}
        className="hn-hit h-9 rounded-lg border border-border px-2 text-xs font-medium text-foreground transition-colors hover:border-muted-foreground sm:hidden"
      >
        {value}
      </button>
    </>
  );
}

/**
 * The browser fades the page as one picture. Animating the colours themselves
 * leaves every control with its own hover transition behind, text gone meanwhile.
 */
function setDark(dark: boolean) {
  const apply = () => { document.documentElement.classList.toggle('dark', dark); };
  if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) apply();
  else document.startViewTransition(apply);
}

/** Light or dark, saved to the account like the switch in Settings. */
export function ThemeButton() {
  const { t } = useTranslation('holdings');
  const { user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const toggle = async () => {
    if (!user) return;
    const dark = !document.documentElement.classList.contains('dark');
    // Switch at once, save behind it, and switch back if the save fails.
    setDark(dark);
    setFailed(false);
    setSaving(true);
    try {
      await saveSetting(user.id, { theme: dark ? 'dark' : 'light' });
    } catch {
      setDark(!dark);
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
