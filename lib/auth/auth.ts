// Auth Utilities
// Client-side authentication helpers using Supabase Auth

import { createBrowserClient } from '../supabase/client';
import { maybeClaimShareAttribution } from './share-attribution';
import { setLastUsedAuthMethod } from './last-used-method';
import { unsubscribeThisDevice } from '../push/client';
import { deletePushSubscription } from '@/app/actions/push';
import { slugToSymbol } from '@/lib/assets/asset-type';
import { trackEvent } from '@/lib/analytics/track';

export interface AuthUser {
  id: string;
  email: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
  role: string;
  bio: string | null;
  /** Self-reported, from the signup age gate. Null on accounts made before it
   *  shipped and on Google sign-ups, which AgeCheckGate then asks. */
  date_of_birth: string | null;
  /** When the signup terms and age confirmation were accepted. Null on accounts
   *  created before the checkbox existed. */
  terms_accepted_at: string | null;
  experience_level: 'beginner' | 'intermediate' | 'advanced' | null;
  market_focus: 'US' | 'EU' | 'BOTH' | null;
  risk_profile: 'conservative' | 'balanced' | 'aggressive' | null;
  // INTEGER in DB (migration 026): 1 = free, 2 = admin/staff, 3 = paid Pro.
  // Use `tierFromUser()` / `isPro()` from `lib/billing/tier.ts` instead of comparing this directly.
  account_tier: number | null;
  // Referral-reward bonus Pro access (migrations 114/115), independent of
  // account_tier and never touched by the Stripe webhook. See tierFromUser().
  pro_bonus_until: string | null;
  /** Stripe subscription status written by the billing webhook ('trialing',
   *  'active', 'canceled', ...); null with no subscription. Comes back with
   *  the rest of the row from get_own_profile. */
  stripe_status: string | null;
  settings: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
  last_login_at: string | null;
}

export interface SignUpParams {
  email: string;
  password: string;
  /** YYYY-MM-DD from the signup age gate. Stored as auth user metadata, which
   *  the handle_new_user trigger copies to users.date_of_birth and rejects if
   *  it is under 18 (migrations 146 and 147). */
  dateOfBirth?: string;
  /** Whether the terms and 18-or-over confirmation was ticked. Recorded as
   *  users.terms_accepted_at, so the acceptance has a date attached to it. */
  termsAccepted?: boolean;
  /** Relative path the email confirmation link lands on after sign-in. */
  next?: string;
}

export interface SignInParams {
  email: string;
  password: string;
}

export interface AuthResult {
  success: boolean;
  user?: AuthUser | null;
  error?: string;
  requiresEmailConfirmation?: boolean;
  /** Signup only: the address already has an account. */
  emailInUse?: boolean;
  /** Sign-in only: which failure, so the form can say it in the user's language. */
  errorCode?: 'invalid_credentials' | 'email_not_confirmed' | 'network' | 'rate_limited';
}

const EMAIL_IN_USE_ERROR = 'An account with this email already exists. Sign in instead.';

const RATE_LIMITED_ERROR = 'Too many attempts. Please wait a few minutes and try again.';

/** /auth/callback URL that continues to `next` after sign-in (relative paths only). */
function authCallbackUrl(next?: string): string {
  const callback = new URL('/auth/callback', window.location.origin);
  if (next && next.startsWith('/') && !next.startsWith('//')) callback.searchParams.set('next', next);
  return callback.toString();
}

/**
 * For the "confirm your email" wait screen. Tries the sign-in the user would do
 * anyway: Supabase refuses it with email_not_confirmed until the link is
 * clicked (on any device), then it succeeds and the waiting tab is signed in
 * without the user leaving the page.
 */
export async function signInIfConfirmed(
  email: string,
  password: string
): Promise<'confirmed' | 'waiting' | 'slow_down' | 'failed'> {
  const supabase = createBrowserClient();
  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (data.session) {
      setLastUsedAuthMethod('email');
      void maybeClaimShareAttribution();
      return 'confirmed';
    }
    const { code, status } = (error ?? {}) as { code?: string; status?: number };
    const message = error?.message ?? '';
    if (code === 'email_not_confirmed' || /email.*not.*confirmed/i.test(message)) return 'waiting';
    if (status === 429 || code === 'over_request_rate_limit') return 'slow_down';
    return /fetch|network|timeout|abort/i.test(message) ? 'waiting' : 'failed';
  } catch {
    return 'waiting';
  }
}

export async function resendSignupConfirmation(email: string, next?: string): Promise<boolean> {
  const supabase = createBrowserClient();
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: authCallbackUrl(next) },
  });
  return !error;
}

/**
 * Server-side throttle check for login/signup/reset (see
 * app/api/auth/rate-limit-check/route.ts for why this exists as a separate
 * gate rather than being built into Supabase's own client call). Fails open
 * on network error — a throttle check that can't reach our own server
 * shouldn't block auth entirely, and Supabase has its own platform-level
 * rate limits as a backstop.
 */
async function checkAuthThrottle(action: 'login' | 'signup' | 'reset', identifier: string): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/rate-limit-check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, identifier }),
    });
    if (res.status === 429) return false;
    return true;
  } catch {
    return true;
  }
}

/**
 * Records a login outcome for the soft-lockout mechanism (see
 * lib/security/login-lockout.ts) — fire-and-forget, never blocks the login
 * flow on its own network round-trip.
 */
function reportLoginOutcome(email: string, outcome: 'success' | 'failure'): void {
  fetch('/api/auth/report-failed-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: email, outcome }),
  }).catch(() => {});
}

/**
 * Signs up a new user with email and password
 * Creates user in Supabase Auth and public.users table
 */
export async function signUp(params: SignUpParams): Promise<AuthResult> {
  const supabase = createBrowserClient();

  try {
    if (!(await checkAuthThrottle('signup', params.email))) {
      return { success: false, error: RATE_LIMITED_ERROR };
    }

    // Step 1: Create user in Supabase Auth
    // With email confirmation on, the link lands on /auth/callback, which signs
    // the user in and continues to `next`.
    const { data: authData, error: authError } = await supabase.auth.signUp({
      email: params.email,
      password: params.password,
      options: {
        emailRedirectTo: authCallbackUrl(params.next),
        // Read by the handle_new_user trigger, which is where the age rule is
        // actually enforced. An under-18 date aborts the whole signUp.
        data: {
          ...(params.dateOfBirth ? { date_of_birth: params.dateOfBirth } : {}),
          ...(params.termsAccepted ? { terms_accepted: 'true' } : {}),
        },
      },
    });

    if (authError) {
      // Duplicates used to be masked as a successful "check your inbox" so the
      // form couldn't reveal which emails are registered. That left real users
      // waiting for an email Supabase never sends, so they are now told the
      // address is taken (David's call, 2026-09-15). checkAuthThrottle above
      // still rate-limits probing.
      const code = (authError as { code?: string }).code;
      const isDuplicate =
        code === 'user_already_exists' ||
        code === 'email_exists' ||
        /already registered|already exists/i.test(authError.message);
      if (isDuplicate) {
        return { success: false, error: EMAIL_IN_USE_ERROR, emailInUse: true };
      }

      const msg = /fetch|network|timeout/i.test(authError.message)
        ? 'Connection failed. Please check your network and try again.'
        : authError.message;
      return { success: false, error: msg };
    }

    if (!authData.user) {
      return { success: false, error: 'Failed to create user' };
    }

    // With email confirmation on, Supabase doesn't error on an address that
    // already has a confirmed account: it returns a placeholder user with no
    // identities and sends nothing (auth log: user_repeated_signup).
    if (authData.user.identities?.length === 0) {
      return { success: false, error: EMAIL_IN_USE_ERROR, emailInUse: true };
    }

    // Step 2: Check if session is available
    // After signUp(), Supabase may or may not automatically sign in the user
    // If email confirmation is required, there will be no session yet
    // The trigger should still create the profile automatically via SECURITY DEFINER
    let session = authData.session;
    
    // If no session, wait a bit and check again (in case of async session creation)
    if (!session) {
      await new Promise(resolve => setTimeout(resolve, 500));
      const { data: { session: checkSession } } = await supabase.auth.getSession();
      session = checkSession || null;
    }

    // Step 3: Handle email confirmation case
    // If email confirmation is enabled, there's no session yet
    // The trigger should have created the profile, but we can't verify it via RLS without a session
    // In this case, we'll assume the trigger worked and return success with a message
    if (!session) {
      // Email confirmation is required - trigger should have created the profile
      // We can't verify it without a session due to RLS, but the trigger runs with SECURITY DEFINER
      // So it should have worked. Return success with a special indicator.
      return {
        success: true,
        user: {
          id: authData.user.id,
          email: params.email,
          username: null,
          full_name: null,
          avatar_url: null,
          role: 'user',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          last_login_at: null,
        } as AuthUser,
        requiresEmailConfirmation: true,
      };
    }

    // Step 4: Session is available - verify profile exists
    // The database trigger should automatically create the row
    // Poll for the profile to appear (up to 3 seconds)
    let userProfile = null;
    let attempts = 0;
    const maxAttempts = 6; // 6 attempts * 500ms = 3 seconds

    while (attempts < maxAttempts && !userProfile) {
      await new Promise(resolve => setTimeout(resolve, 500));
      
      // Sensitive columns aren't selectable via the base table for the
      // browser client anymore — see migration 121_users_column_scoping.sql.
      // This RPC is scoped hard to auth.uid() server-side.
      const { data: profile, error: profileError } = await supabase.rpc('get_own_profile');

      if (profile && !profileError) {
        userProfile = profile;
        break;
      }

      attempts++;
    }

    // Step 5: If profile still doesn't exist, try to insert manually (fallback)
    // We have a session, so the RLS policy should allow the insert
    if (!userProfile) {
      const { data: newProfile, error: insertError } = await supabase
        .from('users')
        .insert({
          id: authData.user.id,
          email: params.email,
          role: 'user',
        })
        .select()
        .single();

      if (insertError) {
        // Provide a more helpful error message
        let errorMessage = 'Failed to create user profile. Please try signing in.';
        
        if (insertError.message) {
          errorMessage = insertError.message;
        } else if (typeof insertError === 'string') {
          errorMessage = insertError;
        } else if (insertError.details) {
          errorMessage = insertError.details;
        } else if (insertError.hint) {
          errorMessage = insertError.hint;
        } else if (insertError.code) {
          errorMessage = `Database error: ${insertError.code}`;
        } else {
          errorMessage = 'Failed to create user profile. Please try signing in instead.';
        }
        
        return {
          success: false,
          error: errorMessage,
        };
      }

      userProfile = newProfile;
    }

    if (userProfile) {
      await maybeClaimShareAttribution();
    }

    return {
      success: true,
      user: userProfile as AuthUser,
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    const friendly = /fetch|network|timeout|abort/i.test(msg)
      ? 'Connection failed. Please check your network and try again.'
      : msg;
    return { success: false, error: friendly };
  }
}

/** Ensures a row exists in public.users (fallback if trigger missed). No-op if row exists. */
async function ensureUserProfileExists(
  supabase: ReturnType<typeof createBrowserClient>,
  userId: string,
  email: string
): Promise<void> {
  await supabase
    .from('users')
    .upsert(
      { id: userId, email, updated_at: new Date().toISOString() },
      { onConflict: 'id', ignoreDuplicates: true }
    );
}

/** Fetch user profile with retry on abort (handles production fetch cancellation). */
async function fetchUserProfileWithRetry(
  supabase: ReturnType<typeof createBrowserClient>,
  userId: string,
  maxRetries = 2
): Promise<{ data: AuthUser | null; error: string | null }> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      // Sensitive columns aren't selectable via the base table for the
      // browser client anymore — see migration 121_users_column_scoping.sql.
      // This RPC is scoped hard to auth.uid() server-side, so it's already
      // implicitly filtered to the caller's own row (userId is always the
      // current session's own id here).
      const { data, error } = await supabase.rpc('get_own_profile');

      if (!error && data) return { data: data as AuthUser, error: null };
      const msg = error?.message ?? '';
      const isAbort = /abort|signal/i.test(msg);
      if (isAbort && attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
        continue;
      }
      return { data: null, error: msg || 'Profile not found' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      const isAbort = /abort|signal/i.test(msg);
      if (isAbort && attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
        continue;
      }
      return { data: null, error: msg };
    }
  }
  return { data: null, error: 'Failed to fetch user profile' };
}

/**
 * Signs in a user with email and password
 * Updates last_login_at on success
 */
export async function signIn(params: SignInParams): Promise<AuthResult> {
  const supabase = createBrowserClient();

  try {
    if (!(await checkAuthThrottle('login', params.email))) {
      return { success: false, error: RATE_LIMITED_ERROR, errorCode: 'rate_limited' };
    }

    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email: params.email,
      password: params.password,
    });

    if (authError) {
      const code = (authError as { code?: string }).code;
      const isUnconfirmed = code === 'email_not_confirmed' || /email.*not.*confirmed/i.test(authError.message);
      if (isUnconfirmed) {
        // Not a credential failure — the password was correct, so this shouldn't
        // count toward the lockout mechanism (see reportLoginOutcome below).
        return {
          success: false,
          error: 'Please confirm your email before signing in. Check your inbox (and spam folder) for the confirmation link.',
          errorCode: 'email_not_confirmed',
        };
      }
      const isNetworkError = /fetch|network|timeout|abort|signal/i.test(authError.message);
      // Only count genuine credential failures toward lockout — a dropped
      // connection isn't evidence of a guessed password.
      if (!isNetworkError) reportLoginOutcome(params.email, 'failure');
      const msg = isNetworkError ? 'Connection failed. Please check your network and try again.' : authError.message;
      const errorCode = isNetworkError
        ? 'network'
        : (authError as { code?: string }).code === 'invalid_credentials' || /invalid login credentials/i.test(authError.message)
          ? 'invalid_credentials'
          : undefined;
      return { success: false, error: msg, errorCode };
    }

    if (!authData.user) {
      return { success: false, error: 'Failed to sign in' };
    }

    reportLoginOutcome(params.email, 'success');

    const userId = authData.user.id;
    const email = authData.user.email ?? params.email;

    // Ensure users row exists (fallback if DB trigger missed)
    await ensureUserProfileExists(supabase, userId, email);

    // Update last_login_at
    await supabase.from('users').update({ last_login_at: new Date().toISOString() }).eq('id', userId);

    // Safety net for the "email confirmation required" signup path: signUp()
    // returns before a session exists there, so it can't claim attribution
    // itself — the user's first real sign-in does it instead. No-ops
    // instantly once already attributed, so safe on every sign-in.
    await maybeClaimShareAttribution();

    // Fetch user profile (with retry on abort)
    const { data: userProfile, error: profileError } = await fetchUserProfileWithRetry(supabase, userId);

    if (profileError || !userProfile) {
      const errMsg = /abort|signal|fetch|network/i.test(profileError ?? '')
        ? 'Connection was interrupted. Please try again.'
        : 'Failed to fetch user profile. Please try again.';
      return { success: false, error: errMsg };
    }

    setLastUsedAuthMethod('email');
    return { success: true, user: userProfile };
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    const friendly = /fetch|network|timeout|abort|signal/i.test(msg)
      ? 'Connection failed. Please check your network and try again.'
      : msg;
    return { success: false, error: friendly };
  }
}

/**
 * Clears Supabase auth session from localStorage.
 * Used when logout API returns 403 (session_not_found) - the server has no session,
 * but the client may still have a stale one. Clearing ensures the user appears logged out after reload.
 */
function clearSupabaseAuthStorage(): void {
  if (typeof window === 'undefined') return;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return;

  const match = url.match(/https:\/\/([^.]+)\.supabase\.co/);
  const projectRef = match?.[1];
  if (!projectRef) return;

  const prefix = `sb-${projectRef}-`;
  const keysToRemove: string[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key?.startsWith(prefix)) keysToRemove.push(key);
  }
  keysToRemove.forEach((k) => window.localStorage.removeItem(k));
}

/**
 * Signs out the current user
 * Uses scope: 'local' to avoid 403 from Supabase global logout (common after deploy or with stale sessions).
 * Local scope clears the session in this browser without invalidating other devices.
 * When the API returns 403 (session_not_found), we manually clear localStorage since Supabase may not.
 */
export async function signOut(): Promise<{ success: boolean; error?: string }> {
  const supabase = createBrowserClient();

  // Before the session goes: the server action needs it. A shared browser must not keep pushing the last user's alerts.
  // Never blocks sign-out; unsubscribeThisDevice only touches the local PushManager.
  try {
    const endpoint = await unsubscribeThisDevice();
    if (endpoint) await deletePushSubscription(endpoint);
  } catch (e) {
    console.error('[auth] push cleanup on sign-out:', e);
  }

  try {
    const { error } = await supabase.auth.signOut({ scope: 'local' });

    if (error) {
      // 403/session_not_found: server has no session, but client may have stale one in localStorage.
      // Supabase does not clear storage on API failure - we must do it so reload shows logged-out state.
      const status = (error as { status?: number }).status;
      const is403 =
        status === 403 ||
        error.message?.includes('403') ||
        error.message?.toLowerCase().includes('forbidden') ||
        /session_not_found/i.test(error.message ?? '');
      if (is403) {
        clearSupabaseAuthStorage();
        return { success: true };
      }
      return {
        success: false,
        error: error.message,
      };
    }

    // API succeeded - Supabase clears storage, but we clear too as a safety measure
    clearSupabaseAuthStorage();
    return { success: true };
  } catch (error) {
    // Network/403 errors - still treat as success; clear storage so reload shows logged-out state
    const msg = error instanceof Error ? error.message : 'Unknown error';
    if (/403|forbidden|fetch|network|session_not_found/i.test(msg)) {
      clearSupabaseAuthStorage();
      return { success: true };
    }
    return {
      success: false,
      error: msg,
    };
  }
}

/**
 * Gets the current session
 */
export async function getSession() {
  const supabase = createBrowserClient();
  return await supabase.auth.getSession();
}

/**
 * Sends a password reset email. The link redirects to /auth/reset-password,
 * which exchanges the code for a recovery session and lets the user set a new password.
 * Always returns success (regardless of whether the email is registered) to avoid
 * leaking account existence.
 */
export async function sendPasswordResetEmail(email: string): Promise<{ success: boolean; error?: string }> {
  const supabase = createBrowserClient();

  try {
    if (!(await checkAuthThrottle('reset', email))) {
      return { success: false, error: RATE_LIMITED_ERROR };
    }

    const redirectTo = new URL('/auth/reset-password', window.location.origin).toString();
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });

    if (error) {
      const msg = /fetch|network|timeout/i.test(error.message)
        ? 'Connection failed. Please check your network and try again.'
        : error.message;
      return { success: false, error: msg };
    }

    return { success: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    const friendly = /fetch|network|timeout|abort/i.test(msg)
      ? 'Connection failed. Please check your network and try again.'
      : msg;
    return { success: false, error: friendly };
  }
}

/**
 * Signs in with Google OAuth
 * According to Supabase docs: https://supabase.com/docs/guides/auth/social-login/auth-google
 */
export async function signInWithGoogle(next?: string): Promise<{ success: boolean; error?: string }> {
  const supabase = createBrowserClient();

  try {
    // Carry the post-auth destination (e.g. /upgrade?checkout=annual) through OAuth.
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: authCallbackUrl(next),
      },
    });

    if (error) {
      const msg = /fetch|network|timeout|522/i.test(error.message)
        ? 'Connection failed. Please check your network and try again.'
        : error.message;
      return { success: false, error: msg };
    }

    return { success: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    const friendly = /fetch|network|timeout|abort/i.test(msg)
      ? 'Connection failed. Please check your network and try again.'
      : msg;
    return { success: false, error: friendly };
  }
}

/**
 * A brand-new account that hasn't been through setup. Only /get-started
 * stages its choices before signup; every other way in (Google from a
 * sign-in button, One Tap, /register, the Watch prompt) used to land on Home
 * with no personalisation and no trial offer, which was all 3 real signups
 * from 09-15 to 10-05. The week cap keeps older accounts that never set a
 * level from being sent through it on every sign-in.
 */
export async function needsSetup(userId: string): Promise<boolean> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data } = await (createBrowserClient() as any)
    .from('users').select('experience_level, created_at').eq('id', userId).maybeSingle();
  return !!data && data.experience_level == null && Date.now() - Date.parse(data.created_at) < 7 * 864e5;
}

export const SETUP_PATH = '/get-started?setup=1';

/**
 * A same-site path from ?next, or null. Parsed the way the browser will: a
 * prefix check alone let `/\evil.com` and `/%09/evil.com` through, which the
 * browser reads as `//evil.com` (the trial page redirects Pro users without a click).
 */
export function safeNext(raw: string | null | undefined): string | null {
  if (!raw || !raw.startsWith('/')) return null;
  const base = 'https://same.invalid';
  try {
    const u = new URL(raw, base);
    // The raw string, not the normalised path: `/.//evil.com` normalises to `//evil.com`.
    return u.origin === base ? raw : null;
  } catch {
    return null;
  }
}

/**
 * Where to send someone who just signed in or up, by any route: the forms,
 * the sign-up dialog and its gates, /auth/callback (Google, email links) and
 * One Tap. A brand-new account goes through setup first, whatever page it was
 * made on; where it was headed rides along as ?next and setup ends there (the
 * stock it was on, a gated action's ?resume, checkout). Until 12-08 only a
 * default landing (Home, /) gave way to setup, so a signup from a stock page,
 * a gate or Google anywhere skipped onboarding and got an unpersonalised app.
 * Everyone else (existing accounts) goes straight to `dest`.
 */
export async function setupOr(dest: string, user?: { id: string; created_at: string }): Promise<string> {
  const u = user ?? (await createBrowserClient().auth.getUser()).data.user;
  if (!u) return dest;
  // Back to the stock they signed up on: a new account keeps it on its watchlist.
  await keepPageStock(dest, u);
  // Already in onboarding (its own signup form, the trial offer it ends on).
  if (dest.startsWith('/get-started')) return dest;
  if (!(await needsSetup(u.id).catch(() => false))) return dest;
  return dest === '/dashboard' || dest === '/' ? SETUP_PATH : `${SETUP_PATH}&next=${encodeURIComponent(dest)}`;
}

const PAGE_STOCK = /^\/(?:stock|etf|asset)\/([^/?#]+)/;

/**
 * An account made on a stock, fund or asset page keeps that one on its
 * watchlist. Signing up anywhere but the landing page skips setup and its
 * stock picks, and an account with nothing tracked gets an empty Home, no
 * first-week checklist and no morning email: 7 of the 18 real signups from
 * 09-15 to 11-30 came in that way and none came back. Only a just-made
 * account (10 min), so signing in to an old one never adds anything. Adding
 * twice is a no-op (addWatchlistItem), so a resumed Watch click is fine.
 * Returns whether a stock was added, so callers can refresh the watchlist.
 */
export async function keepPageStock(path: string, user?: { created_at: string }): Promise<boolean> {
  const m = path.match(PAGE_STOCK);
  if (!m) return false;
  const createdAt = user?.created_at ?? (await createBrowserClient().auth.getUser()).data.user?.created_at;
  if (!createdAt || Date.now() - Date.parse(createdAt) > 10 * 60_000) return false;
  const symbol = slugToSymbol(decodeURIComponent(m[1]));
  const res = await fetch('/api/watchlist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbol }),
  }).catch(() => null);
  // Nobody asked for this add, so there is nothing to show them when it
  // fails; record it so a broken seed can't go unnoticed.
  if (!res?.ok) trackEvent('signup_page_stock_failed', { symbol, status: res?.status ?? 0 });
  return !!res?.ok;
}
