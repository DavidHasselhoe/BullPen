import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Newsreader } from "next/font/google";
import { cookies } from "next/headers";
import { VercelAnalytics } from "@/components/analytics/VercelAnalytics";
import { SpeedInsights } from "@vercel/speed-insights/next";
// Analytics: ERR_BLOCKED_BY_CLIENT = ad blocker (uBlock, etc.). Harmless - analytics won't run for those users.
// Enable Web Analytics in Vercel Dashboard: Project → Analytics → Enable, then redeploy.
import "./globals.css";
import "./windows-next.css";
import { Providers } from "./providers";
import { getRequestLocale, getRequestPathname, loadResources } from "@/lib/i18n/server";
import { AuthNavigation } from "@/components/navigation/AuthNavigation";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { AIPanelProvider } from "@/components/ai/AIPanelProvider";
import { AIPanelToggle } from "@/components/ai/AIPanelToggle";
import { CommandPaletteProvider } from "@/components/command-palette/CommandPaletteProvider";
import { PendingOnboardingFlush } from "@/components/onboarding/PendingOnboardingFlush";
import { AgeCheckGate } from "@/components/auth/AgeCheckGate";
import { GoogleOneTap } from "@/components/auth/GoogleOneTap";
import { NotificationToastListener } from "@/components/notifications/NotificationToastListener";
import { ReleaseNotesDialogHost } from "@/components/notifications/ReleaseNotesDialog";
import { CookieConsentBanner } from "@/components/cookie-consent/CookieConsentBanner";
import { PostHogProvider } from "@/components/analytics/PostHogProvider";
import { PwaBoot } from "@/components/pwa/PwaBoot";
import { PageTransition } from "@/components/ui/PageTransition";
import { LookPreviewPill } from "@/components/theme/LookPreviewPill";
import { preconnect } from "react-dom";
import { Suspense } from "react";
import { isDarkTheme } from "@/components/theme/theme-choice";
import { getServerProfile } from "@/lib/auth/server-session";

import { SITE_URL } from '@/lib/site';
import { LOOK_COOKIE, NEW_LOOK_DEFAULT, isNewLook } from "@/lib/look";
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Paper and Night's display face (DESIGN.md §3). Not preloaded: only the
// /next preview uses it until the switch, and the browser fetches it on use.
const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  axes: ["opsz"],
  preload: false,
});


export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    template: "%s | BullPen",
    default: "BullPen: investing, explained",
  },
  description: "Track your portfolio, screen stocks, set price alerts, and get AI-powered market insights, all in one place.",
  openGraph: {
    siteName: "BullPen",
    type: "website",
  },
  icons: {
    // Search engines (Google, Bing) don't evaluate the `media` condition on
    // favicon links, so they need one unconditional default — icon-light.png
    // reads correctly on the plain white/light background most crawlers and
    // browser chrome default to. Browsers that DO support prefers-color-scheme
    // favicons still get the light/dark pair below for their own tab chrome.
    icon: [
      { url: "/icon-light.png" },
      { url: "/icon-light.png", media: "(prefers-color-scheme: light)" },
      { url: "/icon-dark.png", media: "(prefers-color-scheme: dark)" },
    ],
    // iOS paints transparency black, so the Home Screen icon is on opaque white.
    apple: "/apple-touch-icon.png",
  },
  appleWebApp: { capable: true, title: "BullPen", statusBarStyle: "default" },
};

// viewport-fit=cover: the tab bar, chat input and page bottom already pad by
// env(safe-area-inset-*), which is 0 until the page covers the whole screen.
// The installed iPhone app had a dead band under the tab bar instead.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const ORGANIZATION_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "BullPen",
  legalName: "Hasselø BullPen",
  url: SITE_URL,
  logo: `${SITE_URL}/icon-light.png`,
  description:
    "Investment research and portfolio-tracking platform for everyday investors: real-time market data, AI-powered analysis, and educational tools.",
  // Ties the BullPen entity to its real public profiles — one of the few
  // legitimate levers for a bare, one-word brand query ("bullpen") to
  // resolve to us rather than an unrelated same-name result.
  sameAs: [
    "https://www.instagram.com/bullpeninvest/",
    "https://discord.gg/whDqmFvEdF",
  ],
};

const WEBSITE_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "BullPen",
  // "bullpen" alone is shared with baseball and other products; the unique name helps Google's site-name pick.
  alternateName: ["BullPen Invest", "bullpeninvest.com"],
  url: SITE_URL,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Warm the Supabase connection before the first client fetch/logo needs it
  // (Lighthouse: ~110ms LCP). Both pools: images connect without CORS, the
  // supabase-js fetches with it, and browsers keep the two separate.
  if (process.env.NEXT_PUBLIC_SUPABASE_URL) {
    preconnect(process.env.NEXT_PUBLIC_SUPABASE_URL);
    preconnect(process.env.NEXT_PUBLIC_SUPABASE_URL, { crossOrigin: "anonymous" });
  }
  // Reading headers() here (via getRequestLocale/getRequestPathname) makes
  // every route dynamically rendered, including the currently-static
  // marketing/legal pages — an accepted trade-off for Phase 1 of the i18n
  // effort: marketing translation is out of scope, most in-app pages are
  // already force-dynamic, and these are cheap text renders. Splitting into
  // two root layouts (marketing vs. app) via route groups would avoid this
  // and is deferred; see the i18n plan's Phase 0.2 for the full reasoning.
  const [locale, pathname] = await Promise.all([getRequestLocale(), getRequestPathname()]);
  // The signed-in profile rides along with the page so AuthProvider starts
  // signed in: user queries start at hydration instead of after a browser
  // round trip to Supabase. Null without a session cookie (no RPC at all).
  const [resources, initialUser] = await Promise.all([loadResources(locale, pathname), getServerProfile()]);
  // Paper and Night, or the old look (lib/look.ts, DESIGN.md §8).
  const lookNext = isNewLook((await cookies()).get(LOOK_COOKIE)?.value);

  // Theme from the saved profile (isDarkTheme). No profile (guest, or the
  // profile wait timed out) renders light; ThemeProvider corrects it on load.
  return (
    <html
      lang={locale}
      // The consent script below adds data-consent before React hydrates.
      suppressHydrationWarning
      className={`${isDarkTheme(initialUser?.settings) ? "dark " : ""}${lookNext ? `look-next paper-grain ${newsreader.variable} ` : ""}h-full ${geistSans.variable} ${geistMono.variable}`}
    >
      <body className="antialiased h-full min-h-screen overflow-x-hidden scrollbar-hide">
        {/* Hides the server-rendered cookie banner before first paint for a
            visitor who already chose (localStorage, see CookieConsentBanner). */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var c=JSON.parse(localStorage.getItem('bullpen_cookie_consent')||'null');if(c&&(c.value==='accepted'||c.value==='rejected'))document.documentElement.setAttribute('data-consent','')}catch(e){}",
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(ORGANIZATION_JSON_LD) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(WEBSITE_JSON_LD) }}
        />
        <Providers locale={locale} resources={resources} initialUser={initialUser}>
          <ThemeProvider>
            <AIPanelProvider>
              <CommandPaletteProvider>
                <AuthNavigation />
                <AgeCheckGate />
                <GoogleOneTap />
                <PendingOnboardingFlush />
                <NotificationToastListener />
                <ReleaseNotesDialogHost />
                <CookieConsentBanner />
                <PostHogProvider />
                <Suspense fallback={null}><PwaBoot /></Suspense>
                <PageTransition>{children}</PageTransition>
                <AIPanelToggle />
                {lookNext && !NEW_LOOK_DEFAULT && <Suspense fallback={null}><LookPreviewPill /></Suspense>}
                {process.env.VERCEL === '1' && (
                  <>
                    <VercelAnalytics />
                    <SpeedInsights />
                  </>
                )}
              </CommandPaletteProvider>
            </AIPanelProvider>
          </ThemeProvider>
        </Providers>
      </body>
    </html>
  );
}
