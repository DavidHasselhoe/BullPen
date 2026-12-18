'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useQuery } from '@tanstack/react-query';
import { ScreenerSearchBar } from '@/components/screener/ScreenerSearchBar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAuth } from '@/hooks/use-auth';
import { useCreateScreenerView, useDeleteScreenerView, useScreenerViews, useUpdateScreenerView, type ScreenerView } from '@/hooks/use-screener-views';
import type { ScreenerRow } from '@/app/api/screener/route';
import { Option, chev, slot } from './parts';

/**
 * Which companies the sentence is about. Besides the index groups: your own
 * lists (`list:<id>`, the old page's custom views) and companies picked by
 * name (`picked:AAPL,MSFT`, the old cherry-pick search).
 */
export const pickedOf = (scope: string) => (scope.startsWith('picked:') ? scope.slice(7).split(',').filter(Boolean) : []);
export const listIdOf = (scope: string) => (scope.startsWith('list:') ? scope.slice(5) : null);

export function scopeLabel(t: TFunction, scope: string, lists: ScreenerView[]): string {
  const picked = pickedOf(scope);
  if (picked.length) return t('scrNextScope_picked');
  const id = listIdOf(scope);
  if (id) return t('scrNextScope_list', { name: lists.find((l) => l.id === id)?.name ?? t('scrNextListFallback') });
  return t(`scrNextScope_${scope}`);
}

const smallBtn =
  'hn-hit inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium text-foreground transition-colors hover:border-muted-foreground disabled:opacity-50';

export function ScopeSlot({ scope, scopes, onScope }: { scope: string; scopes: string[]; onScope: (scope: string) => void }) {
  const { t } = useTranslation('tools');
  const { isAuthenticated } = useAuth();
  const { data: lists = [] } = useScreenerViews();
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const text = scopeLabel(t, scope, lists);
  const pickedOn = pickedOf(scope).length > 0;
  const go = (s: string) => { onScope(s); setOpen(false); };

  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setPicking(false); }}>
      <PopoverTrigger className={slot} aria-label={`${t('scrNextScopeLabel')}: ${text}`}>{text}{chev}</PopoverTrigger>
      <PopoverContent align="start" className={picking ? 'w-[min(26rem,calc(100vw-2rem))] p-4' : 'w-[min(18rem,calc(100vw-2rem))] p-1.5'}>
        {picking ? (
          <Picker scope={scope} lists={lists} onScope={onScope} onBack={() => setPicking(false)} />
        ) : (
          <div role="group" aria-label={t('scrNextScopeLabel')} className="flex flex-col">
            {scopes.map((s) => <Option key={s} on={s === scope} onClick={() => go(s)}>{t(`scrNextScope_${s}`)}</Option>)}
            {lists.length > 0 && <Heading>{t('scrNextYourLists')}</Heading>}
            {lists.map((l) => <Option key={l.id} on={scope === `list:${l.id}`} onClick={() => go(`list:${l.id}`)}>{l.name}</Option>)}
            <div className="mt-1 border-t border-border pt-1">
              <Option on={pickedOn} onClick={() => setPicking(true)}>{pickedOn ? text : t('scrNextPickByName')}</Option>
              {listIdOf(scope) && <Option on={false} onClick={() => setPicking(true)}>{t('scrNextEditList')}</Option>}
              {!isAuthenticated && <p className="px-3 pb-2 pt-1 text-xs text-muted-foreground">{t('scrNextListsSignedOut')}</p>}
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return <p className="mt-1 border-t border-border px-3 pb-1 pt-2.5 text-xs font-medium text-muted-foreground">{children}</p>;
}

/**
 * Pick companies by name, or change one of your lists. Picked companies can
 * be kept as a list; a list can be deleted. Every failed save says so here.
 */
function Picker({ scope, lists, onScope, onBack }: { scope: string; lists: ScreenerView[]; onScope: (s: string) => void; onBack: () => void }) {
  const { t } = useTranslation('tools');
  const { isAuthenticated } = useAuth();
  const createList = useCreateScreenerView();
  const updateList = useUpdateScreenerView();
  const deleteList = useDeleteScreenerView();
  const [error, setError] = useState<string | null>(null);
  const [naming, setNaming] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  // Opening the picker is asking to type a name: put the cursor there.
  useEffect(() => { searchRef.current?.querySelector('input')?.focus(); }, []);
  const list = lists.find((l) => l.id === listIdOf(scope));
  const value = list ? list.tickers : pickedOf(scope);

  // Every company, so a name finds its ticker. The same cache the old page fills.
  const { data: universe = [] } = useQuery({
    queryKey: ['screener-universe'],
    queryFn: async () => {
      const res = await fetch('/api/screener?scope=all&live=1');
      if (!res.ok) throw new Error('Failed to load companies');
      return ((await res.json()).results ?? []) as ScreenerRow[];
    },
    staleTime: 10 * 60 * 1000,
  });

  const change = async (next: string[]) => {
    setError(null);
    if (!list) { onScope(next.length ? `picked:${next.join(',')}` : 'sp500'); return; }
    try { await updateList.mutateAsync({ id: list.id, tickers: next }); } catch { setError(t('scrNextListSaveError')); }
  };
  const save = async () => {
    const name = (nameRef.current?.value ?? '').trim();
    if (!name) return;
    setError(null);
    try {
      const made = await createList.mutateAsync({ name, tickers: value });
      setNaming(false);
      onScope(`list:${made.id}`);
    } catch { setError(t('scrNextListSaveError')); }
  };
  const remove = async () => {
    if (!list) return;
    setError(null);
    try { await deleteList.mutateAsync(list.id); onScope('sp500'); } catch { setError(t('scrNextListDeleteError')); setConfirming(false); }
  };

  return (
    <div>
      <button type="button" onClick={onBack} className="hn-hit mb-3 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
        <svg viewBox="0 0 16 16" aria-hidden className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 3.5 5.5 8l4.5 4.5" /></svg>
        {t('scrNextBack')}
      </button>
      <p className="mb-2 text-sm font-medium text-foreground">{list ? list.name : t('scrNextPickByName')}</p>
      <div ref={searchRef}><ScreenerSearchBar universe={universe} value={value} onChange={change} placeholder={t('scrNextPickPlaceholder')} /></div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!list && isAuthenticated && value.length > 0 && (naming ? (
          <form className="flex w-full gap-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <input
              ref={nameRef}
              autoFocus
              maxLength={60}
              aria-label={t('scrNextListName')}
              placeholder={t('scrNextListName')}
              className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-transparent px-3 text-sm text-foreground outline-none focus:border-foreground"
            />
            <button type="submit" disabled={createList.isPending} className={smallBtn}>{t('scrNextListSave')}</button>
          </form>
        ) : (
          <button type="button" onClick={() => setNaming(true)} className={smallBtn}>{t('scrNextKeepAsList')}</button>
        ))}
        {list && (confirming ? (
          <>
            <span className="mr-auto text-xs text-muted-foreground">{t('scrNextDeleteListConfirm')}</span>
            <button type="button" autoFocus onClick={remove} disabled={deleteList.isPending} className={`${smallBtn} text-destructive`}>{t('scrNextDeleteList')}</button>
            <button type="button" onClick={() => setConfirming(false)} className={smallBtn}>{t('scrNextCancel')}</button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} className={smallBtn}>{t('scrNextDeleteList')}</button>
        ))}
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
    </div>
  );
}
