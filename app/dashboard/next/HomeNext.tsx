'use client';

// The new Home in Paper and Night: the Holdings page's opening (headline, Bull's
// note, numbers) over the old Home's content. Lives beside app/dashboard until
// the switch, when it becomes that page.

import Link from 'next/link';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { CustomizeIcon } from '@/components/icons/customize';
import { ArrowRightIcon } from '@/components/icons/arrow';
import { HomepageRedirect } from '@/components/navigation/HomepageRedirect';
import { PushPrompt } from '@/components/pwa/PushPrompt';
import { HomeHeader } from '@/components/dashboard/HomeHeader';
import { StarterPicker } from '@/components/dashboard/StarterPicker';
import { SinceLastVisit } from '@/components/dashboard/SinceLastVisit';
import { TodayTiles } from '@/components/dashboard/TodayTiles';
import { YearLink } from '@/components/dashboard/YearLink';
import { TrialStartedModal } from '@/components/billing/TrialStartedModal';
import { CancelledModal } from '@/components/billing/CancelledModal';
import { BullNote, LockedFact } from '@/components/holdings-next/BullNote';
import { Headline, SessionPill } from '@/components/holdings-next/Headline';
import { Cell } from '@/components/holdings-next/Ledger';
import { useCalm } from '@/components/holdings-next/first-visit';
import { money, signedMoney, signedPct, toneClass } from '@/components/holdings-next/format';
import { useAuth } from '@/hooks/use-auth';
import { useBackground } from '@/hooks/use-background';
import { useHomePortfolio } from '@/hooks/use-home-portfolio';
import { useMinute } from '@/hooks/use-minute';
import { useIsOvernight } from '@/hooks/use-trading-session';
import { useUserSettings } from '@/hooks/use-user-settings';
import { direction } from '@/lib/holdings/day-move';
import { oldestPrice } from '@/lib/holdings/quote-age';
import type { InitialWelcome } from '@/lib/dashboard/greeting';
import type { IndexQuote } from '@/lib/discover/discover-config';
import { resolveWidgetOrder } from '@/lib/dashboard/widgets';
import { cn } from '@/lib/utils';
import { WidgetSlot } from '../DashboardClient';

/** Short lists that sit two to a row on a laptop. The rest take the full width. */
const HALF_WIDTH = new Set(['coming_up', 'your_news', 'pick_up', 'from_follows']);

/** Home asks for new prices every 3 minutes, so a stored price younger than this is as good as its own. */
const OLD_PRICE_MS = 5 * 60 * 1000;

/** For someone who owns stocks: how their money is doing, in the Holdings page's words. */
function OwnerOpening({ indices }: { indices: IndexQuote[] }) {
  const { t } = useTranslation('holdings');
  const { t: tHome } = useTranslation('discover');
  const home = useHomePortfolio({ refresh: true });
  const { roundNumbers, cashBalance } = useUserSettings();
  const overnight = useIsOvernight();
  const queryClient = useQueryClient();
  const lastSession = home.session === 'closed' || overnight;
  const p = home.portfolio;
  const isLoading = !home.pricesFailed && (home.isLoading || !p);
  const calm = useCalm(!!p, 'home');
  const digits = roundNumbers ? 0 : 2;
  const held = home.holdings.length;
  const cash = !!cashBalance;
  // Headline reads only the percent; the rest is for the type.
  const move = { invested: p?.value ?? 0, day: p?.todayChange ?? 0, pct: p?.todayPct ?? 0, valued: held, held };
  // Bull's note names who moved the money: per-share change in the display currency, as on Holdings.
  const rows = home.holdings.map((h) => {
    const q = home.quotes?.[h.symbol];
    return { ...h, dayChange: q ? q.change * home.toUsd(h) * home.usdRate : undefined };
  });
  // A market is open but every price behind the total is an old one, as on Holdings.
  const priced = home.holdings.flatMap((h) => home.quotes?.[h.symbol] ?? []);
  const pricedAt = oldestPrice(priced.map((q) => q.asOf));
  const minute = useMinute();
  const delayed = !lastSession && priced.length > 0 && priced.every((q) => q.stale) && (pricedAt === null || minute - pricedAt > OLD_PRICE_MS);
  const spy = indices.find((i) => i.symbol === 'SPY')?.changePct ?? null;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 sm:gap-3">
        <h1 className="text-[15px] font-semibold">{tHome('homeNextTitle')}</h1>
        {!home.pricesFailed && <SessionPill session={home.session} overnight={overnight} live={false} delayed={delayed} />}
      </div>
      <div className="pt-1 sm:pt-5">
        {/* ponytail: live={false}: Home refreshes every few minutes. A stream per open Home tab costs server time; Holdings has one. */}
        <Headline
          move={move}
          session={home.session}
          lastSession={lastSession}
          overnight={overnight}
          live={false}
          delayed={delayed}
          pricedAt={pricedAt}
          calm={calm}
          isLoading={isLoading}
          failed={home.pricesFailed}
          onRetry={() => void queryClient.invalidateQueries({ queryKey: ['home-quotes'] })}
          roundNumbers={roundNumbers}
        />
        {!home.pricesFailed && (
          <>
            <BullNote
              holdings={rows}
              lastSession={lastSession}
              enabled={!!home.quotes}
              isLoading={isLoading}
              currency={home.currency}
              fxRate={home.usdRate}
              calm={calm}
              briefHref="#daily-brief"
            />
            <dl className="mt-[22px] grid grid-cols-2 border-y border-border sm:mt-[30px] lg:grid-cols-3">
              <Cell
                label={t('nextLedgerWorth')}
                tip={t(cash ? 'nextLedgerWorthTipCash' : 'nextLedgerWorthTip')}
                value={money(p?.value ?? 0, home.currency, roundNumbers)}
                isLoading={isLoading}
              >
                {t(cash ? 'nextLedgerHoldingsCash' : 'nextLedgerHoldings', { count: held })}
                {home.currency !== 'USD' && t('nextLedgerShownIn', { currency: home.currency })}
              </Cell>
              <Cell
                label={t(lastSession ? 'nextLedgerLast' : 'nextLedgerToday')}
                tip={t(lastSession ? 'nextLedgerLastTip' : 'nextLedgerTodayTip')}
                value={signedMoney(p?.todayChange ?? 0, home.currency, roundNumbers)}
                dir={direction(p?.todayChange ?? 0, digits)}
                isLoading={isLoading}
              >
                <span className={cn('tabular-nums', toneClass(direction(p?.todayPct ?? 0, roundNumbers ? 1 : 2)))}>
                  {signedPct(p?.todayPct ?? 0, roundNumbers)}
                </span>
              </Cell>
              {spy != null && (
                <Cell
                  label={tHome('homeNextMarket')}
                  tip={tHome('homeNextMarketTip')}
                  value={signedPct(spy)}
                  dir={direction(spy)}
                  isLoading={false}
                  // Alone on its row on a phone, so it takes the whole row.
                  className="col-span-2 lg:col-span-1"
                >
                  {/* The index quote is the regular session's; outside it, say so. */}
                  {tHome(home.session === 'regular' ? 'homeNextMarketToday' : 'homeNextMarketLast')}
                </Cell>
              )}
            </dl>
            <LockedFact enabled={!!home.quotes} />
          </>
        )}
      </div>
    </div>
  );
}

export default function HomeNext({ initialWelcome, indices }: { initialWelcome?: InitialWelcome | null; indices: IndexQuote[] }) {
  const { t } = useTranslation('discover');
  const { hasAnimatedBackground } = useBackground();
  const { showWelcomeText, homepageWidgetOrder, homepageWidgetHidden } = useUserSettings();
  const { isNew, hasHoldings } = useHomePortfolio();
  const { isAuthenticated } = useAuth();
  // The first tap makes the account not-new; keep the picker until they say Done.
  const [picking, setPicking] = useState(false);
  const settingUp = !isAuthenticated || isNew || picking;
  const order = resolveWidgetOrder(homepageWidgetOrder, homepageWidgetHidden);
  const openCustomize = () => window.dispatchEvent(new CustomEvent('settings:open', { detail: { tab: 'customize' } }));

  return (
    <HomepageRedirect>
      <div className={cn('min-h-screen', !hasAnimatedBackground && 'bg-background')}>
        <TrialStartedModal />
        <CancelledModal />
        <main className="container isolate mx-auto min-w-0 max-w-7xl space-y-9 px-4 pb-8 pt-5 sm:space-y-12 sm:px-6 sm:pb-24 sm:pt-8 lg:px-8">
          {/* Owners get the Holdings opening. Everyone else keeps the greeting and market line: there is no money to talk about yet. */}
          {hasHoldings && !picking ? (
            <OwnerOpening indices={indices} />
          ) : (
            <HomeHeader initialWelcome={initialWelcome} showWelcome={showWelcomeText !== false} indices={indices} />
          )}

          {isNew || picking ? (
            <StarterPicker onPick={() => setPicking(true)} onDone={() => setPicking(false)} />
          ) : (
            isAuthenticated && <TodayTiles />
          )}
          {!settingUp && <SinceLastVisit />}
          {!settingUp && <YearLink />}
          {!settingUp && <PushPrompt context="home" />}

          {/* Hidden when every widget renders nothing, so its gap doesn't sit above the footer. */}
          <div className="grid gap-x-8 gap-y-10 lg:grid-flow-row-dense lg:grid-cols-2 [&:not(:has(>:not(:empty)))]:hidden">
            {order.map((id) => (
              <div
                key={id}
                id={id === 'daily_brief' ? 'daily-brief' : undefined}
                className={cn('min-w-0 scroll-mt-24 empty:hidden', !HALF_WIDTH.has(id) && 'lg:col-span-2')}
              >
                <WidgetSlot id={id} settingUp={settingUp} />
              </div>
            ))}
          </div>

          <footer className="flex flex-col gap-4 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              {/* Not under the starter picker: "caught up" before the first task is done reads as "you're finished". */}
              {!(isNew || picking) && (
                <p className="mb-1 font-(family-name:--font-display) text-lg font-medium text-foreground">{t('homeCaughtUp')}</p>
              )}
              <Link href="/discover" className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground">
                {t('homeExploreMarket')}
                <ArrowRightIcon className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
            {isAuthenticated && (
              <button
                type="button"
                onClick={openCustomize}
                className="inline-flex min-h-11 items-center gap-1.5 self-start text-xs text-muted-foreground transition-colors hover:text-foreground sm:min-h-0 sm:self-auto sm:py-2"
              >
                <CustomizeIcon className="h-3.5 w-3.5" aria-hidden />
                {t('homeCustomize')}
              </button>
            )}
          </footer>
        </main>
      </div>
    </HomepageRedirect>
  );
}
