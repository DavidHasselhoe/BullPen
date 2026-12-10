'use client';

import { ArrowDownIcon, ArrowUpIcon } from '@/components/icons/arrow';
import { PriceUpIcon } from '@/components/icons/price-up';
import { PriceDownIcon } from '@/components/icons/price-down';
import { HighLowIcon } from '@/components/icons/high-low';
import { HighLowFlippedIcon } from '@/components/icons/high-low-flipped';
import { LeaderboardIcon } from '@/components/icons/leaderboard';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { ALERT_TYPE_GROUPS, alertTypeLabel, groupLabel, type AlertType } from '@/types/alerts';

/** Shared per-condition icon language — also used by AlertCard for scannable row glyphs. */
export const ALERT_TYPE_ICON: Record<AlertType, React.ComponentType<{ className?: string }>> = {
  price_above:     ArrowUpIcon,
  price_below:     ArrowDownIcon,
  pct_change_up:   PriceUpIcon,
  pct_change_down: PriceDownIcon,
  near_52w_high:   HighLowIcon,
  near_52w_low:    HighLowFlippedIcon,
  all_time_high:   LeaderboardIcon,
};

interface Props {
  value: AlertType | null;
  onChange: (t: AlertType) => void;
}

export function AlertTypePicker({ value, onChange }: Props) {
  const { t } = useTranslation('alerts');

  return (
    <div className="space-y-3">
      {ALERT_TYPE_GROUPS.map(({ group, types }) => (
        <div key={group}>
          <div className="mb-1.5 px-0.5 text-xs text-muted-foreground">
            {groupLabel(group, t)}
          </div>
          <div className={cn('grid gap-2', types.length === 1 ? 'grid-cols-1' : 'grid-cols-2')}>
            {types.map((type) => {
              const Icon = ALERT_TYPE_ICON[type];
              const selected = value === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => onChange(type)}
                  className={cn(
                    'flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition-all',
                    selected
                      ? 'border-emerald-500/60 bg-emerald-500/[0.06] text-foreground'
                      : 'border-border/50 bg-card/30 text-muted-foreground hover:border-border hover:text-foreground'
                  )}
                  aria-pressed={selected}
                >
                  <Icon
                    className={cn('h-3.5 w-3.5 shrink-0', selected ? 'text-emerald-500' : 'text-muted-foreground')}
                  />
                  <span className="text-xs font-medium">{alertTypeLabel(type, t)}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
