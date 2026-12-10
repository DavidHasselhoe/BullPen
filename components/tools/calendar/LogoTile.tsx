'use client';

import type { ElementType } from 'react';
import { useTranslation } from 'react-i18next';
import { EarningsIcon } from '@/components/icons/earnings';
import { DividendsIcon } from '@/components/icons/dividends';
import { SplitIcon } from '@/components/icons/split';
import { IpoIcon } from '@/components/icons/ipo';
import { cn } from '@/lib/utils';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { StockMark, type StockRelation } from '@/components/company/StockMark';
import type { EventType, UnifiedEvent } from './types';

const TYPE_ICONS: Record<EventType, ElementType> = {
  earnings: EarningsIcon,
  dividends: DividendsIcon,
  splits: SplitIcon,
  ipo: IpoIcon,
};

const TYPE_LABELS = {
  earnings: 'calendarTypeEarnings',
  dividends: 'calendarTypeDividends',
  splits: 'calendarTypeSplits',
  ipo: 'calendarTypeIpo',
} as const satisfies Record<EventType, string>;

/**
 * One company logo in a month cell. A stock the user owns or watches gets the
 * app-wide mark (StockMark), and the label says so in words too.
 */
export function LogoTile({ event, relation, className }: { event: UnifiedEvent; relation: StockRelation | null; className?: string }) {
  const { t } = useTranslation('tools');
  const Icon = TYPE_ICONS[event.type];
  const label = `${event.symbol}${event.name ? `, ${event.name}` : ''}. ${t(TYPE_LABELS[event.type])}${
    relation ? `. ${t(relation === 'owned' ? 'common:stockOwned' : 'common:stockWatched')}` : ''
  }`;

  return (
    <span className={cn('relative flex shrink-0 leading-none', className)} title={label}>
      <CompanyLogo
        name={event.name || event.symbol}
        ticker={event.symbol}
        logoUrl={event.logoUrl}
        size={20}
        loading="eager"
        decorative
        className="rounded-md ring-1 ring-border/40"
      />
      {relation && (
        <span className="absolute -left-1 -top-1 flex">
          <StockMark kind={relation} size={12} />
        </span>
      )}
      {/* Non-earnings types get a tiny corner glyph so a mixed day stays
          readable: colour alone would not do it. */}
      {event.type !== 'earnings' && (
        <span
          aria-hidden
          className="absolute -bottom-0.5 -right-0.5 flex h-2.5 w-2.5 items-center justify-center rounded-full bg-background ring-1 ring-border/60"
        >
          <Icon className="h-[7px] w-[7px] text-muted-foreground" />
        </span>
      )}
      <span className="sr-only">{label}</span>
    </span>
  );
}
