'use client';

import type { ElementType } from 'react';
import { useTranslation } from 'react-i18next';
import { TrendingUp, DollarSign, Scissors, Rocket } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import type { EventType, UnifiedEvent } from './types';

const TYPE_ICONS: Record<EventType, ElementType> = {
  earnings: TrendingUp,
  dividends: DollarSign,
  splits: Scissors,
  ipo: Rocket,
};

const TYPE_LABELS = {
  earnings: 'calendarTypeEarnings',
  dividends: 'calendarTypeDividends',
  splits: 'calendarTypeSplits',
  ipo: 'calendarTypeIpo',
} as const satisfies Record<EventType, string>;

/**
 * One company logo in a month cell. A stock the user owns or follows gets a
 * primary ring, not emerald (DESIGN.md's One Signal Rule), and the label says
 * so in words too.
 */
export function LogoTile({ event, isMine, className }: { event: UnifiedEvent; isMine: boolean; className?: string }) {
  const { t } = useTranslation('tools');
  const Icon = TYPE_ICONS[event.type];
  const label = `${event.symbol}${event.name ? `, ${event.name}` : ''}. ${t(TYPE_LABELS[event.type])}${
    isMine ? `. ${t('calendarInYourPortfolio')}` : ''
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
        className={cn('rounded-md ring-1 ring-border/40', isMine && 'ring-2 ring-primary')}
      />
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
