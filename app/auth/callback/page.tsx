'use client';

/**
 * OAuth Callback Page (PKCE flow)
 *
 * Supabase redirects here after Google (or any provider) login with a ?code=
 * query param. We await exchangeCodeForSession() so the session is persisted.
 * AuthProvider receives SIGNED_IN via onAuthStateChange and updates state.
 * We use router.replace() — no full reload needed.
 */

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createBrowserClient } from '@/lib/supabase/client';
import { maybeClaimShareAttribution } from '@/lib/auth/share-attribution';
import { setLastUsedAuthMethod } from '@/lib/auth/last-used-method';
import { keepPageStock, needsSetup, SETUP_PATH } from '@/lib/auth/auth';
import { trackEvent } from '@/lib/analytics/track';
import { Loader2 } from 'lucide-react';

function AuthCallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const error = searchParams.get('error');
    const errorDescription = searchParams.get('error_description');
    const code = searchParams.get('code');

    if (error) {
      const msg = errorDescription || error;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: synchronize URL error param into state
      setAuthError(msg);
      setTimeout(() => router.replace(`/login?error=${encodeURIComponent(msg)}`), 1500);
      return;
    }

    const supabase = createBrowserClient();
    let redirected = false;
    // SIGNED_IN and INITIAL_SESSION can both arrive for one sign-in.
    let trackedSignup = false;
    const DEBUG = false; // Set true to log callback flow

    // Honor ?next (relative paths only) so OAuth can resume checkout on /upgrade.
    const next = searchParams.get('next');
    const dest = next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';
    // Only the default landing is swapped for setup. A real destination
    // (checkout, the trial offer, the stock they were watching) still wins.
    const isDefault = dest === '/dashboard' || dest === '/';

    const redirectHome = async (user: { id: string; created_at: string }) => {
      if (redirected) return;
      redirected = true;
      const setup = isDefault && (await needsSetup(user.id).catch(() => false));
      // Back to the stock they signed up on: a new account keeps it on its watchlist.
      if (!isDefault) await keepPageStock(dest, user);
      router.replace(setup ? SETUP_PATH : dest);
    };

    const runExchange = async () => {
      if (redirected || !code) return;
      if (DEBUG) console.log('[Auth Callback] exchanging code...');

      const { data, error: exErr } = await supabase.auth.exchangeCodeForSession(code);

      if (DEBUG) console.log('[Auth Callback] exchange result', exErr ? exErr.message : 'ok');
      if (exErr) {
        const { data: { session } } = await supabase.auth.getSession();
        if (session) void redirectHome(session.user);
        return;
      }

      // One-time sign-in side effects live in the SIGNED_IN listener below,
      // not here: this success branch is usually never reached (see there).
      if (data.session) void redirectHome(data.session.user);
    };

    const checkSession = () =>
      supabase.auth.getSession().then(({ data: { session } }) => {
        if (session) void redirectHome(session.user);
        return !!session;
      });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      // createBrowserClient() has detectSessionInUrl: true, so the SDK often
      // exchanges the ?code= itself before runExchange()'s own manual call
      // below gets to it — that manual call then fails with an "already used"
      // code error and falls through to its no-op recovery branch, so nothing
      // in its success path runs. This listener fires on SIGNED_IN regardless
      // of which side wins that race, so it's the reliable place for one-time
      // sign-in side effects. The share-referral RPC is idempotent (row lock +
      // referral_reward_claimed_at check), so a repeat SIGNED_IN is harmless.
      // INITIAL_SESSION covers the SDK finishing its exchange before this
      // listener subscribed: it then only ever sees INITIAL_SESSION, never
      // SIGNED_IN. Gated on `code` so a plain visit with an old session no-ops.
      if ((event === 'SIGNED_IN' || (event === 'INITIAL_SESSION' && code)) && session) {
        // Email confirmation links land here too, not only Google OAuth.
        const isGoogle = session.user.app_metadata?.provider === 'google';
        setLastUsedAuthMethod(isGoogle ? 'google' : 'email');
        void maybeClaimShareAttribution();
        // The Google button logs signup_form_submitted, then the page is gone,
        // so its success can only be seen here. "New" = created moments ago
        // (One Tap uses the same test); a returning user signing in is not a signup.
        const isNew = Date.now() - Date.parse(session.user.created_at) < 120_000;
        if (isGoogle && isNew && !trackedSignup) {
          trackedSignup = true;
          trackEvent('signup_form_succeeded', { source: 'google_redirect', method: 'google' });
        }
      }
      if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session) void redirectHome(session.user);
    });

    if (code) {
      void runExchange();
    } else {
      checkSession();
    }

    return () => subscription.unsubscribe();
  }, [router, searchParams]);

  if (authError) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-destructive">Authentication failed: {authError}</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Completing sign in…</p>
      </div>
    </div>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      }
    >
      <AuthCallbackContent />
    </Suspense>
  );
}
