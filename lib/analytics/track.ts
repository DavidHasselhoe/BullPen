/**
 * The one door to posthog-js. The library (~240KB, the biggest script on
 * every page) is imported on demand: PostHogProvider calls loadPostHog() only
 * once analytics consent is on file, so a visitor who hasn't accepted (every
 * first visit, every crawler) never downloads it.
 *
 * trackEvent() never needs a consent check from its callers. Before PostHog
 * is initialized it queues the event, and PostHogProvider flushes the queue
 * right after init: with the library loading on demand, events fired by a
 * page's mount effects would otherwise land before it and vanish. Only events
 * from a visitor whose consent is already on file are queued: an action taken
 * before accepting is never sent later.
 */
import type { CaptureOptions, PostHog } from 'posthog-js';
import { getStoredConsent } from '@/lib/cookie-consent/storage';

let instance: PostHog | null = null;
let loading: Promise<PostHog> | null = null;

/** Capped, for a session where init never comes (no PostHog key, e.g. local dev). */
const MAX_PENDING = 50;
const pending: Array<[string, Record<string, unknown> | undefined, CaptureOptions | undefined]> = [];

export function loadPostHog(): Promise<PostHog> {
  loading ??= import('posthog-js').then((m) => (instance = m.default));
  return loading;
}

/**
 * The initialized client, or null before init or without consent. Consent is
 * read every time: posthog.reset() (sign-out) also clears PostHog's own opt-out,
 * so touching the client after a withdrawal would switch tracking back on.
 */
export function loadedPostHog(): PostHog | null {
  return instance?.__loaded && getStoredConsent() === 'accepted' ? instance : null;
}

/**
 * Consent withdrawn: stop capturing and delete what PostHog stored. Opting out
 * alone keeps its cookie and localStorage, and reset() sends a request, so
 * neither is enough. Only PostHog's own opt-out mark (__ph_opt_in_out_) stays.
 */
export function stopPostHog(): void {
  pending.length = 0;
  if (!instance?.__loaded) return;
  instance.opt_out_capturing();
  instance.set_config({ disable_persistence: true });
  for (const store of [localStorage, sessionStorage]) {
    for (const key of Object.keys(store)) if (key.startsWith('ph_')) store.removeItem(key);
  }
}

/** Accepted again after a withdrawal: starts over as a new visitor. True if it had been stopped. */
export function resumePostHog(posthog: PostHog): boolean {
  if (!posthog.has_opted_out_capturing()) return false;
  posthog.set_config({ disable_persistence: false });
  posthog.reset(true); // Before opting in: reset() clears the choice.
  posthog.opt_in_capturing({ captureEventName: false });
  return true;
}

/** Sends what was tracked before init. PostHogProvider calls it after init. */
export function flushPendingEvents(posthog: PostHog): void {
  for (const [name, properties, options] of pending.splice(0)) posthog.capture(name, properties, options);
}

export function trackEvent(name: string, properties?: Record<string, unknown>, options?: CaptureOptions): void {
  const posthog = loadedPostHog();
  if (posthog) posthog.capture(name, properties, options);
  else if (pending.length < MAX_PENDING && getStoredConsent() === 'accepted') pending.push([name, properties, options]);
}
