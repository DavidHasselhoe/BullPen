import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/landing/Atoms';
import { Footer } from '@/components/landing/Footer';
import { CookieSettingsButton } from '@/components/cookie-consent/CookieSettingsButton';
import '@/components/landing/landing-styles.css';

export const metadata: Metadata = {
  title: 'Cookie Policy',
  description: 'How BullPen uses cookies and similar tracking technologies.',
  alternates: { canonical: '/cookies' },
};

// Ours, not a Termly embed like /terms and /privacy: Termly's cookie scanner
// can't see what loads after consent. Update the lists and the date below when
// the app starts or stops storing something (docs/agent/legal-compliance.md).
export default function CookiePolicyPage() {
  return (
    <div className="bullpen-landing-root landing-light-preview">
      <div className="content-layer">
        <header style={{ borderBottom: '1px solid var(--border)', padding: '20px 0' }}>
          <div className="wrap" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Link href="/">
              <Logo size="sm" />
            </Link>
            <Link href="/" style={{ fontSize: 14, color: 'var(--fg-muted)' }}>
              ← Back to home
            </Link>
          </div>
        </header>

        <main className="wrap" style={{ paddingTop: 56, paddingBottom: 96 }}>
          <div className="legal-doc">
            <h1>Cookie Policy</h1>
            <p>Last updated December 23, 2026</p>
            <p>
              This page explains how Hasselø BullPen (&quot;we&quot;, &quot;us&quot;) uses cookies and similar
              browser storage on bullpeninvest.com: what we store, why, and how to change your choice.
            </p>

            <h2>The short version</h2>
            <ul>
              <li>Some cookies are needed to log you in and remember your settings. These are always on.</li>
              <li>Analytics and Google&apos;s quick sign-in prompt load only if you choose &quot;Accept all&quot;.</li>
              <li>We don&apos;t use advertising cookies.</li>
            </ul>

            <h2>Change your choice</h2>
            <p>
              You can change your mind at any time. If you switch to &quot;Necessary only&quot;, analytics stops and
              its identifiers are deleted from this browser. Your choice applies to the browser you make it in.
            </p>
            <p>
              <CookieSettingsButton className="btn btn-primary" />
            </p>
            <p>
              The same option is at the bottom of our public pages and, when you&apos;re logged in, in Settings
              under Privacy &amp; security.
            </p>

            <h2>What are cookies?</h2>
            <p>
              Cookies are small files a website saves in your browser. Websites can also save information in the
              browser&apos;s own storage, which works in a similar way. This policy covers both.
            </p>

            <h2>Always on: needed for BullPen to work</h2>
            <h3>Cookies</h3>
            <ul>
              <li><strong>sb-…-auth-token</strong>: keeps you logged in. Up to 400 days, or until you log out.</li>
              <li>
                <strong>__cf_bm</strong>: set by Cloudflare for Supabase, which runs our database and login, to tell
                people from bots. 30 minutes.
              </li>
              <li><strong>bp_lang</strong>: your language. 1 year.</li>
              <li><strong>bp_tz</strong>: your time zone, so times and greetings are right. 1 year.</li>
              <li><strong>bp_look</strong>: remembers that you turned on a preview of our new design. 1 year.</li>
              <li>
                <strong>bp_ref</strong> and <strong>bp_inv</strong>: set when you open a shared card or an invite
                link, so you and the person who sent it get the right reward if you sign up. 30 days.
              </li>
            </ul>
            <h3>Browser storage</h3>
            <p>
              We save the following in your browser. It stays until you clear your browser&apos;s data, except items
              saved only for the current tab, which are removed when you close it.
            </p>
            <ul>
              <li><strong>Your cookie choice</strong>, so we don&apos;t ask on every visit.</li>
              <li>
                <strong>Recent items</strong>: stocks you recently viewed or compared, and what you last entered in
                some of our tools.
              </li>
              <li>
                <strong>Display settings</strong>: things like chart settings, screener columns and filters, and how
                you like lists shown.
              </li>
              <li>
                <strong>What you&apos;ve already seen</strong>: for example messages you closed, and whether a
                page&apos;s opening animation has played today.
              </li>
              <li>
                <strong>Sign-up and login details</strong>: unfinished sign-up answers, whether you last used Google
                or email, and which companies&apos; results you asked us to email you.
              </li>
            </ul>

            <h2>Optional: only if you choose &quot;Accept all&quot;</h2>
            <h3>PostHog (analytics)</h3>
            <p>
              PostHog shows us which pages and features people use, and which errors they run into. It records page
              visits, clicks, errors, and basic details about your browser and device. If you&apos;re logged in,
              this is linked to your account ID, plan, experience level and sign-up date. We don&apos;t send PostHog
              your name or email address, and we don&apos;t record your screen. The data is stored in the United
              States.
            </p>
            <ul>
              <li><strong>ph_…_posthog</strong>: a cookie and browser storage that recognize your browser. The cookie lasts 1 year.</li>
              <li><strong>ph_…</strong> (other names): browser storage that keeps track of the current visit.</li>
              <li><strong>__ph_opt_in_out_…</strong>: remembers if you later turn analytics off or on again.</li>
            </ul>
            <p>
              <a href="https://posthog.com/privacy" target="_blank" rel="noopener noreferrer">PostHog&apos;s privacy policy</a>
            </p>
            <h3>Google&apos;s quick sign-in prompt</h3>
            <p>
              If you&apos;re not logged in, Google can offer to log you in with one click. To do that, the page loads
              a script from Google, which can read Google&apos;s own cookies in your browser.
            </p>
            <ul>
              <li><strong>g_state</strong>: remembers if you closed the prompt, so it isn&apos;t shown too often. Set by Google&apos;s script.</li>
            </ul>
            <p>
              <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Google&apos;s privacy policy</a>
            </p>

            <h2>Visitor counts without cookies</h2>
            <p>
              Our hosting provider, Vercel, counts page visits and measures how fast pages load. It does this without
              cookies, so it runs whichever choice you make.
            </p>

            <h2>Other companies&apos; pages</h2>
            <p>
              When you pay, connect a broker or choose &quot;Continue with Google&quot;, you go to a page run by
              Stripe, SnapTrade or Google. Our <Link href="/privacy">Privacy Policy</Link> and{' '}
              <Link href="/terms">Terms</Link> are shown from Termly. These companies may set their own cookies, and
              their own policies apply.
            </p>

            <h2>Your browser&apos;s settings</h2>
            <p>
              You can also block or delete cookies in your browser&apos;s settings. If you block the ones that are
              always on, you may not be able to log in.
            </p>

            <h2>Changes and questions</h2>
            <p>
              We update this page when what we store changes. The date at the top shows the latest update. Questions?
              Email <a href="mailto:contact@bullpeninvest.com">contact@bullpeninvest.com</a> or write to Hasselø
              BullPen, Tiriltunga 19, 6518 Kristiansund N, Norway. Phone: +47 954 02 213.
            </p>
          </div>
        </main>

        <Footer />
      </div>
    </div>
  );
}
