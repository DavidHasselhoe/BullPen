// Client-side staging for the pre-signup onboarding. Choices are made before
// an account exists, so they can't be written to Supabase yet (RLS only lets a
// user touch their own row). This module stages them; lib/onboarding/flush.ts
// writes them once the account exists.

import { sanitizeGoals, type GoalId } from '@/lib/path/paths';
import { sanitizeInterests } from './interests';

/** Onboarding's first question. Beginner and intermediate get Simple mode, advanced gets the full view (useExperienceLevel). */
export type OnboardingLevel = 'beginner' | 'intermediate' | 'advanced';

export interface StockPick {
  ticker: string;
  name: string;
}

export interface AlertChoices {
  price_alerts: boolean;
  upcoming_earnings: boolean;
  dividend_reminder: boolean;
  /** Streak reminders and new courses. Maps to two notification kinds, never a key of its own. */
  learning: boolean;
  /** The morning email (settings.notifications.email_alerts): the kinds above that are on, plus how the watchlist did. */
  email_alerts: boolean;
}

export const DEFAULT_ALERTS: AlertChoices = {
  price_alerts: true,
  upcoming_earnings: true,
  dividend_reminder: true,
  learning: true,
  email_alerts: true,
};

/** "Do you invest already?" Saved as users.settings.invests; the Home path shows "Add what you own" only for 'yes'. */
export type InvestAnswer = 'yes' | 'not_yet';

/** Everything chosen before signup, ready to be written. */
export interface PendingOnboarding {
  level: OnboardingLevel;
  picks: StockPick[];
  alerts: AlertChoices;
  invests?: InvestAnswer;
  /** "What brings you here?", up to 2 in pick order. Picks the Home path (lib/path/paths.ts). */
  goals?: GoalId[];
  /** "What are you into?" chip ids (lib/onboarding/interests.ts). Shapes the pick step's lists. */
  interests?: string[];
  /** When the choices were staged (set by the parser). Stamped on the account so a retry is recognised. */
  savedAt?: string;
}

/**
 * Whether the automatic flush after sign-in may write a staged payload to this
 * account. Only an account never set up (no level yet), or the retry of this
 * same payload: choices left in a browser (a test run, someone else's signup)
 * must not rewrite an account that was set up before them.
 */
export function takesPendingOnboarding(
  account: { experience_level?: string | null; settings?: Record<string, unknown> | null } | null,
  savedAt: string | undefined,
): boolean {
  if (!account || account.experience_level == null) return true;
  return !!savedAt && account.settings?.onboarding_staged_at === savedAt;
}

/** In-progress flow state (level is unset until the experience screen is answered). */
export interface OnboardingDraft {
  level?: OnboardingLevel;
  picks: StockPick[];
  alerts: AlertChoices;
  invests?: InvestAnswer;
  goals?: GoalId[];
  interests?: string[];
}

/** Absent rather than undefined, so a payload without the answer parses to the same shape as before. */
function investsField(value: unknown): { invests?: InvestAnswer } {
  return value === 'yes' || value === 'not_yet' ? { invests: value } : {};
}

/** Goals and interests, each absent when nothing valid was saved (payloads from before 12-11 have neither). */
function choiceFields(raw: Record<string, unknown>): { goals?: GoalId[]; interests?: string[] } {
  const goals = sanitizeGoals(raw.goals);
  const interests = sanitizeInterests(raw.interests);
  return { ...(goals.length > 0 && { goals }), ...(interests.length > 0 && { interests }) };
}

const PENDING_KEY = 'bp.pendingOnboarding.v2';
const DRAFT_KEY = 'bp.onboardingDraft.v2';
/** sessionStorage flag: this tab signed up and is waiting for the confirmation link. */
export const AWAITING_CONFIRMATION_KEY = 'bp.awaitingConfirmation';
// Keys from the old 4-question quiz. Removed on read so they can't linger.
const LEGACY_KEYS = ['bp.pendingOnboarding.v1'];
const LEGACY_SESSION_KEYS = ['bp.quizProgress.v1'];
const PENDING_TTL_MS = 48 * 60 * 60 * 1000;
const MAX_PICKS = 20;

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

/**
 * The saved level, or the old explain-style answer from payloads staged before
 * 2026-12-07: "Plain English" was beginner, "Market terms" now means the full
 * view, which is advanced.
 */
export function levelFrom(level: unknown, legacyStyle?: unknown): OnboardingLevel | undefined {
  if (level === 'beginner' || level === 'intermediate' || level === 'advanced') return level;
  if (legacyStyle === 'plain') return 'beginner';
  if (legacyStyle === 'market') return 'advanced';
  return undefined;
}

/** Only the switches turned OFF are written: an unset notification key already means enabled. */
export function notificationOverrides(alerts: AlertChoices): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const [key, on] of Object.entries(alerts)) {
    if (on) continue;
    if (key === 'learning') { out.daily_challenge_reminder = false; out.new_course = false; } else out[key] = false;
  }
  return out;
}

function sanitizePicks(value: unknown): StockPick[] {
  if (!Array.isArray(value)) return [];
  const picks: StockPick[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    const ticker = (item as StockPick)?.ticker;
    const name = (item as StockPick)?.name;
    if (typeof ticker !== 'string' || typeof name !== 'string') continue;
    const upper = ticker.trim().toUpperCase();
    if (!upper || seen.has(upper)) continue;
    seen.add(upper);
    picks.push({ ticker: upper, name });
    if (picks.length === MAX_PICKS) break;
  }
  return picks;
}

function sanitizeAlerts(value: unknown): AlertChoices | null {
  const v = value as Partial<AlertChoices> | null;
  if (
    !v ||
    typeof v.price_alerts !== 'boolean' ||
    typeof v.upcoming_earnings !== 'boolean' ||
    typeof v.dividend_reminder !== 'boolean'
  ) {
    return null;
  }
  // Drafts saved before the learning and email rows existed have no value: default them on.
  return {
    price_alerts: v.price_alerts,
    upcoming_earnings: v.upcoming_earnings,
    dividend_reminder: v.dividend_reminder,
    learning: v.learning !== false,
    email_alerts: v.email_alerts !== false,
  };
}

/** Pure parser (no storage access) so it can be tested. */
export function parsePendingOnboarding(raw: string | null, now: number): PendingOnboarding | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed.version !== 2 || typeof parsed.savedAt !== 'string') return null;
    const age = now - new Date(parsed.savedAt).getTime();
    if (Number.isNaN(age) || age > PENDING_TTL_MS) return null;
    const level = levelFrom(parsed.level, parsed.style);
    if (!level) return null;
    const alerts = sanitizeAlerts(parsed.alerts);
    if (!alerts) return null;
    return { level, picks: sanitizePicks(parsed.picks), alerts, ...investsField(parsed.invests), ...choiceFields(parsed), savedAt: parsed.savedAt };
  } catch {
    return null;
  }
}

// ── Completed choices awaiting a Supabase write (localStorage) ───────────────

export function savePendingOnboarding(p: PendingOnboarding): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(
      PENDING_KEY,
      JSON.stringify({ version: 2, savedAt: new Date().toISOString(), ...p })
    );
  } catch {
    // Storage unavailable. Never block signup over this.
  }
}

export function readPendingOnboarding(): PendingOnboarding | null {
  if (!isBrowser()) return null;
  try {
    for (const key of LEGACY_KEYS) window.localStorage.removeItem(key);
    const raw = window.localStorage.getItem(PENDING_KEY);
    const parsed = parsePendingOnboarding(raw, Date.now());
    if (raw && !parsed) window.localStorage.removeItem(PENDING_KEY);
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingOnboarding(): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(PENDING_KEY);
  } catch {
    // ignore
  }
}

// ── In-progress draft (sessionStorage: survives a refresh, not a closed tab) ─

/** Screen order before the goal and interest screens (12-11): drafts saved then stored a number. */
const LEGACY_STEP_KEYS = ['experience', 'pick_stocks', 'invests', 'alerts', 'preview'];

/**
 * Saves the screen by name, not position, so inserting a screen can't move a
 * half-finished draft onto the wrong one (it did on 11-16).
 */
export function saveDraft(stepKey: string, draft: OnboardingDraft): void {
  if (!isBrowser()) return;
  try {
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ version: 2, stepKey, draft }));
  } catch {
    // ignore
  }
}

export function readDraft(): { stepKey: string; draft: OnboardingDraft } | null {
  if (!isBrowser()) return null;
  try {
    for (const key of LEGACY_SESSION_KEYS) window.sessionStorage.removeItem(key);
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { version?: number; step?: unknown; stepKey?: unknown; draft?: Record<string, unknown> };
    const stepKey = typeof parsed.stepKey === 'string' ? parsed.stepKey : typeof parsed.step === 'number' ? LEGACY_STEP_KEYS[parsed.step] : undefined;
    if (parsed.version !== 2 || !stepKey || !parsed.draft) return null;
    return {
      stepKey,
      draft: {
        level: levelFrom(parsed.draft.level, parsed.draft.style),
        picks: sanitizePicks(parsed.draft.picks),
        alerts: sanitizeAlerts(parsed.draft.alerts) ?? DEFAULT_ALERTS,
        ...investsField(parsed.draft.invests),
        ...choiceFields(parsed.draft),
      },
    };
  } catch {
    return null;
  }
}

export function clearDraft(): void {
  if (!isBrowser()) return;
  try {
    window.sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // ignore
  }
}
