'use client';

import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronRightIcon } from '@/components/icons/chevron';
import { homePanel } from '@/components/dashboard/HomeSection';
import { todayET } from '@/lib/dates/calendar-format';
import { cn } from '@/lib/utils';
import { YEAR_HOME_UNTIL, YEAR_LIVE } from '@/lib/year/year-story';

const noop = () => () => {};

/** Home's way in to /2026, from launch until the end of January. */
export function YearLink() {
  const { t } = useTranslation('year');
  if (!useSyncExternalStore(noop, () => YEAR_LIVE && todayET() <= YEAR_HOME_UNTIL, () => false)) return null;
  return (
    <Link
      href="/2026"
      className={cn(homePanel, 'flex min-h-14 items-center justify-between gap-4 px-5 py-3 transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}
    >
      <span>
        <span className="block text-sm font-semibold">{t('pickTitle')}</span>
        <span className="block text-sm text-muted-foreground">{t('homeLink')}</span>
      </span>
      <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  );
}
