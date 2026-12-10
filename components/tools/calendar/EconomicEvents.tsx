'use client';

import type { ElementType } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { EventJobsIcon } from '@/components/icons/event-jobs';
import { EventInflationIcon } from '@/components/icons/event-inflation';
import { SectorIndustrialsIcon } from '@/components/icons/sector-industrials';
import { FedIcon } from '@/components/icons/fed';
import { EconomyIcon } from '@/components/icons/economy';
import { CashIcon } from '@/components/icons/cash';
import { LinkOutIcon } from '@/components/icons/link-out';
import { ChartLineIcon } from '@/components/icons/chart-line';
import { MembersIcon } from '@/components/icons/members';
import { AcademyIcon } from '@/components/icons/academy';
import { PlayIcon } from '@/components/icons/play';
import { CalendarResult } from '@/components/economy/CalendarResult';
import { cn } from '@/lib/utils';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { useClock } from '@/hooks/use-clock';
import { useEntitlements } from '@/hooks/use-entitlements';
import {
  ECONOMIC_KINDS,
  BIG_FOUR_LESSON,
  fmtReleaseTimeForViewer,
  economyHref,
  type EconomicEvent,
  type EconomicKind,
} from '@/lib/market-data/economic-kinds';

export const ECONOMIC_ICONS: Record<EconomicKind, ElementType> = {
  jobs: EventJobsIcon,
  cpi: EventInflationIcon,
  ppi: SectorIndustrialsIcon,
  jolts: EventJobsIcon,
  claims: MembersIcon,
  fomc: FedIcon,
  gdp: EconomyIcon,
  pce: CashIcon,
};

/**
 * Neutral on purpose: a release is not good or bad news until it lands, and
 * emerald/red are reserved for gain/loss (DESIGN.md One Signal Rule).
 */
const CHIP = 'border border-border/70 bg-foreground/[0.04] text-foreground';

/** Month-cell chip: icon, plus the short name where there is room. */
export function EconomicChip({ event }: { event: EconomicEvent }) {
  const { t } = useTranslation('tools');
  const Icon = ECONOMIC_ICONS[event.kind];
  return (
    <span className={cn('flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-medium leading-tight', CHIP)}>
      <Icon className="h-3 w-3 shrink-0" aria-hidden />
      <span className="hidden sm:inline">{t(`economicShort_${event.kind}`)}</span>
    </span>
  );
}

/** Full row for the day panel: what it is, when, why it matters, where to read or watch it. */
export function EconomicDetailRow({ event }: { event: EconomicEvent }) {
  const { t } = useTranslation('tools');
  const { t: tEconomy } = useTranslation('economy');
  useClock(); // re-render when the time zone or 12/24h clock changes
  const meta = ECONOMIC_KINDS[event.kind];
  const Icon = ECONOMIC_ICONS[event.kind];
  const { isPro } = useEntitlements();
  const lessonTitle = (href: string) => t(href === BIG_FOUR_LESSON ? 'economicLessonBigFour' : 'economicLessonRates');

  return (
    <div className="flex gap-3 py-3">
      <span className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', CHIP)}>
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <h3 className="text-base font-semibold leading-snug text-foreground">
            {t(`economicName_${event.kind}`, meta.name)}
            {event.detail && <span className="text-sm font-normal text-muted-foreground"> · {event.detail}</span>}
          </h3>
          <p className="text-xs tabular-nums text-muted-foreground">
            {fmtReleaseTimeForViewer(event.release_at, t)}
          </p>
        </div>
        {event.has_projections && (
          <span className="inline-block rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
            {t('economicProjections')}
          </span>
        )}
        <CalendarResult event={event} />
        <p className="text-sm leading-relaxed text-muted-foreground">{t(`economicWhy_${event.kind}`)}</p>
        {/* Closed for everyone: the line above already says why it matters (DESIGN.md's no-static-text-walls rule). */}
        <Accordion type="single" collapsible>
          <AccordionItem value="explain" className="border-b-0">
            <AccordionTrigger className="flex-none justify-start gap-1 py-3 sm:py-1 text-xs font-medium text-foreground/85 hover:no-underline hover:text-primary">
              {t('economicExplainTrigger')}
            </AccordionTrigger>
            <AccordionContent className="space-y-2.5 pb-1 pt-1">
              {(['What', 'Why', 'Watch'] as const).map((part) => (
                <div key={part}>
                  <p className="text-xs font-semibold text-foreground">{t(`economicExplainHeading${part}`)}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{t(`economicExplain${part}_${event.kind}`)}</p>
                </div>
              ))}
            </AccordionContent>
          </AccordionItem>
        </Accordion>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-xs font-medium">
          <a
            href={meta.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 text-foreground/85 hover:text-primary focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t('economicReadRelease', { source: meta.sourceName })}
            <LinkOutIcon className="h-3 w-3" aria-hidden />
          </a>
          {meta.watchUrl && (
            <a
              href={meta.watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-foreground/85 hover:text-primary focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <PlayIcon className="h-3 w-3" aria-hidden />
              {t('economicWatchLive')}
            </a>
          )}
          {economyHref(event.kind) && (
            <Link
              href={economyHref(event.kind)!}
              className="inline-flex items-center gap-1 text-foreground/85 hover:text-primary focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ChartLineIcon className="h-3 w-3" aria-hidden />
              {tEconomy('calendarSeeHistory')}
            </Link>
          )}
          <Link
            href={meta.lessonHref}
            className="inline-flex items-center gap-1 text-muted-foreground hover:text-primary focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <AcademyIcon className="h-3 w-3" aria-hidden />
            {t('economicLessonLink', { title: lessonTitle(meta.lessonHref) })}
          </Link>
          {meta.deeperLessonHref && (
            <Link
              href={meta.deeperLessonHref}
              className="inline-flex items-center gap-1 text-muted-foreground hover:text-primary focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t('economicGoDeeper', { title: lessonTitle(meta.deeperLessonHref) })}
              {!isPro && (
                <span className="rounded bg-muted px-1 py-px text-xs font-semibold uppercase leading-none tracking-wide text-muted-foreground">
                  {t('economicProBadge')}
                </span>
              )}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
