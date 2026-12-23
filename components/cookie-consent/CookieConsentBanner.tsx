'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import {
  COOKIE_CONSENT_CHANGE_EVENT,
  getStoredConsent,
  onCookieSettingsOpen,
  setStoredConsent,
  type CookieConsentValue,
} from '@/lib/cookie-consent/storage';

const subscribeConsent = (cb: () => void) => {
  window.addEventListener(COOKIE_CONSENT_CHANGE_EVENT, cb);
  return () => window.removeEventListener(COOKIE_CONSENT_CHANGE_EVENT, cb);
};
const noSubscribe = () => () => {};

/**
 * Server-rendered for everyone so it paints with the page: drawn after
 * hydration, it was the late LCP element on /stock pages. A returning visitor's
 * choice lives in localStorage, which the server can't see, so the inline
 * script in app/layout.tsx marks <html data-consent> before first paint (the
 * CSS below hides it), and the client snapshot removes it at hydration.
 * "Cookie settings" (openCookieSettings) brings it back to change the choice.
 */
export function CookieConsentBanner() {
  const { t } = useTranslation('common');
  const pathname = usePathname();
  const consent = useSyncExternalStore(subscribeConsent, getStoredConsent, () => null);
  const [reopened, setReopened] = useState(false);
  const bannerRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => onCookieSettingsOpen(() => {
    openerRef.current = document.activeElement as HTMLElement | null;
    setReopened(true);
    requestAnimationFrame(() => bannerRef.current?.focus());
  }), []);

  const choose = (value: CookieConsentValue) => {
    setStoredConsent(value);
    setReopened(false);
    if (reopened) openerRef.current?.focus();
  };

  // The landing page sets its own theme on its root (light by default,
  // ?theme=dark flips it), independent of <html>'s app theme, which is what
  // this banner otherwise follows; it showed light on the dark landing.
  const landing = useSyncExternalStore(
    noSubscribe,
    () =>
      pathname === '/'
        ? document.querySelector('.bullpen-landing-root.dark') ? 'dark' : 'light'
        : null,
    () => (pathname === '/' ? 'light' : null),
  );

  return (
    (!consent || reopened) && (
        <div
          ref={bannerRef}
          tabIndex={-1}
          role="region"
          aria-label={t('cookieBannerLabel')}
          // AIPanelToggle steps out on phones while this is on the page.
          data-cookie-banner=""
          // CSS entrance, not framer-motion: this banner was the only thing on
          // every page that pulled in framer (~44KB gzipped) for one slide-in.
          // It leaves without an exit animation.
          // left-4/bottom-5, matching NotificationToast's positioning (see
          // components/notifications/NotificationToast.tsx) — keeps clear of
          // the bottom-right "Ask Bull" toggle, with the same mobile tab-bar
          // clearance offset. On phones it is full width, so it cannot keep
          // clear: z-[51] puts it over the toggle (same z-50, later in the DOM,
          // so it painted "Ask Bull" across Accept all) until a choice is made.
          // Phones get a compact banner sitting just above the tab bar: the full
          // one covered the first screen's main button (the trial CTA on /upgrade).
          // Hidden while a modal dialog is open: Radix sets pointer-events:none
          // on <body> then, so z-[51] left the banner painted over the dialog
          // but untappable, and on a phone it sat on the signup form's submit
          // (a tap on "Accept all" pressed "Create account"). It comes back
          // when the dialog closes. Phones also hide it under a dropdown's bottom
          // sheet (components/ui/dropdown-menu.tsx), modal or not.
          // The landing page (/) has no mobile tab bar, so there the banner sits
          // at the bottom edge: lifted for a tab bar that isn't there, it
          // covered the hero's stock chips (2026-11-24 critique).
          className={`outline-none animate-in fade-in zoom-in-95 slide-in-from-bottom-5 duration-300 ease-out motion-reduce:zoom-in-100 motion-reduce:slide-in-from-bottom-0 fixed bottom-5 left-4 ${landing ? 'max-md:[bottom:calc(0.75rem+env(safe-area-inset-bottom))]' : 'max-md:[bottom:calc(3.5rem+0.5rem+env(safe-area-inset-bottom))]'} z-[51] [html[data-consent]_&]:hidden w-[calc(100vw-2rem)] max-w-sm rounded-2xl border bg-background p-4 shadow-lg max-sm:p-3 [body[style*='pointer-events:_none']_&]:hidden max-sm:[body:has([data-slot=dropdown-menu-content])_&]:hidden ${landing === 'dark' ? 'dark text-foreground' : landing === 'light' ? 'landing-force-light text-foreground' : ''}`}
        >
          <p className="text-sm text-foreground max-sm:text-xs">
            {t('cookieBannerText')}{' '}
            <Link href="/cookies" className="underline underline-offset-2 hover:text-foreground">
              {t('cookieBannerLearnMore')}
            </Link>
          </p>
          {consent && (
            <p className="mt-2 text-sm text-muted-foreground max-sm:text-xs">
              {t(consent === 'accepted' ? 'cookieBannerCurrentAll' : 'cookieBannerCurrentNecessary')}
            </p>
          )}
          <div className="mt-3 flex justify-end gap-2 max-sm:mt-2">
            <Button variant="outline" size="sm" onClick={() => choose('rejected')}>
              {t('cookieBannerNecessaryOnly')}
            </Button>
            <Button
              size="sm"
              // Dark ink on emerald, like the landing CTA: white on emerald-500 was 2.5:1.
              className="bg-emerald-500 text-emerald-950 font-semibold hover:bg-emerald-400"
              onClick={() => choose('accepted')}
            >
              {t('cookieBannerAcceptAll')}
            </Button>
          </div>
        </div>
    )
  );
}
