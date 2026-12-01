'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { HomeSection, homePanel } from '@/components/dashboard/HomeSection';
import { Change } from '@/components/dashboard/MoverRow';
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

/** Keeps the end dots off the panel edge, in % of the strip. */
const INSET = 4;

/**
 * "Since Tuesday": the person was away for at least one full session, so
 * Home opens with how their stocks did over the whole gap. A race, not a
 * list: every stock they own or watch is a dot on one line, placed by its
 * move since that day's close, with the leader and the one that came last
 * named at the ends. Owners also get one number for their money.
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

  const leader = runners[0];
  const laggard = runners[runners.length - 1];
  const lo = Math.min(laggard.pct, 0);
  const hi = Math.max(leader.pct, 0);
  const x = (pct: number) => INSET + ((pct - lo) / (hi - lo || 1)) * (100 - 2 * INSET);

  const end = (r: typeof leader, align: 'left' | 'right') => (
    <Link
      href={slugToAssetPath(r.symbol)}
      className={cn(
        'group inline-flex min-h-11 items-center gap-2 rounded-sm text-sm',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        align === 'right' && 'flex-row-reverse',
      )}
    >
      <span className="font-mono font-medium text-foreground underline-offset-4 group-hover:underline">{r.symbol}</span>
      <Change pct={r.pct} />
    </Link>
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
          <X className="h-4 w-4" aria-hidden />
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

        {runners.length > 1 ? (
          <>
            <p className="text-sm text-foreground">{t('homeSinceRace', { leader: leader.symbol, laggard: laggard.symbol })}</p>
            <div>
              <div className="relative h-6" aria-hidden>
                <div className="absolute inset-x-0 top-1/2 h-px bg-border" />
                <div className="absolute top-0.5 h-5 w-px -translate-x-1/2 bg-foreground/40" style={{ left: `${x(0)}%` }} />
                {[...runners].reverse().map((r) => (
                  <span
                    key={r.symbol}
                    title={`${r.symbol} ${r.pct >= 0 ? '+' : '−'}${Math.abs(r.pct).toFixed(2)}%`}
                    className={cn(
                      'absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card',
                      r.pct >= 0 ? 'bg-emerald-500' : 'bg-red-500',
                    )}
                    style={{ left: `${x(r.pct)}%` }}
                  />
                ))}
              </div>
              <div className="flex items-center justify-between gap-4">
                {end(laggard, 'left')}
                {end(leader, 'right')}
              </div>
              <ol aria-label={t('homeSinceListLabel')} className="sr-only">
                {runners.map((r) => (
                  <li key={r.symbol}>{r.symbol} {r.pct >= 0 ? '+' : '−'}{Math.abs(r.pct).toFixed(2)}%</li>
                ))}
              </ol>
            </div>
          </>
        ) : (
          !money && end(leader, 'left')
        )}
      </div>
    </HomeSection>
  );
}
