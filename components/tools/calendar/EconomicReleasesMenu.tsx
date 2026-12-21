'use client';

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EconomyIcon } from '@/components/icons/economy';
import { ChevronDownIcon } from '@/components/icons/chevron';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Checkbox } from '@/components/ui/checkbox';
import { ECONOMIC_KIND_ORDER } from '@/lib/market-data/calendar-prefs';
import type { EconomicKind } from '@/lib/market-data/economic-kinds';
import { ECONOMIC_ICONS } from './EconomicEvents';

interface EconomicReleasesMenuProps {
  /** Economic releases shown; empty hides them all. */
  kinds: EconomicKind[];
  onChange: (kinds: EconomicKind[]) => void;
  /** Open on arrival: the economy hub's "Choose which releases" link lands here. */
  defaultOpen: boolean;
  /** The button that opens it, instead of the old page's. */
  trigger?: ReactNode;
}

/** People follow specific releases ("just the jobs report"), and the same picks decide which releases notify them. */
export function EconomicReleasesMenu({ kinds, onChange, defaultOpen, trigger }: EconomicReleasesMenuProps) {
  const { t } = useTranslation('tools');
  const selected = new Set(kinds);
  const toggleKind = (kind: EconomicKind) =>
    onChange(ECONOMIC_KIND_ORDER.filter((k) => (k === kind ? !selected.has(k) : selected.has(k))));

  return (
    <Popover defaultOpen={defaultOpen}>
      <PopoverTrigger asChild>
        {trigger ?? <Button variant="outline" className="max-sm:h-11">
          <EconomyIcon className="text-muted-foreground" aria-hidden />
          {t('calendarEconomicMenuTitle')}
          <span className="tabular-nums text-muted-foreground">{kinds.length}/{ECONOMIC_KIND_ORDER.length}</span>
          <ChevronDownIcon className="text-muted-foreground" aria-hidden />
        </Button>}
      </PopoverTrigger>
      {/* Capped to the room Radix measured: on a short screen the menu (opened on arrival from the economy hub) otherwise runs off the top. */}
      <PopoverContent align={trigger ? 'start' : 'end'} collisionPadding={8} className="w-72 p-3 max-h-[var(--radix-popover-content-available-height)] overflow-y-auto">
        <p className="text-sm font-semibold text-foreground">{t('calendarEconomicMenuTitle')}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{t('calendarEconomicMenuHint')}</p>
        <div className="mt-3 flex flex-col">
          {ECONOMIC_KIND_ORDER.map((kind) => {
            const Icon = ECONOMIC_ICONS[kind];
            return (
              <label
                key={kind}
                className="flex min-h-11 sm:min-h-9 cursor-pointer items-center gap-2.5 rounded-md px-1.5 text-sm text-foreground hover:bg-muted/50"
              >
                <Checkbox checked={selected.has(kind)} onCheckedChange={() => toggleKind(kind)} />
                <Icon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                {t(`economicName_${kind}`)}
              </label>
            );
          })}
        </div>
        <div className="mt-2 flex justify-between border-t border-border/50 pt-2 text-xs font-medium">
          <button
            type="button"
            onClick={() => onChange([...ECONOMIC_KIND_ORDER])}
            className="rounded px-1.5 py-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t('calendarEconomicSelectAll')}
          </button>
          <button
            type="button"
            onClick={() => onChange([])}
            className="rounded px-1.5 py-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t('calendarEconomicClear')}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
