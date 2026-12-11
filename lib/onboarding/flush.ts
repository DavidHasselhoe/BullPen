import { createBrowserClient } from '@/lib/supabase/client';
import { assignPath, readStoredPath } from '@/lib/path/paths';
import { trackEvent } from '@/lib/analytics/track';
import {
  clearPendingOnboarding,
  takesPendingOnboarding,
  notificationOverrides,
  readPendingOnboarding,
} from './pending-onboarding';

/**
 * Writes the pre-signup onboarding choices now that the account exists.
 * Called from AuthProvider on every SIGNED_IN event (email and Google both
 * funnel through it), and again as a fallback retry from
 * PendingOnboardingFlush once `user` has loaded.
 *
 * Order matters for idempotency: the users row and watchlist writes are both
 * safe to repeat (update / upsert), and the pending payload is cleared only
 * after both succeed, so a partial failure retries the whole thing.
 *
 * Never throws: this is setup, not the critical path. Resolves false when
 * something failed (the payload stays for a retry), so the one caller a person
 * is waiting on, "Save and continue", can say so instead of moving on.
 */
// Both callers fire at sign-in, so without this one pick was POSTed four times.
let inFlight: Promise<boolean> | null = null;

/** `auto`: the flush that runs on its own after sign-in, see takesPendingOnboarding. */
export function flushPendingOnboardingData(userId: string, opts: { auto?: boolean } = {}): Promise<boolean> {
  inFlight ??= flush(userId, !!opts.auto).finally(() => { inFlight = null; });
  return inFlight;
}

async function flush(userId: string, auto: boolean): Promise<boolean> {
  const pending = readPendingOnboarding();
  if (!pending) return true;

  try {
    const supabase = createBrowserClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const usersTable = (supabase as any).from('users');

    // Fetch-merge-write settings so nothing already present is clobbered.
    const { data: existing } = await usersTable.select('settings, experience_level').eq('id', userId).single();
    if (auto && !takesPendingOnboarding(existing, pending.savedAt)) {
      clearPendingOnboarding();
      return true;
    }
    const settings = (existing?.settings as Record<string, unknown>) ?? {};
    const notifications = {
      ...((settings.notifications as Record<string, boolean>) ?? {}),
      ...notificationOverrides(pending.alerts),
    };

    // The Home path is picked once, here. An account that already has one
    // (a second device, a retry) keeps it and its progress, unless it was only
    // Home's level default with nothing done yet: the goal just picked wins.
    const assigned = assignPath(pending.goals, pending.level);
    const prior = readStoredPath(settings.path);
    const keep = prior && !(prior.source === 'default' && assigned.source === 'goal' && Object.keys(prior.done).length === 0);
    const path = (keep && prior) || {
      id: assigned.id,
      source: assigned.source,
      started_at: new Date().toISOString(),
      done: {},
    };

    const { error } = await usersTable
      .update({
        experience_level: pending.level,
        settings: {
          ...settings,
          notifications,
          ...(pending.invests && { invests: pending.invests }),
          ...(pending.goals && { goals: pending.goals }),
          ...(pending.interests && { interests: pending.interests }),
          path,
          ...(pending.savedAt && { onboarding_staged_at: pending.savedAt }),
        },
      })
      .eq('id', userId);
    if (error) return false;
    if (!keep) trackEvent('path_assigned', { path: path.id, source: path.source, level: pending.level });

    // Sequential, not parallel: /api/watchlist lazily creates the user's first
    // list, and parallel first calls would race to create it twice.
    for (const pick of pending.picks) {
      const res = await fetch('/api/watchlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol: pick.ticker, company_name: pick.name }),
      });
      if (!res.ok) return false;
    }

    clearPendingOnboarding();
    return true;
  } catch {
    // Network blip, RLS not ready yet. Leave the payload for the next retry.
    return false;
  }
}
