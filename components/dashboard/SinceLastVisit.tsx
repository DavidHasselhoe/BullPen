'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { CloseIcon } from '@/components/icons/close';
import { HomeSection, homePanel } from '@/components/dashboard/HomeSection';
import { Change } from '@/components/dashboard/MoverRow';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { displayCompanyName } from '@/lib/market-data/company-name';
import { useAuth } from '@/hooks/use-auth';
import { useHomePortfolio } from '@/hooks/use-home-portfolio';
import { useUserSettings } from '@/hooks/use-user-settings';
import { slugToAssetPath } from '@/lib/assets/asset-type';
import { addDays, todayET } from '@/lib/dates/calendar-format';
import { intlLocale } from '@/lib/dates/clock';
import { trackEvent } from '@/lib/analytics/track';
import { cn } from '@/lib/utils';
import type { SinceResponse } from '@/app/api/home/since/route';

const DISMISS_KEY = 'home-since-dismissed';
/** Below this, nothing moved enough to be worth a card. */
const MIN_MOVE_PCT = 1;

const noop = () => () => {};
const dismissedToday = () => localStorage.getItem(DISMISS_KEY) === todayET();

/** Past this many stocks the list folds to its first SHOW_COLLAPSED rows. */
const COLLAPSE_OVER = 8;
const SHOW_COLLAPSED = 6;

/**
 * "Since Tuesday": the person was away for at least one full session, so
 * Home opens with how their stocks did over the whole gap: how many rose,
 * then every stock they own or watch as a labelled row, best to worst, with
 * its move since that day's close and a bar from zero. Owned stocks come
 * first. Owners also get one number for their money.
 *
 * The notification center already tells each day's story (daily recap,
 * price moves, earnings, filings); this is only the gap. No card when the
 * gap is a single session (PortfolioHero's "today" covers it) or nothing
 * moved 1%. Hidden until tomorrow with the X.
 */
export function SinceLastVisit() {
  const { user } = useAuth();
  const stored = useSyncExternalStore(noop, dismissedToday, () => true);
  const [dismissed, setDismissed] = useState(false);
  const { data } = useQuery({
    queryKey: ['home-since', user?.id],
    queryFn: async (): Promise<SinceResponse> => {
      const res = await fetch('/api/home/since');
      if (!res.ok) throw new Error(`since ${res.status}`);
      return res.json();
    },
    enabled: !!user && !stored,
    staleTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: false,
  });
  if (stored || dismissed || !data?.since) return null;
  return (
    <Race
      since={data.since}
      closes={data.closes}
      onDismiss={() => {
        localStorage.setItem(DISMISS_KEY, todayET());
        setDismissed(true);
        trackEvent('home_since_dismissed');
      }}
    />
  );
}

function Race({ since, closes, onDismiss }: { since: string; closes: Record<string, number>; onDismiss: () => void }) {
  const { t, i18n } = useTranslation('discover');
  const { roundNumbers } = useUserSettings();
  const home = useHomePortfolio();
  const [expanded, setExpanded] = useState(false);

  const runners = useMemo(() => {
    if (!home.quotes) return [];
    return home.symbols
      .flatMap((symbol) => {
        const then = closes[symbol];
        const now = home.quotes?.[symbol]?.price;
        return then && now ? [{ symbol, pct: ((now - then) / then) * 100 }] : [];
      })
      .sort((a, b) => b.pct - a.pct);
  }, [home.quotes, home.symbols, closes]);

  // Positions already open on that day, at today's size.
  // ponytail: a buy or sell in between is priced as if it happened then; use transactions if that misleads.
  const money = useMemo(() => {
    if (!home.quotes) return null;
    let thenUSD = 0;
    let nowUSD = 0;
    for (const h of home.holdings) {
      const then = closes[h.symbol];
      const now = home.quotes[h.symbol]?.price;
      if (!then || !now || !h.quantity || h.created_at.slice(0, 10) > since) continue;
      thenUSD += then * h.quantity * home.toUsd(h);
      nowUSD += now * h.quantity * home.toUsd(h);
    }
    if (thenUSD <= 0) return null;
    return { change: (nowUSD - thenUSD) * home.usdRate, pct: ((nowUSD - thenUSD) / thenUSD) * 100 };
  }, [home, closes, since]);

  const show = runners.length > 0 && (
    Math.abs(runners[0].pct) >= MIN_MOVE_PCT ||
    Math.abs(runners[runners.length - 1].pct) >= MIN_MOVE_PCT ||
    (money != null && Math.abs(money.pct) >= MIN_MOVE_PCT)
  );
  useEffect(() => {
    if (show) trackEvent('home_since_shown', { days: Math.round((Date.parse(todayET()) - Date.parse(since)) / 86_400_000), stocks: runners.length });
  }, [show, since, runners.length]);
  if (!show) return null;

  // Within the past week a weekday reads naturally ("Since Tuesday"); older, a date.
  const recent = since > addDays(todayET(), -7);
  const day = new Intl.DateTimeFormat(intlLocale(i18n.language), recent
    ? { weekday: 'long', timeZone: 'UTC' }
    : { month: 'short', day: 'numeric', timeZone: 'UTC' },
  ).format(new Date(`${since}T12:00:00Z`));

  const up = runners.filter((r) => r.pct > 0.005).length;
  const breadth = up === runners.length ? 'homeSinceBreadthAll' : up === 0 ? 'homeSinceBreadthNone' : 'homeSinceBreadth';
  // One scale for every bar, so the longest bar is the biggest move either way.
  const maxAbs = Math.max(...runners.map((r) => Math.abs(r.pct))) || 1;

  // Owned first: that's their money. Each group keeps its best-to-worst order.
  const owned = runners.filter((r) => home.meta.get(r.symbol)?.held);
  const watched = runners.filter((r) => !home.meta.get(r.symbol)?.held);
  // Folded, keep the biggest moves either way (owned before watched), so a
  // big drop never hides behind "Show all"; rows still read best to worst.
  const collapsed = !expanded && runners.length > COLLAPSE_OVER;
  const kept = new Set(
    [...owned, ...watched]
      .map((r, i) => ({ r, owned: i < owned.length }))
      .sort((a, b) => Number(b.owned) - Number(a.owned) || Math.abs(b.r.pct) - Math.abs(a.r.pct))
      .slice(0, SHOW_COLLAPSED)
      .map(({ r }) => r.symbol),
  );
  const ownedShown = collapsed ? owned.filter((r) => kept.has(r.symbol)) : owned;
  const watchedShown = collapsed ? watched.filter((r) => kept.has(r.symbol)) : watched;
  const grouped = owned.length > 0 && watched.length > 0;

  const list = (rows: typeof runners, label: string) => rows.length > 0 && (
    <div>
      {grouped && <h3 className="mb-1 text-xs font-medium text-muted-foreground">{label}</h3>}
      <ol aria-label={grouped ? label : t('homeSinceListLabel')}>
        {rows.map((r) => {
          const width = (Math.abs(r.pct) / maxAbs) * 50;
          const info = home.meta.get(r.symbol);
          const name = displayCompanyName(info?.name || r.symbol, r.symbol);
          return (
            <li key={r.symbol}>
              <Link
                href={slugToAssetPath(r.symbol)}
                aria-label={`${name} (${r.symbol}) ${r.pct >= 0 ? '+' : '−'}${Math.abs(r.pct).toFixed(2)}%`}
                className="group -mx-2 grid min-h-11 grid-cols-[minmax(0,8rem)_minmax(3rem,1fr)_5.5rem] items-center gap-3 rounded-md px-2 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_6rem]"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <CompanyLogo ticker={r.symbol} name={name} logoUrl={info?.logoUrl} size={24} decorative />
                  {/* clamp-ok: a company name in a dense row; the full name is in the title */}
                  <span className="truncate text-sm font-medium text-foreground underline-offset-4 group-hover:underline" title={name}>{name}</span>
                  {/* DESIGN.md Name-First: the ticker follows small and dim, where there's room for it. */}
                  {name !== r.symbol && <span className="hidden shrink-0 font-mono text-xs text-muted-foreground sm:inline">{r.symbol}</span>}
                </span>
                <span className="relative h-2" aria-hidden>
                  <span className="absolute -inset-y-1 left-1/2 w-px bg-border" />
                  <span
                    className={cn('absolute inset-y-0', r.pct >= 0 ? 'rounded-r-sm bg-emerald-500/70 dark:bg-emerald-400/80' : 'rounded-l-sm bg-red-500/70 dark:bg-red-400/80')}
                    style={r.pct >= 0 ? { left: '50%', width: `${width}%` } : { right: '50%', width: `${width}%` }}
                  />
                </span>
                <Change pct={r.pct} className="justify-end text-sm font-medium" />
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );

  return (
    <HomeSection
      title={t('homeSinceTitle', { day })}
      aside={
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t('homeSinceDismiss')}
          title={t('homeSinceDismiss')}
          className="-my-2 -mr-2 inline-flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CloseIcon className="h-4 w-4" aria-hidden />
        </button>
      }
    >
      <div className={cn(homePanel, 'space-y-4 p-5')}>
        {money && (
          <p className="flex flex-wrap items-baseline gap-x-2">
            <Change value={money.change} pct={money.pct} currency={home.currency} round={roundNumbers} className="text-xl font-semibold" />
            <span className="text-sm text-muted-foreground">{t('homeSinceOwned')}</span>
          </p>
        )}

        {runners.length > 1 && (
          <p className="text-sm text-foreground">{t(breadth, { up, total: runners.length })}</p>
        )}
        <div className="space-y-3">
          {list(ownedShown, t('homeSinceGroupOwned'))}
          {list(watchedShown, t('homeSinceGroupWatching'))}
        </div>
        {runners.length > COLLAPSE_OVER && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="-mx-2 inline-flex min-h-11 items-center rounded-md px-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {expanded ? t('homeSinceShowFewer') : t('homeSinceShowAll', { total: runners.length })}
          </button>
        )}
      </div>
    </HomeSection>
  );
}
