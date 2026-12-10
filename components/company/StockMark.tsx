'use client';

import { useTranslation } from 'react-i18next';
import type { IconComponent } from '@/components/icons/create-icon';
import { WatchlistOnIcon } from '@/components/icons/watchlist-on';
import { CalendarIcon } from '@/components/icons/calendar';
import { CheckIcon } from '@/components/icons/check';
import { cn } from '@/lib/utils';

export type StockRelation = 'owned' | 'watched';
/** 'yours' counts owned and watched together, so it has no icon of its own. */
export type StockMarkKind = StockRelation | 'yours' | 'earnings';

const ICONS: Record<StockMarkKind, IconComponent | null> = {
  owned: CheckIcon,
  watched: WatchlistOnIcon,
  yours: null,
  earnings: CalendarIcon,
};

/**
 * The app's one sign for a stock's link to the reader: a white pill, with a check for
 * a stock they own and a bookmark for one they watch. "Reports earnings soon" is a
 * black square, so the two never mix up. Each carries its own contrasting edge and
 * fixed black and white, so it reads on a light page, a dark page, a logo and every
 * heatmap colour. Icon only unless `label` is given; then say the meaning elsewhere.
 */
export function StockMark({ kind, size, label }: { kind: StockMarkKind; size: number; label?: string }) {
  const Icon = ICONS[kind];
  const icon = Math.round(size * 0.7);
  return (
    <span
      aria-hidden={!label}
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-1 whitespace-nowrap font-sans text-[11px] font-semibold leading-none',
        kind === 'earnings'
          ? 'rounded-[3px] bg-black text-white ring-1 ring-white'
          : 'rounded-full bg-white text-black ring-1 ring-black/70'
      )}
      style={{ height: size, minWidth: size, padding: label ? `0 7px 0 ${Icon ? 5 : 7}px` : 0 }}
    >
      {Icon && (
        <Icon
          aria-hidden
          style={{ width: icon, height: icon }}
        />
      )}
      {label}
    </span>
  );
}

/** "You own it" or "Watching", spelled out. `compact` keeps only the icon on a phone, for rows with no room. */
export function StockRelationTag({ relation, compact }: { relation: StockRelation; compact?: boolean }) {
  const { t } = useTranslation('common');
  const label = t(relation === 'owned' ? 'stockOwned' : 'stockWatched');
  const tag = <StockMark kind={relation} size={18} label={label} />;
  if (!compact) return tag;
  return (
    <>
      <span className="flex shrink-0 sm:hidden" title={label}>
        <StockMark kind={relation} size={16} />
        <span className="sr-only">{label}</span>
      </span>
      <span className="hidden shrink-0 sm:flex">{tag}</span>
    </>
  );
}
