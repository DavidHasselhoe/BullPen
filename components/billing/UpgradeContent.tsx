'use client';

import { Fragment, Suspense, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Minus } from 'lucide-react';
import { ArrowLeftIcon } from '@/components/icons/arrow';
import { CheckIcon } from '@/components/icons/check';
import { ProIcon } from '@/components/icons/pro';
import { InfoIcon } from '@/components/icons/info';
import { SpinnerIcon } from '@/components/icons/spinner';
import { Button } from '@/components/ui/button';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { BullAiIcon } from '@/components/ai/BullAiIcon';
import { InkBullets } from '@/components/ai/InkText';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/use-auth';
import { useEntitlements } from '@/hooks/use-entitlements';
import { useTrialDays } from '@/hooks/use-trial-days';
import { useWatchlist } from '@/hooks/use-watchlist';
import { FREE_ALERT_STOCKS, FREE_WATCHLISTS, PRICING, PLAN_COMPARISON, type ComparisonRow } from '@/lib/billing/entitlements';
import { planCopyKey } from '@/lib/billing/plan-copy';
import { QUOTAS } from '@/lib/billing/quotas';
import { startCheckout } from '@/lib/billing/checkout';
import { renewalTerms } from '@/lib/billing/trial-copy';
import { trackEvent } from '@/lib/analytics/track';
import { UpgradeSuccessModal } from '@/components/billing/UpgradeSuccessModal';
import { TrialTimeline } from '@/components/billing/TrialTimeline';
import { VerifyEmailNotice } from '@/components/billing/VerifyEmailNotice';

/** Today's writing for the Paper and Night page (app/upgrade/next). Passing it turns the new look on. */
export interface UpgradeLive {
  /** Dates are YYYY-MM-DD. */
  brief: { title: string; text: string; date: string } | null;
  story: { ticker: string; name: string; changePct: number; date: string; text: string } | null;
}

/** Whole titles in the display face: Newsreader in Paper, Geist in Night. Written as a property: cn() drops font-(family-name:...) beside a weight. */
const DISPLAY = '[font-family:var(--font-display)] font-medium dark:font-semibold tracking-[-0.02em]';

/** The comparison is English in entitlements.ts; each string is looked up by a key derived from it. */
function planText(t: TFunction, kind: 'group' | 'row' | 'hint' | 'value', english: string): string {
  return t(planCopyKey(kind, english), { defaultValue: english });
}

const ALL_ROWS = PLAN_COMPARISON.flatMap((g) => g.rows.map((row) => ({ ...row, group: g.title })));
// The plan card's four benefits lead the table, in the card's order, so the
// table reads as the proof of the pitch rather than a separate list.
const PITCH = ['Why Today? move explanations', 'Daily Brief (AI market recap)', 'Ask Bull', 'AI Deep Dive reports'];
const pitchRank = (label: string) => (PITCH.includes(label) ? PITCH.indexOf(label) : PITCH.length);
// 24 Pro rows read as a wall in one list, so they stay under their groups; the
// pitch's group (AI analyst) leads, and the pitch rows lead it.
const groupRank = (group: string) =>
  ALL_ROWS.findIndex((r) => r.group === group && PITCH.includes(r.label)) >= 0 ? -1 : PLAN_COMPARISON.findIndex((g) => g.title === group);
const PRO_ROWS = ALL_ROWS.filter((r) => r.free !== r.pro)
  .sort((a, b) => groupRank(a.group) - groupRank(b.group) || pitchRank(a.label) - pitchRank(b.label));
const SHARED_ROWS = ALL_ROWS.filter((r) => r.free === r.pro);
// What Free keeps, read off the same table so the FAQ can never claim more than it.
const FREE_CAPPED_ROWS = PRO_ROWS.filter((r): r is typeof r & { free: string } => typeof r.free === 'string');

function PlanCell({ value, pro, t }: { value: ComparisonRow['free']; pro?: boolean; t: TFunction }) {
  // Icons alone read as nothing to a screen reader; the words are there for it.
  if (value === true) {
    return (
      <span className="inline-flex justify-center">
        <CheckIcon className={cn('h-4 w-4', pro ? 'text-foreground' : 'text-muted-foreground')} aria-hidden />
        <span className="sr-only">{t('upgradeIncluded')}</span>
      </span>
    );
  }
  if (value === false) {
    return (
      <span className="inline-flex justify-center">
        <Minus className="h-4 w-4 text-muted-foreground/60" aria-hidden />
        <span className="sr-only">{t('upgradeNotIncluded')}</span>
      </span>
    );
  }
  return (
    <span className={cn('text-xs tabular-nums', pro ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
      {planText(t, 'value', value)}
    </span>
  );
}

function PlanTable({ rows, t, grouped, next }: { rows: Array<ComparisonRow & { group: string }>; t: TFunction; grouped?: boolean; next?: boolean }) {
  return (
    <table className="w-full text-left">
      <thead>
        <tr className="border-b text-xs text-muted-foreground">
          <th scope="col" className="py-2.5 pr-3 font-medium">{t('upgradeCompareFeature')}</th>
          <th scope="col" className="w-20 py-2.5 text-center font-medium sm:w-28">{t('upgradeCompareFree')}</th>
          <th scope="col" className="w-20 py-2.5 text-center font-semibold text-foreground sm:w-28">{t('upgradeComparePro')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <Fragment key={row.label}>
          {grouped && row.group !== rows[i - 1]?.group && (
            <tr>
              <th scope="colgroup" colSpan={3} className={cn(next ? cn(DISPLAY, 'pb-2 text-xl text-foreground') : 'pb-1 text-xs font-medium text-muted-foreground', i === 0 ? 'pt-4' : next ? 'pt-10' : 'pt-7')}>
                {planText(t, 'group', row.group)}
              </th>
            </tr>
          )}
          <tr className="border-b border-border/50 last:border-0">
            <th scope="row" className="py-3 pr-3 font-normal">
              <span className={cn('block text-foreground', next ? 'text-base' : 'text-sm')}>{planText(t, 'row', row.label)}</span>
              {row.hint && <span className={cn('mt-0.5 block text-muted-foreground', next ? 'text-sm' : 'text-xs', 'leading-snug')}>{planText(t, 'hint', row.hint)}</span>}
            </th>
            <td className="py-3 text-center"><PlanCell value={row.free} t={t} /></td>
            <td className="py-3 text-center"><PlanCell value={row.pro} pro t={t} /></td>
          </tr>
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}

/** One moment of "a day with Pro": a time, what happens, and what it looks like. */
function Beat({ time, title, desc, next, children }: { time: string; title: string; desc: string; next?: boolean; children: React.ReactNode }) {
  if (next) {
    return (
      <li className="border-t py-8">
        <p className="text-sm text-muted-foreground">{time}</p>
        <h3 className={cn(DISPLAY, 'mt-1 text-2xl leading-tight text-foreground sm:text-[28px]')}>{title}</h3>
        <p className="mt-2 max-w-lg text-pretty text-base leading-relaxed text-body">{desc}</p>
        {children && <div className="mt-5">{children}</div>}
      </li>
    );
  }
  return (
    <li className="scroll-reveal relative pl-8">
      {/* The rail's dot */}
      <span aria-hidden className="absolute left-0 top-1.5 flex h-[15px] w-[15px] items-center justify-center rounded-full border border-border bg-background">
        <span className="h-[5px] w-[5px] rounded-full bg-foreground" />
      </span>
      <p className="font-mono text-xs text-muted-foreground">{time}</p>
      <h3 className="mt-1 text-lg font-semibold tracking-tight text-foreground">{title}</h3>
      <p className="mt-1 max-w-md text-sm leading-relaxed text-muted-foreground">{desc}</p>
      <div className="mt-4">{children}</div>
    </li>
  );
}

/**
 * A real capture from the app, in the theme the reader is using. The dark
 * captures are taken with the same viewport and crop as the light ones (same
 * pixel size), so swapping them never moves the layout. The captures are
 * clipped tight to their content, so the frame pads them in the page colour
 * they were shot on; edge to edge, the text sat against the rounded corner.
 */
function Shot({ src, darkSrc, alt, width, height }: { src: string; darkSrc: string; alt: string; width: number; height: number }) {
  // The captures are 2x files shown 568px wide. Shrunk to a phone's width their text
  // was about 7px, so below sm they keep their real size and scroll sideways
  // (focusable, so the keyboard can scroll it too).
  const img = 'h-auto max-sm:w-[568px] max-sm:max-w-none sm:w-full';
  return (
    <div
      role="region"
      tabIndex={0}
      aria-label={alt}
      className="overflow-x-auto overscroll-x-contain rounded-xl border border-border bg-white p-4 ring-1 ring-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:p-3 sm:overflow-hidden sm:p-5 dark:bg-background dark:ring-white/5"
    >
      <Image src={src} alt={alt} width={width} height={height} sizes="568px" className={cn(img, 'dark:hidden')} />
      <Image src={darkSrc} alt={alt} width={width} height={height} sizes="568px" className={cn(img, 'hidden dark:block')} />
    </div>
  );
}

/** A piece of BullPen's own writing on a card: what it is and when, then the text. */
function Sample({ head, date, children }: { head: React.ReactNode; date: string; children: React.ReactNode }) {
  const { i18n } = useTranslation('billing');
  return (
    <div className="rounded-[18px] border bg-card p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5 text-base font-semibold text-foreground">{head}</div>
        {/* Date-only value, so formatted in UTC. */}
        <span className="shrink-0 text-sm text-muted-foreground">
          {new Date(`${date}T12:00:00Z`).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long', timeZone: 'UTC' })}
        </span>
      </div>
      <p className="mt-3 text-pretty text-base leading-relaxed text-body">{children}</p>
    </div>
  );
}

function UpgradeContent({ live }: { live?: UpgradeLive }) {
  const next = !!live;
  const { t, i18n } = useTranslation('billing');
  const { isAuthenticated, user } = useAuth();
  const { isPro } = useEntitlements();
  const { days: trialDays } = useTrialDays();
  const { data: watchlist } = useWatchlist();
  const searchParams = useSearchParams();
  const router = useRouter();

  // Preselect the plan the user clicked on the landing page (?checkout=monthly|annual).
  const [annual, setAnnual] = useState(searchParams.get('checkout') !== 'monthly');
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error' | 'verify'>('idle');
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [successModalDismissed, setSuccessModalDismissed] = useState(false);
  const justSubscribed = searchParams.get('checkout') === 'success' && !successModalDismissed;
  const cameBackCancelled = searchParams.get('checkout') === 'cancelled';
  // Their own stock makes "why it moved" concrete; the onboarding trial page does the same.
  const lead = watchlist?.[0]?.symbol;

  // Without these the page couldn't be judged: it fired no events at all.
  const viewedRef = useRef(false);
  useEffect(() => {
    if (viewedRef.current) return;
    viewedRef.current = true;
    trackEvent('upgrade_viewed', { from: searchParams.get('from') ?? null, checkout: searchParams.get('checkout') ?? null });
  }, [searchParams]);

  const price = annual ? PRICING.proAnnualPerMonth : PRICING.proMonthly;
  const terms = renewalTerms(annual ? 'annual' : 'monthly', { days: trialDays });

  async function handleUpgrade() {
    const cycle = annual ? 'annual' : 'monthly';
    trackEvent('upgrade_checkout_started', { cycle, signed_in: isAuthenticated });
    if (!isAuthenticated) {
      // Send them through signup, then back here with the chosen plan to finish checkout.
      const back = `/upgrade?checkout=${cycle}`;
      router.push(`/register?redirect=${encodeURIComponent(back)}`);
      return;
    }
    setStatus('loading');
    const result = await startCheckout(cycle);
    if (result.url) { window.location.href = result.url; return; } // real Stripe checkout
    if (result.emailUnverified) { setUnverifiedEmail(result.email ?? null); setStatus('verify'); return; }
    setStatus(result.error ? 'error' : 'done');
  }

  // A paying subscriber can manage billing; Pro from a reward has an end date instead.
  const hasSubscription = typeof user?.account_tier === 'number' && user.account_tier >= 3;
  const bonusUntil = !hasSubscription && user?.pro_bonus_until ? new Date(user.pro_bonus_until) : null;

  const freeKeeps = (
    <div className="space-y-3">
      <div>
        <p className="font-medium text-foreground">{t('upgradeFaqCompareUnlimited')}</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          {SHARED_ROWS.map((r) => <li key={r.label}>{planText(t, 'row', r.label)}</li>)}
        </ul>
      </div>
      <div>
        <p className="font-medium text-foreground">{t('upgradeFaqCompareCapped')}</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          {FREE_CAPPED_ROWS.map((r) => (
            <li key={r.label}>{planText(t, 'row', r.label)}: <span className="tabular-nums">{planText(t, 'value', r.free)}</span></li>
          ))}
        </ul>
      </div>
    </div>
  );

  const FAQ: Array<{ q: string; a: React.ReactNode }> = [
    { q: t('upgradeFaqTrialQ'), a: t('upgradeFaqTrialA', { trialDays, moneyBackDays: PRICING.moneyBackDays }) },
    { q: t('upgradeFaqCardQ'), a: t('upgradeFaqCardA', { trialDays }) },
    { q: t('upgradeFaqCancelQ'), a: t('upgradeFaqCancelA') },
    { q: t('upgradeFaqCompareQ'), a: freeKeeps },
    { q: t('upgradeFaqLimitsQ'), a: t('upgradeFaqLimitsA', { alertStocks: FREE_ALERT_STOCKS, watchlists: FREE_WATCHLISTS }) },
  ];

  const benefits = [
    lead ? t('upgradeProBenefitWhy', { ticker: lead }) : t('upgradeProBenefitWhyGeneric'),
    t('upgradeProBenefitBrief'),
    t('upgradeProBenefitAsk', { limit: QUOTAS.chat.proCap }),
    t('upgradeProBenefitDeepDive'),
  ];

  const cycleButton = (isAnnual: boolean) => (
    <button
      type="button"
      role="radio"
      aria-checked={annual === isAnnual}
      onClick={() => setAnnual(isAnnual)}
      className={cn(
        'flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors duration-150',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        annual === isAnnual ? cn('text-foreground shadow-sm', next ? 'bg-(--segment-on)' : 'bg-background') : 'text-muted-foreground hover:text-foreground'
      )}
    >
      {isAnnual ? t('upgradeAnnual') : t('upgradeMonthly')}
      {isAnnual && (
        <span className={cn('whitespace-nowrap rounded-full px-1.5 py-0.5 text-xs font-semibold', next ? 'bg-secondary text-foreground' : 'bg-[var(--brand)]/15 text-[var(--brand)]')}>{t('upgradeAnnualSavePct')}</span>
      )}
    </button>
  );

  return (
    <div className={cn('min-h-screen', !next && 'bg-background')}>
      <main className="mx-auto max-w-6xl px-4 pb-20 pt-8 sm:px-6 sm:pt-12">
        <Link href="/dashboard" className="group mb-8 inline-flex min-h-9 items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
          <ArrowLeftIcon className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" aria-hidden />
          {t('upgradeBackHome')}
        </Link>

        <UpgradeSuccessModal
          open={justSubscribed}
          onOpenChange={(nextOpen) => { if (!nextOpen) setSuccessModalDismissed(true); }}
        />

        {cameBackCancelled && !isPro && (
          <p role="status" className="mb-8 flex items-start gap-2 rounded-xl border bg-card/50 px-4 py-3 text-sm text-foreground">
            <InfoIcon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            {t('upgradeCheckoutCancelled')}
          </p>
        )}

        {isPro && !justSubscribed && (
          <p className="mb-8 flex items-center gap-2 rounded-xl border bg-card/50 px-4 py-3 text-sm font-medium text-foreground">
            <ProIcon className="h-4 w-4" aria-hidden /> {t('upgradeAlreadyProBanner')}
          </p>
        )}

        <div className="grid grid-cols-1 items-start gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* Hero, the page's only display moment. */}
        <header className="max-w-3xl lg:col-start-1 lg:row-start-1">
          <h1 className={cn('text-balance text-foreground', next ? cn(DISPLAY, 'text-[clamp(40px,6vw,72px)] leading-[1.02] tracking-[-0.03em]') : 'text-4xl font-bold tracking-[-0.03em] sm:text-5xl')}>
            {t('upgradeHeroTitle')} {t('upgradeHeroTitleAccent')}
          </h1>
          {/* Inks in the way Bull's own explanations do. */}
          <InkBullets
            bullets={[t('upgradeHeroDescription')]}
            className={cn('block max-w-2xl text-pretty', next ? 'mt-6 max-w-xl text-lg text-body sm:text-xl' : 'mt-4 text-base text-muted-foreground sm:text-lg', 'leading-relaxed')}
          />
        </header>

          {/* The plan card: right after the headline on phones, a sticky companion beside it on desktop. */}
          <aside className="lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1" aria-labelledby="pro-plan-name">
            {/* Phones: the button and its terms come before the bullets, so they
                are on the first screen rather than under the tab bar. */}
            <div className={cn('flex flex-col border bg-card p-6', next ? 'rounded-[20px] sm:p-7' : 'rounded-2xl')}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <BullAiIcon pose="idle" size={36} />
                  <h2 id="pro-plan-name" className={next ? cn(DISPLAY, 'text-[26px]') : 'text-xl font-bold tracking-tight'}>{t('upgradeProPlanName')}</h2>
                </div>
                <span className="rounded-full border px-2.5 py-1 text-xs font-medium text-foreground">
                  {t('upgradeTrialBadge', { trialDays })}
                </span>
              </div>

              <div role="radiogroup" aria-label={t('upgradeBillingCycleAria')} className="mt-5 flex gap-1 rounded-full border bg-muted/40 p-1">
                {cycleButton(false)}
                {cycleButton(true)}
              </div>

              <div className="mt-5 flex items-baseline gap-1.5">
                <span className={cn('tabular-nums', next ? cn(DISPLAY, 'text-[64px] leading-none') : 'font-mono text-5xl font-semibold tracking-tight')}>${price}</span>
                <span className="text-sm text-muted-foreground">{t('upgradePerMonth')}</span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {annual ? `${t('upgradeBilledPerYear', { price: price * 12 })} · ` : ''}{t('upgradeVatIncluded')}
              </p>

              <ul className="mt-5 space-y-2.5 max-sm:order-1">
                {benefits.map((b) => (
                  <li key={b} className="flex items-start gap-2.5 text-sm text-foreground">
                    <CheckIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>

              {isPro && hasSubscription ? (
                <Button asChild variant="outline" className="mt-6 h-11 w-full">
                  <Link href="/billing/manage">{t('upgradeManageSubscription')}</Link>
                </Button>
              ) : isPro && bonusUntil ? (
                <p className="mt-6 text-center text-sm font-medium text-foreground">
                  {t('upgradeProUntil', { date: bonusUntil.toLocaleDateString(i18n.language, { dateStyle: 'long' }) })}
                </p>
              ) : isPro ? (
                <Button disabled className="mt-6 h-11 w-full">{t('upgradeYoureOnPro')}</Button>
              ) : status === 'done' ? (
                <Button disabled className="mt-6 h-11 w-full">{t('upgradeOnTheList')}</Button>
              ) : (
                <Button onClick={handleUpgrade} disabled={status === 'loading'} className="btn-brand-solid mt-6 h-11 w-full text-sm font-semibold">
                  {status === 'loading'
                    ? <><SpinnerIcon className="mr-2 h-4 w-4 animate-spin" aria-hidden />{t('upgradeOneSec')}</>
                    : t('upgradeStartTrial', { trialDays })}
                </Button>
              )}
              {!isPro && status === 'idle' && (
                // Renewal terms, next to the button that starts the purchase.
                // Left in English from one shared source: a machine-translated
                // auto-renewal disclosure is a legal statement nobody has
                // checked, in six languages. See lib/billing/trial-copy.ts.
                <div className="mt-3 space-y-1 text-center text-xs leading-relaxed text-muted-foreground">
                  <p className="font-medium text-foreground/85">{terms.chargeLine}</p>
                  <p>{terms.cancelLine}</p>
                </div>
              )}
              {status === 'done' && <p className="mt-3 text-center text-xs text-muted-foreground">{t('upgradeCheckoutSoon')}</p>}
              {status === 'error' && <p role="alert" className="mt-3 text-center text-xs text-destructive">{t('upgradeCheckoutError')}</p>}
              {status === 'verify' && <VerifyEmailNotice email={unverifiedEmail} onVerified={handleUpgrade} className="mt-4" />}

              {/* What happens when, before they commit: Pro today, a reminder, then the charge. */}
              {!isPro && (
                <div className="mt-5 border-t pt-4 max-sm:order-2">
                  <TrialTimeline annual={annual} days={trialDays} />
                  <p className="mt-3 text-xs text-muted-foreground">{t('upgradeRefundNote', { moneyBackDays: PRICING.moneyBackDays })}</p>
                </div>
              )}
            </div>

            {!isPro && (
              <p className="mt-4 px-1 text-sm text-muted-foreground">
                {t('upgradeFreeNote')}
                {!isAuthenticated && (
                  <> <Link href="/register" className="font-medium text-foreground underline underline-offset-4">{t('upgradeSignUpFree')}</Link></>
                )}
              </p>
            )}
          </aside>

          {/* A day with Pro, shown with real captures from the app. Pro members already have it. */}
          {!isPro && <section aria-labelledby="day-heading" className="lg:col-start-1 lg:row-start-2">
            <h2 id="day-heading" className={next ? 'sr-only' : 'text-sm font-medium text-muted-foreground'}>{t('upgradeDayHeading')}</h2>
            <ol className={next ? 'border-b' : 'relative mt-6 space-y-14 before:absolute before:bottom-2 before:left-[7px] before:top-2 before:w-px before:bg-border'}>
              <Beat next={next} time={t('upgradeBeatBriefTime')} title={t('upgradeBeatBriefTitle')} desc={t('upgradeBeatBriefDesc')}>
                {live ? live.brief && (
                  <Sample head={live.brief.title} date={live.brief.date}>{live.brief.text}</Sample>
                ) : <Shot src="/screenshots/bento-brief.png" darkSrc="/screenshots/bento-brief-dark.png" alt={t('upgradeBeatBriefAlt')} width={568} height={233} />}
              </Beat>
              {/* Generic on purpose: the capture shows another stock, so naming theirs would mislabel it. */}
              <Beat next={next} time={t('upgradeBeatWhyTime')} title={t('upgradeBeatWhyTitleGeneric')} desc={t('upgradeBeatWhyDesc')}>
                {live ? live.story && (
                  <Sample
                    date={live.story.date}
                    head={<>
                      <CompanyLogo ticker={live.story.ticker} name={live.story.name} size={28} />
                      {live.story.name}
                      <span className={cn('tabular-nums', live.story.changePct < 0 ? 'text-loss-text' : 'text-gain-text')}>
                        <span aria-hidden>{live.story.changePct < 0 ? '▼' : '▲'} </span>
                        {live.story.changePct < 0 ? '−' : '+'}{Math.abs(live.story.changePct).toFixed(2)}%
                      </span>
                    </>}
                  >
                    {live.story.text}
                  </Sample>
                ) : <Shot src="/screenshots/bento-why.png" darkSrc="/screenshots/bento-why-dark.png" alt={t('upgradeBeatWhyAlt')} width={568} height={331} />}
              </Beat>
              <Beat next={next} time={t('upgradeBeatAskTime')} title={t('upgradeBeatAskTitle')} desc={t('upgradeBeatAskDesc', { limit: QUOTAS.chat.proCap })}>
                {/* Questions only: an invented answer would be a fake product shot. */}
                <div className={cn('flex items-end gap-3 border p-4', next ? 'rounded-[18px] bg-card sm:p-6' : 'rounded-xl bg-card/50')}>
                  <BullAiIcon pose="wave" size={56} className="shrink-0" />
                  <div className={cn('flex min-w-0 flex-col items-end gap-2', next && 'flex-1')}>
                    {[t('upgradeBeatAskExample1'), t('upgradeBeatAskExample2'), t('upgradeBeatAskExample3')].map((q) => (
                      <span key={q} className="rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-sm text-primary-foreground">{q}</span>
                    ))}
                  </div>
                </div>
              </Beat>
            </ol>
          </section>}
        </div>

        {/* What Pro adds: only the rows that differ. The rest wait behind a toggle. */}
        <section aria-labelledby="compare-heading" id="compare" className={cn('mt-24 scroll-mt-24', next ? 'gap-x-16 lg:grid lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]' : 'max-w-3xl')}>
          <h2 id="compare-heading" className={next ? cn(DISPLAY, 'text-[32px] leading-tight sm:text-[40px]') : 'text-2xl font-bold tracking-tight'}>{t('upgradeWhatProAdds')}</h2>
          <div className="min-w-0">
          <div className={next ? 'mt-4 lg:mt-1' : 'mt-5 rounded-2xl border bg-card/40 px-4 sm:px-5'}>
            <PlanTable rows={PRO_ROWS} t={t} grouped next={next} />
          </div>
          <Accordion type="single" collapsible className="mt-3">
            <AccordionItem value="shared" className={next ? 'border-y last:border-b' : 'rounded-2xl border bg-card/20 px-4 sm:px-5'}>
              <AccordionTrigger className={next ? 'py-5 text-base' : 'text-sm'}>{t('upgradeAlreadyFree', { count: SHARED_ROWS.length })}</AccordionTrigger>
              <AccordionContent>
                <PlanTable rows={SHARED_ROWS} t={t} next={next} />
              </AccordionContent>
            </AccordionItem>
          </Accordion>
          </div>
        </section>

        {/* FAQ */}
        <section aria-labelledby="faq-heading" className={cn('mt-20', next ? 'gap-x-16 lg:grid lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]' : 'max-w-3xl')}>
          <h2 id="faq-heading" className={next ? cn(DISPLAY, 'text-[32px] leading-tight sm:text-[40px]') : 'text-2xl font-bold tracking-tight'}>{t('upgradeQuestionsHeading')}</h2>
          <Accordion type="single" collapsible className={next ? 'mt-4 border-t lg:mt-1' : 'mt-4'}>
            {FAQ.map((item) => (
              <AccordionItem key={item.q} value={item.q}>
                <AccordionTrigger className={cn('text-left font-medium', next ? 'py-5 text-base' : 'text-sm')}>{item.q}</AccordionTrigger>
                <AccordionContent className={cn(next ? 'max-w-2xl text-base text-body' : 'text-sm text-muted-foreground', 'leading-relaxed')}>{item.a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>
      </main>
    </div>
  );
}

export function UpgradePage({ live }: { live?: UpgradeLive }) {
  return (
    <Suspense>
      <UpgradeContent live={live} />
    </Suspense>
  );
}
