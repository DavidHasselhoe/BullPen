'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { SpinnerIcon } from '@/components/icons/spinner';
import { useAuth } from '@/hooks/use-auth';
import { useEntitlements } from '@/hooks/use-entitlements';
import { useTrialDays } from '@/hooks/use-trial-days';
import { useWatchlist } from '@/hooks/use-watchlist';
import { Logo } from '@/components/landing/Atoms';
import { OnboardingProgress } from '@/components/get-started/OnboardingProgress';
import { TOTAL_STEPS, onboardingRootClass } from '@/components/get-started/GetStartedFlow';
import { PRICING } from '@/lib/billing/entitlements';
import { QUOTAS } from '@/lib/billing/quotas';
import { startCheckout, type BillingCycle } from '@/lib/billing/checkout';
import { renewalTerms } from '@/lib/billing/trial-copy';
import { TrialTimeline } from '@/components/billing/TrialTimeline';
import { VerifyEmailNotice } from '@/components/billing/VerifyEmailNotice';
import { trackEvent } from '@/lib/analytics/track';
import { AWAITING_CONFIRMATION_KEY } from '@/lib/onboarding/pending-onboarding';
import { safeNext } from '@/lib/auth/auth';
import '@/components/landing/landing-styles.css';

export default function TrialOfferPage() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const { isPro } = useEntitlements();
  const { days: trialDays, isLoading: trialLoading } = useTrialDays();
  const { data: watchlist } = useWatchlist();
  const router = useRouter();
  const [cycle, setCycle] = useState<BillingCycle>('annual');
  const [status, setStatus] = useState<'idle' | 'loading' | 'error' | 'unavailable' | 'verify'>('idle');
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  // Arrived straight from confirming the email: in this tab via the wait
  // screen (session flag), or in the tab the email link opened (?confirmed=1).
  // Read in an initializer, not an effect: nothing renders until auth has
  // loaded, so the server's `false` never reaches the markup.
  const [justConfirmed] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      return new URLSearchParams(window.location.search).get('confirmed') === '1'
        || sessionStorage.getItem(AWAITING_CONFIRMATION_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try { sessionStorage.removeItem(AWAITING_CONFIRMATION_KEY); } catch { /* ignore */ }
  }, []);

  // Where a new account was headed when setup took over (setupOr): the
  // stock, the gated action, the lesson. A checkout destination is this
  // offer already, so declining it goes to the usual place instead.
  const [after] = useState(() => {
    if (typeof window === 'undefined') return null;
    const next = safeNext(new URLSearchParams(window.location.search).get('next'));
    return next && !next.startsWith('/upgrade') ? next : null;
  });
  // A full load, so a gate's ?resume on it reaches SignupGateProvider.
  const leaveTo = (fallback: string) => (after ? window.location.replace(after) : router.replace(fallback));

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated) router.replace('/get-started');
    else if (isPro) leaveTo('/dashboard');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- leaveTo only reads `after` (fixed) and router
  }, [isLoading, isAuthenticated, isPro, router]);

  useEffect(() => {
    if (!isLoading && isAuthenticated && !isPro) {
      trackEvent('get_started_step_viewed', { step_key: 'trial_offer', step_number: 5 });
      trackEvent('trial_offer_viewed', {});
      // Stripe's cancel_url brings them back here: they saw checkout and left.
      if (new URLSearchParams(window.location.search).get('checkout') === 'cancelled') {
        trackEvent('trial_checkout_cancelled', {});
      }
    }
  }, [isLoading, isAuthenticated, isPro]);

  // The frame renders while auth loads or a redirect is underway, never a blank screen.
  const ready = !isLoading && !trialLoading && isAuthenticated && !isPro;
  const yearlySaving = Math.round((1 - PRICING.proAnnualPerMonth / PRICING.proMonthly) * 100);

  const lead = watchlist?.[0]?.symbol;
  // Answered "Yes, I own stocks or funds" in onboarding: the free path goes
  // where they add them (type in, import a file, ask Bull, connect a broker).
  const investor = (user?.settings as { invests?: unknown } | null | undefined)?.invests === 'yes';
  const terms = renewalTerms(cycle, { days: trialDays });

  async function start() {
    setStatus('loading');
    trackEvent('trial_offer_started', { cycle });
    const result = await startCheckout(cycle, { returnTo: 'onboarding' });
    // What the click led to, so the funnel can tell Stripe checkout from the
    // verify-email gate or an error. Beacon: the page navigates away next.
    const outcome = result.url ? 'checkout' : result.alreadyPro ? 'already_pro'
      : result.emailUnverified ? 'verify_email' : result.waitlisted ? 'unavailable' : 'error';
    trackEvent('trial_offer_outcome', { cycle, outcome }, { transport: 'sendBeacon' });
    if (result.url) {
      window.location.href = result.url;
      return;
    }
    if (result.alreadyPro) {
      leaveTo('/dashboard');
      return;
    }
    if (result.emailUnverified) {
      setUnverifiedEmail(result.email ?? null);
      setStatus('verify');
      return;
    }
    setStatus(result.waitlisted ? 'unavailable' : 'error');
  }

  const benefits = [
    lead ? `Why Today? explains what moved ${lead}, the day it moves` : 'Why Today? explains what moved a stock, the day it moves',
    'Deep Dive reports on any company, in plain language',
    // One shared brief for everyone, not per user: never say it covers "your stocks".
    'A Daily Brief every morning: what moved and what to watch today',
    `Up to ${QUOTAS.chat.proCap} Ask Bull questions a day, plus unlimited alerts`,
  ];

  return (
    <div className={onboardingRootClass(user?.settings)}>
      <div className="page-bg" aria-hidden />
      <div className="page-noise" aria-hidden />
      <div className="content-layer">
        <header style={{ borderBottom: '1px solid var(--border)', padding: '24px 0' }}>
          <div className="wrap">
            <Logo size="sm" />
          </div>
        </header>

        {ready && <main className="onboarding-body" style={{ padding: '80px 0' }}>
          <div className="wrap onboarding-step trial-offer" style={{ maxWidth: 520, margin: '0 auto' }}>
            <div className="step-progress" style={{ marginBottom: 32 }}>
              <OnboardingProgress stepIndex={TOTAL_STEPS - 1} totalSteps={TOTAL_STEPS} />
            </div>

            <div className="step-ask">
            <h1
              className="headline"
              style={{ margin: '0 0 12px', fontSize: 'clamp(26px, 3.4vw, 34px)', color: 'var(--fg)', textAlign: 'center' }}
            >
              Try Pro free for a {trialDays > PRICING.trialDays ? 'month.' : 'week.'}
            </h1>
            <p style={{ margin: '0 0 28px', textAlign: 'center', fontSize: 16, color: 'var(--fg-muted)' }}>
              {justConfirmed ? 'All set. ' : ''}Every Pro feature for {trialDays} days{trialDays > PRICING.trialDays ? ", thanks to your friend's link" : ''}.
            </p>

            {/* A left-aligned list centred as a block, so it lines up under the centred headline. */}
            <ul style={{ listStyle: 'none', margin: '0 auto', padding: 0, width: 'fit-content', maxWidth: '100%', display: 'flex', flexDirection: 'column', gap: 10 }}>
              {benefits.map((b) => (
                <li key={b} style={{ display: 'flex', gap: 10, fontSize: 15, color: 'var(--fg)' }}>
                  <span aria-hidden style={{ color: 'var(--accent)' }}>✓</span>
                  {b}
                </li>
              ))}
            </ul>
            </div>

            <div className="step-answer">
            <div role="radiogroup" aria-label="Billing" style={{ display: 'flex', gap: 8, marginTop: 28 }}>
              {(['annual', 'monthly'] as const).map((c) => {
                const selected = cycle === c;
                return (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setCycle(c)}
                    style={{
                      flex: 1, padding: '12px 14px', borderRadius: 12, cursor: 'pointer', textAlign: 'left', color: 'var(--fg)',
                      border: `1px solid ${selected ? 'var(--accent)' : 'var(--border)'}`,
                      background: selected ? 'var(--accent-soft)' : 'var(--surface)',
                    }}
                  >
                    <span style={{ display: 'block', fontSize: 13, fontWeight: 600 }}>
                      {c === 'annual' ? 'Yearly' : 'Monthly'}
                      {c === 'annual' && <span style={{ fontWeight: 500, color: 'var(--accent)' }}> · save {yearlySaving}%</span>}
                    </span>
                    <span className="mono" style={{ display: 'block', fontSize: 13, color: 'var(--fg-muted)' }}>
                      ${c === 'annual' ? PRICING.proAnnualPerMonth : PRICING.proMonthly}/mo{c === 'annual' ? ' billed yearly' : ''}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Today, the reminder, the charge: said before they commit. */}
            <TrialTimeline annual={cycle === 'annual'} days={trialDays} className="mx-auto mt-6 w-fit" marketing />

            <button
              type="button"
              className="btn btn-primary"
              onClick={start}
              disabled={status === 'loading'}
              aria-busy={status === 'loading'}
              style={{ width: '100%', justifyContent: 'center', marginTop: 20 }}
            >
              {status === 'loading' ? <><SpinnerIcon size={16} className="animate-spin" aria-hidden /> One moment</> : 'Start my free week'}
            </button>

            {/* The auto-renewal disclosure is legally load-bearing: readable size, muted not dim. */}
            <p style={{ margin: '12px 0 0', textAlign: 'center', fontSize: 13, color: 'var(--fg-muted)', lineHeight: 1.6 }}>
              <strong style={{ color: 'var(--fg-muted)', fontWeight: 600 }}>{terms.chargeLine}</strong>{' '}
              {terms.cancelLine}{' '}
              <Link href="/terms" style={{ textDecoration: 'underline' }}>Terms</Link>
            </p>

            {status === 'verify' && (
              <VerifyEmailNotice email={unverifiedEmail} onVerified={start} className="mt-4" />
            )}
            {status === 'error' && (
              <p role="alert" style={{ margin: '12px 0 0', textAlign: 'center', fontSize: 13, color: 'var(--down)' }}>
                We couldn&apos;t open checkout. Please try again.
              </p>
            )}
            {status === 'unavailable' && (
              <p role="status" style={{ margin: '12px 0 0', textAlign: 'center', fontSize: 13, color: 'var(--fg-muted)' }}>
                Trials aren&apos;t available right now. You can start one later from your account.
              </p>
            )}

            <p style={{ margin: '24px 0 0', textAlign: 'center' }}>
              <Link
                href={after ?? (investor ? '/holdings' : '/dashboard')}
                onClick={(e) => {
                  trackEvent('trial_offer_skipped', { to: after ? 'next' : investor ? 'holdings' : 'dashboard' }, { transport: 'sendBeacon' });
                  if (after) { e.preventDefault(); leaveTo(after); }
                }}
                // A real tap target and readable: declining must be as easy to find as accepting.
                style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 12px', fontSize: 15, color: 'var(--fg-muted)', textDecoration: 'underline', textUnderlineOffset: 4 }}
              >
                Continue with Free
              </Link>
            </p>
            </div>
          </div>
        </main>}
      </div>
    </div>
  );
}
