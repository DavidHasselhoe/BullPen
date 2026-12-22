'use client';

import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/use-auth';
import { startCheckout } from '@/lib/billing/checkout';
import { trackEvent } from '@/lib/analytics/track';
import type { AuthMode } from '@/components/auth/AuthModal';

// Auth forms (Supabase client, validation) only download when a CTA is clicked —
// keeps them out of the landing page's initial bundle.
const AuthModal = lazy(() => import('@/components/auth/AuthModal').then((m) => ({ default: m.AuthModal })));
import { Nav } from './Nav';
import { Hero } from './Hero';
import { Benefits } from './Benefits';
import { Explore } from './Explore';
import { Pricing } from './Pricing';
import { FAQ } from './FAQ';
import { FinalCTA } from './FinalCTA';
import { Footer } from './Footer';
import type { LandingEconomy } from '@/lib/landing/economy-snapshot';
import type { LandingAcademy, LandingBrief } from '@/lib/landing/live-cards';
import type { LandingStock } from '@/lib/landing/stock-answers';
import './landing-styles.css';

// Its own chunk, so the live page does not download the new hero.
const HeroNext = dynamic(() => import('./HeroNext').then((m) => m.HeroNext));

/** `stocks` is only passed by the Paper and Night preview (app/next/page.tsx) and turns the new look on. */
export function LandingClient({ economy = null, stocks, academy, brief }: { economy?: LandingEconomy | null; stocks?: LandingStock[]; academy?: LandingAcademy | null; brief?: LandingBrief | null } = {}) {
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  // Light is the default for now (David evaluating it live, 2026-09) — see
  // docs/landing-page-light-mode-research.md. ?theme=dark is the escape hatch
  // back to the old page for comparison during the trial. Root server-renders
  // light unconditionally (matches the new default exactly, zero
  // hydration-mismatch risk); the client-only override only ever swaps TO
  // dark, post-mount.
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const wantsDark = new URLSearchParams(window.location.search).get('theme') === 'dark';
    if (wantsDark) rootRef.current?.classList.replace('landing-light-preview', 'dark');
  }, []);
  // Not React state — a plain per-render read, deliberately. Only feeds
  // AuthModal (mounts solely on click) and Nav's UserMenu (only rendered once
  // isAuthenticated resolves true, which starts false during SSR) — neither
  // is part of the hydration-critical initial paint, so there's no mismatch
  // risk in reading window here unguarded, unlike the root div's own class
  // above which IS part of that paint and needs the effect + ref dance.
  const isDarkLanding = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('theme') === 'dark';
  const [stockIndex, setStockIndex] = useState(0);
  const [authOpen, setAuthOpen] = useState(false);
  // Once true, the modal stays mounted so close animations and state survive.
  const [authMounted, setAuthMounted] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('signup');
  const [redirectTo, setRedirectTo] = useState('/dashboard');

  const openSignUp = (location: string) => {
    trackEvent('landing_cta_clicked', { location, action: 'sign_up' });
    if (isAuthenticated) { router.push('/dashboard'); return; }
    router.push('/get-started');
  };
  const openSignIn = (location: string) => {
    trackEvent('landing_cta_clicked', { location, action: 'sign_in' });
    if (isAuthenticated) { router.push('/dashboard'); return; }
    setRedirectTo('/dashboard');
    setAuthMode('login');
    setAuthMounted(true);
    setAuthOpen(true);
  };
  // Pro CTA: already signed in → straight to Stripe checkout; otherwise sign up
  // first, then resume checkout on /upgrade with the chosen plan.
  const openSubscribe = async (cycle: 'monthly' | 'annual') => {
    trackEvent('landing_cta_clicked', { location: 'pricing', action: 'subscribe', cycle });
    if (isAuthenticated) {
      const result = await startCheckout(cycle);
      if (result.url) { window.location.href = result.url; return; }
      // Already Pro, or Stripe not ready — let /upgrade handle the messaging.
      router.push(`/upgrade?checkout=${cycle}`);
      return;
    }
    setRedirectTo(`/upgrade?checkout=${cycle}`);
    setAuthMode('signup');
    setAuthMounted(true);
    setAuthOpen(true);
  };

  return (
    // Light by default now (see rootRef effect above for the ?theme=dark
    // escape hatch). Nav's UserMenu and AuthModal both portal outside this
    // div (DropdownMenuContent/DialogContent → document.body), where only
    // <html>'s app-wide theme applies — isDarkLanding tells them which way
    // to force their own local shadcn tokens so they match whichever theme
    // this page is actually showing, regardless of the visitor's own saved
    // preference or ThemeProvider's guest default. See UserMenu's
    // forceDark/forceLight and AuthModal's forceLight, and the
    // .landing-force-light rule in app/globals.css.
    <div ref={rootRef} className={stocks ? 'bullpen-landing-root landing-next' : 'bullpen-landing-root landing-light-preview'}>

      <div className="content-layer">
        <Nav onSignIn={() => openSignIn('nav')} onSignUp={() => openSignUp('nav')} isDarkLanding={stocks ? undefined : isDarkLanding} />
        {stocks ? <HeroNext stocks={stocks} index={stockIndex} setIndex={setStockIndex} onSignUp={() => openSignUp('hero')} /> : <Hero onSignUp={() => openSignUp('hero')} />}
        <Benefits economy={economy} stock={stocks?.[stockIndex]} academy={academy} brief={brief} onSignUp={() => openSignUp('bull_demo')} />
        <Explore />
        <Pricing onSignUp={() => openSignUp('pricing')} onSubscribe={openSubscribe} />
        <FAQ />
        <FinalCTA onSignUp={() => openSignUp('final_cta')} />
        <Footer />
      </div>

      {authMounted && (
        <Suspense fallback={null}>
          <AuthModal
            open={authOpen}
            onOpenChange={setAuthOpen}
            initialMode={authMode}
            redirectTo={redirectTo}
            forceLight={!stocks && !isDarkLanding}
          />
        </Suspense>
      )}
    </div>
  );
}
