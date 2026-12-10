'use client';

import { useTranslation } from 'react-i18next';
import { PinIcon } from '@/components/icons/pin';
import { PinOnIcon } from '@/components/icons/pin-on';
import { useUserSettings } from '@/hooks/use-user-settings';

const MAX_PINNED = 5;

export function PinToggleButton({ symbol }: { symbol: string }) {
  const { t } = useTranslation('navigation');
  const { pinnedTickers, updatePinnedTickers } = useUserSettings();
  const upper = symbol.toUpperCase();
  const isPinned = pinnedTickers.includes(upper);
  const atLimit = !isPinned && pinnedTickers.length >= MAX_PINNED;

  function toggle() {
    if (isPinned) updatePinnedTickers(pinnedTickers.filter((s) => s !== upper));
    else if (!atLimit) updatePinnedTickers([...pinnedTickers, upper]);
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={atLimit}
      aria-pressed={isPinned}
      title={atLimit ? t('pinToggleMaxTitle', { max: MAX_PINNED }) : isPinned ? t('navUnpin') : t('navPin')}
      className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
    >
      {/* Pin-on drawing + primary = pinned. Not emerald — DESIGN.md reserves emerald/red
          for gain/loss direction only, not general UI selection state. */}
      {isPinned ? <PinOnIcon className="h-4 w-4 shrink-0 text-primary" /> : <PinIcon className="h-4 w-4 shrink-0 text-muted-foreground" />}
      {isPinned ? t('navPinned') : t('navPin')}
    </button>
  );
}
