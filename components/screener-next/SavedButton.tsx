'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SavedScreens } from '@/components/screener/SavedScreens';
import type { ScreenerFilterValues } from '@/components/screener/ScreenerFilters';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAuth } from '@/hooks/use-auth';
import { useScreenerFilterPresets, type ScreenerFilterPreset } from '@/hooks/use-screener-filter-presets';
import type { SavedScreenScope } from '@/lib/screener/saved-screen-limits';

/**
 * The header's "Save this screen": the old sidebar's saved screens (name,
 * reopen, the Pro morning alert, delete) in a popover. Signed in only, like
 * the sidebar.
 */
export function SavedButton({ filters, saveScope, onOpen }: { filters: ScreenerFilterValues; saveScope: SavedScreenScope; onOpen: (preset: ScreenerFilterPreset) => void }) {
  const { t } = useTranslation('tools');
  const { isAuthenticated } = useAuth();
  const { data: presets = [] } = useScreenerFilterPresets();
  const [open, setOpen] = useState(false);
  if (!isAuthenticated) return null;
  const hasFilters = Object.values(filters).some((v) => v !== '');

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className="hn-hit inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium text-foreground transition-colors hover:border-muted-foreground aria-expanded:border-foreground">
        <svg viewBox="0 0 16 16" aria-hidden className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"><path d="M4 2.5h8v11l-4-3-4 3z" /></svg>
        <span className="max-sm:sr-only">{hasFilters ? t('scrNextSaveScreen') : t('scrNextSavedScreens')}</span>
        {presets.length > 0 && <span className="tabular-nums text-muted-foreground">{presets.length}</span>}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(20rem,calc(100vw-2rem))] p-4">
        {presets.length === 0 && !hasFilters ? (
          <p className="text-sm text-muted-foreground">{t('scrNextSavedEmpty')}</p>
        ) : (
          <SavedScreens filters={filters} saveScope={saveScope} onOpen={(p) => { onOpen(p); setOpen(false); }} />
        )}
      </PopoverContent>
    </Popover>
  );
}
