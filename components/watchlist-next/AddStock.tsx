'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckIcon } from '@/components/icons/check';
import { PlusIcon } from '@/components/icons/plus';
import { SearchIcon } from '@/components/icons/search';
import { useInstantSearch } from '@/hooks/use-symbol-index';
import { cn } from '@/lib/utils';

export interface Pick {
  ticker: string;
  name: string;
}

/** "Add a stock": the old page's search, from the local catalogue first. Arrows, Enter and Escape work. */
export function AddStock({ watched, onAdd }: { watched: Set<string>; onAdd: (pick: Pick) => void }) {
  const { t } = useTranslation('watchlist');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const { results: found, isSettled } = useInstantSearch(query, 6);
  const results = found ?? [];

  const add = (r: Pick) => {
    onAdd(r);
    setQuery('');
    setOpen(false);
  };
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') return setOpen(false);
    if (!open || results.length === 0) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setHighlight((h) => (h + 1) % results.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHighlight((h) => (h - 1 + results.length) % results.length); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const r = results[Math.min(highlight, results.length - 1)];
      if (r && !watched.has(r.ticker)) add(r);
    }
  };

  return (
    <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
      <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input
        value={query}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); setHighlight(0); }}
        onKeyDown={onKey}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        role="combobox"
        aria-label={t('wlNextAddLabel')}
        aria-expanded={open && results.length > 0}
        aria-controls="wl-add-results"
        aria-activedescendant={open && results[highlight] ? `wl-add-${results[highlight].ticker}` : undefined}
        placeholder={t('watchlistSearchPlaceholder')}
        className="h-9 w-full rounded-lg border border-input bg-card pl-8 pr-2.5 text-[13px] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30 max-sm:text-base pointer-coarse:h-11"
      />
      {open && query.trim() && (results.length > 0 || isSettled) && (
        <div id="wl-add-results" role="listbox" className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-xl border border-border bg-popover shadow-[0_12px_32px_-12px_oklch(0_0_0/0.25)] sm:min-w-80">
          {results.length === 0 ? (
            <p className="px-3 py-2.5 text-sm text-muted-foreground">{t('watchlistSearchNoMatches', { query: query.trim() })}</p>
          ) : results.map((r, i) => {
            const has = watched.has(r.ticker);
            return (
              <button
                key={r.ticker}
                id={`wl-add-${r.ticker}`}
                type="button"
                role="option"
                aria-selected={i === highlight}
                disabled={has}
                onMouseDown={() => !has && add(r)}
                onMouseEnter={() => setHighlight(i)}
                className={cn('flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-sm', i === highlight && 'bg-accent', has && 'cursor-default')}
              >
                <span className="min-w-12 font-mono font-medium text-foreground">{r.ticker}</span>
                {/* clamp-ok: a company name in a one-line result row */}
                <span className="flex-1 truncate text-muted-foreground">{r.name}</span>
                {has
                  ? <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground"><CheckIcon className="h-3.5 w-3.5" aria-hidden />{t('watchlistSearchAdded')}</span>
                  : <PlusIcon className="h-3.5 w-3.5 shrink-0 text-foreground" aria-hidden />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
