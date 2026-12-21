'use client';

// The new tools page (direction A from the Tools board, 2026-12-21): eleven
// questions, each with its answer or what you get, instead of eleven cards.
// Served at /tools while the Paper and Night preview is on (middleware.ts).

import Link from 'next/link';
import { useId, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { SavedDivePreview } from '@/app/api/ai/deep-dive/route';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { primaryButton } from '@/components/academy-next/shared';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { useMarketMovers } from '@/components/discover-next/data';
import { textLink } from '@/components/holdings-next/UpCard';
import { ArrowRightIcon } from '@/components/icons/arrow';
import { Skeleton } from '@/components/ui/skeleton';
import { useAlerts } from '@/hooks/use-alerts';
import { useAuth } from '@/hooks/use-auth';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { trackEvent } from '@/lib/analytics/track';
import { todayET } from '@/lib/dates/calendar-format';
import type { HubAnswers } from '@/lib/tools/hub-answers';
import { TOOLS } from '@/lib/tools/tools-config';
import { cn } from '@/lib/utils';
import { BullBadge, ToolFrame } from './parts';

/** Tool ids in reading order, grouped by what the question is about. Ask Bull is the box at the end. */
const GROUPS = [
  { id: 'market', tools: ['heatmap', 'calendar', 'economy'] },
  { id: 'company', tools: ['compare', 'deep-dive', 'screener'] },
  { id: 'money', tools: ['buy-here', 'dividend', 'portfolio-builder', 'alerts'] },
] as const;

const byId = new Map(TOOLS.map((tool) => [tool.id, tool]));

export function HubNext({ answers }: { answers: HubAnswers }) {
  const { t } = useTranslation('tools');
  return (
    <ToolFrame title={t('toolsPageTitle')} back={false}>
      <section className="pb-2 pt-6 sm:pt-10">
        <p className="hn-headline max-w-[880px] text-balance">{t('hubNextHeadline')}</p>
        <p className="mt-4 max-w-[60ch] text-pretty text-[15px] leading-[1.55] text-(--body) sm:text-base">{t('hubNextSub')}</p>
      </section>

      {GROUPS.map((group) => (
        <section key={group.id} aria-labelledby={`hub-${group.id}`} className="mt-10 sm:mt-14">
          <h2 id={`hub-${group.id}`} className="font-(family-name:--font-display) pb-3 text-2xl font-medium tracking-[-0.015em] sm:text-[28px]">{t(`hubNextGroup_${group.id}`)}</h2>
          <ul className="border-t border-border">
            {group.tools.map((id) => <Row key={id} id={id} answers={answers} />)}
          </ul>
        </section>
      ))}

      <AskBox />
    </ToolFrame>
  );
}

/** One question, its answer, and the tool that goes deeper. The whole line is the link. */
function Row({ id, answers }: { id: string; answers: HubAnswers }) {
  const { t } = useTranslation('tools');
  const tool = byId.get(id);
  if (!tool) return null;
  return (
    <li className="border-b border-border">
      <Link
        href={tool.href}
        onClick={() => trackEvent('tools_question_opened', { tool: id })}
        className="group grid min-h-[76px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 rounded-lg py-4 md:grid-cols-[minmax(0,1.05fr)_minmax(0,1.25fr)_9.5rem_auto] md:gap-x-6"
      >
        <span className="col-start-1 row-start-1 text-pretty text-lg font-medium leading-snug sm:text-xl">{t(`hubNextQ_${id}`)}</span>{' '}
        <span className="col-span-full row-start-2 text-pretty text-[15px] leading-normal text-(--body) md:col-span-1 md:col-start-2 md:row-start-1 md:text-base">
          <Answer id={id} answers={answers} />
        </span>{' '}
        <span className="col-span-full row-start-3 text-[13px] text-muted-foreground md:col-span-1 md:col-start-3 md:row-start-1">{tool.name}</span>
        <ArrowRightIcon className="h-4 w-4 text-muted-foreground transition-[transform,color] duration-200 group-hover:translate-x-0.5 group-hover:text-foreground motion-reduce:transition-none col-start-2 row-start-1 md:col-start-4" aria-hidden />
      </Link>
    </li>
  );
}

const Fig = ({ children }: { children: ReactNode }) => (
  <span className="font-(family-name:--font-display) text-[22px] leading-none tracking-[-0.01em] text-foreground tabular-nums lining-nums">{children}</span>
);

/** The live answer where there is one, else one line on what the tool does. Never a number we don't have. */
function Answer({ id, answers }: { id: string; answers: HubAnswers }) {
  const { t } = useTranslation('tools');
  const locale = useIntlLocale();
  const usd = (n: number) => n.toLocaleString(locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  const day = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString(locale, { weekday: 'long', timeZone: 'UTC' });
  /** A sentence that opens with its figure: "{{fig}} in the past year." */
  const withFig = (key: string, fig: string, vars = {}) => {
    const [before, after] = t(key, { ...vars, fig: '|' }).split('|');
    return <>{before}<Fig>{fig}</Fig>{after}</>;
  };

  if (id === 'heatmap') return <MarketAnswer day={day} withFig={withFig} />;
  if (id === 'deep-dive') return <DiveAnswer />;
  if (id === 'alerts') return <AlertsAnswer />;
  if (id === 'calendar' && answers.reports.length) {
    const [a, b] = answers.reports;
    if (!b) return t('hubNextA_calendar_one', { a: a.name, day: day(a.date) });
    return a.date === b.date
      ? t('hubNextA_calendar_same', { a: a.name, b: b.name, day: day(a.date) })
      : t('hubNextA_calendar_two', { a: a.name, dayA: day(a.date), b: b.name, dayB: day(b.date) });
  }
  if (id === 'economy' && answers.inflation != null) return withFig('hubNextA_economy_live', `${answers.inflation.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
  if (id === 'compare' && answers.health) {
    const [a, b] = answers.health;
    return t('hubNextA_compare_live', { a: a.name, av: a.score, b: b.name, bv: b.score });
  }
  if (id === 'buy-here' && answers.bought != null) return withFig('hubNextA_buy-here_live', usd(answers.bought), { amount: usd(10_000) });
  if (id === 'dividend' && answers.dividend != null) return t('hubNextA_dividend_live', { pays: usd(answers.dividend), amount: usd(10_000) });
  return t(`hubNextA_${id}`);
}

/** How many of the big companies rose, from the same list Discover's movers use. */
function MarketAnswer({ day, withFig }: { day: (date: string) => string; withFig: (key: string, fig: string, vars?: object) => ReactNode }) {
  const { t } = useTranslation('tools');
  const { data, isPending } = useMarketMovers();
  if (isPending) return <Skeleton className="inline-block h-5 w-64 max-w-full align-middle" />;
  const m = data?.movers;
  if (!m?.asOf || m.up == null || m.down == null || !m.ranked) return t('hubNextA_heatmap');
  const when = m.asOf !== todayET() ? 'last' : m.session === 'live' ? 'now' : 'today';
  return (
    <>
      {withFig(`hubNextA_heatmap_${when}`, t('hubNextOf', { up: m.up, total: m.ranked }), { day: day(m.asOf) })}
      {/* The sentence already says it; the bar is the same split at a glance. */}
      <span className="mt-2 flex h-1.5 max-w-60 gap-0.5" aria-hidden>
        <span className="rounded-full bg-gain" style={{ width: `${(m.up / m.ranked) * 100}%` }} />
        <span className="rounded-full bg-loss" style={{ width: `${(m.down / m.ranked) * 100}%` }} />
      </span>
    </>
  );
}

/** Your newest saved report, else what a report holds. Same key and endpoint as the Deep Dive page. */
function DiveAnswer() {
  const { t } = useTranslation('tools');
  const { isAuthenticated } = useAuth();
  const locale = useIntlLocale();
  const { data } = useQuery<{ dives: SavedDivePreview[] }>({
    queryKey: ['deep-dive-list'],
    queryFn: () => fetch('/api/ai/deep-dive').then((r) => r.json()),
    staleTime: 30_000,
    enabled: isAuthenticated,
  });
  const latest = data?.dives?.[0];
  if (!latest) return t('hubNextA_deep-dive');
  return (
    <span className="inline-flex items-center gap-2.5">
      <CompanyLogo size={24} ticker={latest.symbol} name={latest.companyName ?? latest.symbol} className="shrink-0" />
      <span>
        {t('hubNextA_deep-dive_latest', {
          name: latest.companyName ?? latest.symbol,
          date: new Date(latest.createdAt).toLocaleDateString(locale, { month: 'long', day: 'numeric' }),
        })}
      </span>
    </span>
  );
}

/** How many stocks you have an alert on, else what an alert is. */
function AlertsAnswer() {
  const { t } = useTranslation('tools');
  const { alerts } = useAlerts();
  const watched = [...new Map(alerts.filter((a) => a.isActive).map((a) => [a.symbol, a])).values()];
  if (watched.length === 0) return t('hubNextA_alerts');
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="flex shrink-0 -space-x-1.5" aria-hidden>
        {watched.slice(0, 3).map((a) => (
          <CompanyLogo key={a.symbol} size={24} ticker={a.symbol} name={a.companyName ?? a.symbol} className="ring-2 ring-background" />
        ))}
      </span>
      <span>{t('hubNextA_alerts_active', { count: watched.length })}</span>
    </span>
  );
}

/** Anything the list doesn't cover goes to Bull, in the reader's own words. */
function AskBox() {
  const { t } = useTranslation('tools');
  const { open } = useAIPanel();
  const id = useId();
  const [text, setText] = useState('');
  return (
    <section aria-labelledby={`${id}-h`} className="hn-stage mt-12 flex flex-col gap-5 p-5 sm:mt-16 sm:p-7 md:flex-row md:items-center md:justify-between">
      <div className="flex items-start gap-3.5">
        <BullBadge />
        <div>
          <h2 id={`${id}-h`} className="font-(family-name:--font-display) text-xl font-medium leading-tight tracking-[-0.01em] sm:text-[22px]">{t('hubNextAskTitle')}</h2>
          <p className="mt-1 text-sm text-(--body)">
            {t('hubNextAskSub')} <Link href="/tools/ai-chat" className={textLink}>{t('hubNextAskFull')}</Link>
          </p>
        </div>
      </div>
      <form
        className="flex gap-2 md:w-[520px]"
        onSubmit={(e) => {
          e.preventDefault();
          const query = text.trim();
          trackEvent('tools_ask_bull', { empty: !query });
          open(query ? { query } : undefined);
          setText('');
        }}
      >
        <label htmlFor={`${id}-q`} className="sr-only">{t('hubNextAskLabel')}</label>
        <input
          id={`${id}-q`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          autoComplete="off"
          placeholder={t('hubNextAskPlaceholder')}
          className="h-12 min-w-0 flex-1 rounded-xl border border-border bg-background px-3.5 text-base text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
        />
        <button type="submit" className={cn(primaryButton, 'hn-ai h-12 rounded-xl')}>{t('hubNextAskButton')}</button>
      </form>
    </section>
  );
}
