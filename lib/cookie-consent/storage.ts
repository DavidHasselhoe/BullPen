export type CookieConsentValue = 'accepted' | 'rejected';

interface StoredConsent {
  value: CookieConsentValue;
  ts: number;
}

const STORAGE_KEY = 'bullpen_cookie_consent';

/** Fired on `window` whenever consent is set, so listeners (e.g. the PostHog
 * provider) can react without a page reload — `detail` is the new value. */
export const COOKIE_CONSENT_CHANGE_EVENT = 'bullpen:cookie-consent-change';

const SETTINGS_OPEN_EVENT = 'bullpen:cookie-settings-open';

/** Shows the banner again so an earlier choice can be changed ("Cookie settings"). */
export function openCookieSettings(): void {
  // The mark app/layout.tsx sets for a visitor who already chose hides the banner.
  document.documentElement.removeAttribute('data-consent');
  window.dispatchEvent(new Event(SETTINGS_OPEN_EVENT));
}

export function onCookieSettingsOpen(cb: () => void): () => void {
  window.addEventListener(SETTINGS_OPEN_EVENT, cb);
  return () => window.removeEventListener(SETTINGS_OPEN_EVENT, cb);
}

export function getStoredConsent(): CookieConsentValue | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredConsent>;
    if (parsed.value === 'accepted' || parsed.value === 'rejected') return parsed.value;
    return null;
  } catch {
    return null;
  }
}

export function setStoredConsent(value: CookieConsentValue): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: StoredConsent = { value, ts: Date.now() };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // localStorage unavailable (private browsing, quota, disabled) — fail
    // silently; the banner will simply reappear next visit.
  }
  window.dispatchEvent(new CustomEvent<CookieConsentValue>(COOKIE_CONSENT_CHANGE_EVENT, { detail: value }));
}
