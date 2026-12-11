/**
 * Learning paths: a short list of real things to learn and do in BullPen,
 * picked from onboarding's "What brings you here?" and shown on Home as
 * "Your path". Plan: docs/research/learning-path-plan-2026-12-08.md.
 *
 * Code, not data: changing a path is a reviewable diff. Pure (no React, no
 * Supabase) so the progress route, the Home card, onboarding and
 * `npm run test-paths` all read the same definitions.
 *
 * Legal line (plan section 5): every step is a feature or a lesson, never an
 * investing action, and every stock a step names is one the person already
 * follows. Goals are uses of BullPen, not investment objectives.
 */

export const GOAL_IDS = ['learn', 'keep_up', 'research', 'dividends'] as const;
export type GoalId = (typeof GOAL_IDS)[number];
export type PathId = GoalId;

export const MAX_GOALS = 2;

/** Onboarding copy. English only, like every onboarding screen (David, 12-08). */
export const GOALS: { id: GoalId; label: string; sub: string }[] = [
  { id: 'learn', label: 'Learn how investing works', sub: 'Short lessons and plain-English answers.' },
  { id: 'keep_up', label: 'Keep up with my stocks', sub: "Know why they move and what's coming up." },
  { id: 'research', label: 'Research companies', sub: 'Health, valuation and the numbers behind a company.' },
  { id: 'dividends', label: 'Understand dividends', sub: 'How payouts work and what they add up to.' },
];

/**
 * Actions with no table of their own: the action records a mark (POST /api/path).
 * The Bull steps mark when their own button sends that question: "Ask Bull how a
 * dividend is covered" is done when it was asked, not after any chat at all.
 */
export const MARKS = ['compare', 'health_score', 'dividend_calc', 'bull_explain', 'bull_why_moved', 'bull_dividend_cover'] as const;
export type Mark = (typeof MARKS)[number];

/** What makes a step done. Each maps to one cheap query in /api/path/progress. */
export type Signal =
  | { kind: 'watchlist'; min: number }
  | { kind: 'holding' }
  | { kind: 'alert' }
  | { kind: 'course_done'; slug: string }
  | { kind: 'course_started'; slug: string }
  | { kind: 'challenges'; min: number }
  | { kind: 'active_days'; min: number }
  | { kind: 'deep_dive' }
  | { kind: 'saved_screen' }
  | { kind: 'mark'; mark: Mark };

/** Where a step's button goes. The Home card turns these into links and taps. */
export type StepAction =
  | { kind: 'search' }
  | { kind: 'href'; href: string }
  /** A page about the person's first followed stock; falls back to search when they follow none. */
  | { kind: 'stock'; hash?: string }
  /** The alert dialog for their first followed stock, opened right on Home. */
  | { kind: 'alert' }
  /** A new Deep Dive on their first followed stock. */
  | { kind: 'deep_dive' }
  /** Compare, prefilled with their first two followed stocks. */
  | { kind: 'compare' }
  /** The dividend calculator, seeded with their first followed stock. */
  | { kind: 'dividend_calc' }
  /** Opens Bull with an `ai` namespace prompt key; `{{name}}` is their first followed stock. */
  | { kind: 'bull'; promptKey: string; fallbackKey: string }
  | { kind: 'none' };

export interface PathStep {
  /** Unique across paths, so a step two paths share (compare, holdings) is one stamp. */
  id: string;
  signal: Signal;
  action: StepAction;
  /** Shown only to people who answered "Yes, I own stocks or funds". */
  investorsOnly?: boolean;
}

export interface PathDef {
  id: PathId;
  /** First Academy course for this goal: Academy's "Next up" prefers it, and its lock is lifted. */
  course: string;
  /** Offered when this path is finished, unless the second onboarding goal says otherwise. */
  next: PathId | null;
  steps: PathStep[];
}

export const PATHS: PathDef[] = [
  {
    id: 'learn',
    course: 'what-is-a-stock',
    next: 'keep_up',
    steps: [
      { id: 'follow_3', signal: { kind: 'watchlist', min: 3 }, action: { kind: 'search' } },
      { id: 'course_what_is_a_stock', signal: { kind: 'course_done', slug: 'what-is-a-stock' }, action: { kind: 'href', href: '/academy/what-is-a-stock' } },
      { id: 'bull_explain', signal: { kind: 'mark', mark: 'bull_explain' }, action: { kind: 'bull', promptKey: 'pathPromptExplainPe', fallbackKey: 'pathPromptExplainPeAny' } },
      { id: 'course_index_funds', signal: { kind: 'course_started', slug: 'index-funds-and-fees' }, action: { kind: 'href', href: '/academy/index-funds-and-fees' } },
      { id: 'challenges_3', signal: { kind: 'challenges', min: 3 }, action: { kind: 'href', href: '/academy' } },
      { id: 'first_alert', signal: { kind: 'alert' }, action: { kind: 'alert' } },
    ],
  },
  {
    id: 'keep_up',
    course: 'reading-a-stock-price',
    next: 'research',
    steps: [
      { id: 'add_holdings', signal: { kind: 'holding' }, action: { kind: 'href', href: '/holdings' }, investorsOnly: true },
      { id: 'follow_5', signal: { kind: 'watchlist', min: 5 }, action: { kind: 'search' } },
      { id: 'bull_why_moved', signal: { kind: 'mark', mark: 'bull_why_moved' }, action: { kind: 'bull', promptKey: 'starterPromptWhyMoving', fallbackKey: 'pathPromptWhyMoveAny' } },
      { id: 'price_alert', signal: { kind: 'alert' }, action: { kind: 'alert' } },
      { id: 'course_why_stocks_move', signal: { kind: 'course_done', slug: 'reading-a-stock-price' }, action: { kind: 'href', href: '/academy/reading-a-stock-price' } },
      { id: 'active_3_days', signal: { kind: 'active_days', min: 3 }, action: { kind: 'none' } },
    ],
  },
  {
    id: 'research',
    course: 'company-fundamentals',
    next: null,
    steps: [
      { id: 'health_score', signal: { kind: 'mark', mark: 'health_score' }, action: { kind: 'stock', hash: 'nav-health' } },
      { id: 'compare', signal: { kind: 'mark', mark: 'compare' }, action: { kind: 'compare' } },
      { id: 'course_fundamentals', signal: { kind: 'course_done', slug: 'company-fundamentals' }, action: { kind: 'href', href: '/academy/company-fundamentals' } },
      { id: 'deep_dive', signal: { kind: 'deep_dive' }, action: { kind: 'deep_dive' } },
      { id: 'saved_screen', signal: { kind: 'saved_screen' }, action: { kind: 'href', href: '/tools/screener' } },
    ],
  },
  {
    id: 'dividends',
    course: 'dividends-income',
    next: 'research',
    steps: [
      { id: 'course_dividends', signal: { kind: 'course_done', slug: 'dividends-income' }, action: { kind: 'href', href: '/academy/dividends-income' } },
      { id: 'dividend_calc', signal: { kind: 'mark', mark: 'dividend_calc' }, action: { kind: 'dividend_calc' } },
      { id: 'bull_dividend_cover', signal: { kind: 'mark', mark: 'bull_dividend_cover' }, action: { kind: 'bull', promptKey: 'pathPromptDividendCover', fallbackKey: 'pathPromptDividendCoverAny' } },
      { id: 'compare', signal: { kind: 'mark', mark: 'compare' }, action: { kind: 'compare' } },
      { id: 'add_holdings', signal: { kind: 'holding' }, action: { kind: 'href', href: '/holdings' }, investorsOnly: true },
    ],
  },
];

export const PATH_BY_ID = new Map(PATHS.map((p) => [p.id, p]));

export function isGoalId(v: unknown): v is GoalId {
  return typeof v === 'string' && (GOAL_IDS as readonly string[]).includes(v);
}

/** Up to MAX_GOALS known goals, deduped, in pick order. */
export function sanitizeGoals(value: unknown): GoalId[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(isGoalId))].slice(0, MAX_GOALS);
}

/** The steps this person sees: "Add what you own" only for people who said they invest. */
export function visibleSteps(path: PathDef, invests: unknown): PathStep[] {
  return path.steps.filter((s) => !s.investorsOnly || invests === 'yes');
}

/**
 * The first goal picked, else the experience level's default (beginner learns,
 * intermediate keeps up, advanced researches), else Keep up.
 */
export function assignPath(goals: readonly GoalId[] | undefined, level: unknown): { id: PathId; source: 'goal' | 'default' } {
  if (goals && goals.length > 0) return { id: goals[0], source: 'goal' };
  const byLevel: Record<string, PathId> = { beginner: 'learn', intermediate: 'keep_up', advanced: 'research' };
  return { id: (typeof level === 'string' && byLevel[level]) || 'keep_up', source: 'default' };
}

/** The path offered after `id`: the second onboarding goal if it's still to do, else the ladder. */
export function nextPath(id: PathId, goals: readonly GoalId[] | undefined, finished: readonly string[]): PathId | null {
  const second = goals?.find((g) => g !== id && !finished.includes(g));
  if (second) return second;
  const next = PATH_BY_ID.get(id)?.next ?? null;
  return next && !finished.includes(next) ? next : null;
}

/** settings.path, as stored. */
export interface StoredPath {
  id: PathId;
  source: 'goal' | 'default' | 'changed';
  started_at: string;
  /** stepId -> ISO. Stamped once, never removed: selling everything doesn't un-tick a step. */
  done: Record<string, string>;
  marks?: Partial<Record<Mark, string>>;
  finished_at?: string;
  /** Earlier finished paths. */
  history?: { id: PathId; finished_at: string }[];
}

export function readStoredPath(value: unknown): StoredPath | null {
  const v = value as Partial<StoredPath> | null | undefined;
  if (!v || !isGoalId(v.id)) return null;
  return {
    id: v.id,
    source: v.source === 'goal' || v.source === 'changed' ? v.source : 'default',
    started_at: typeof v.started_at === 'string' ? v.started_at : new Date(0).toISOString(),
    done: v.done && typeof v.done === 'object' ? v.done : {},
    ...(v.marks && typeof v.marks === 'object' && { marks: v.marks }),
    ...(typeof v.finished_at === 'string' && { finished_at: v.finished_at }),
    ...(Array.isArray(v.history) && { history: v.history.filter((h) => h && isGoalId(h.id)) }),
  };
}

/** i18n keys (discover namespace) for a step's label and one-line why. */
export function stepKeys(stepId: string): { label: string; hint: string } {
  const camel = stepId.replace(/(^|_)(\w)/g, (_, __, c: string) => c.toUpperCase());
  return { label: `pathStep${camel}`, hint: `pathStep${camel}Hint` };
}
