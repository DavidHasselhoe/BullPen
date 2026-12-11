/**
 * The Home "Your path" card's one endpoint (plan: docs/research/learning-path-plan-2026-12-08.md).
 *
 * GET   Progress on the current path. Every step is ticked from data the app
 *       already keeps (watchlist, Bull chats, alerts, Academy, ...), and a step
 *       seen done is stamped into users.settings.path.done once, so it stays
 *       done (selling everything doesn't un-tick "Add what you own") and can be
 *       counted in SQL. An account with no path gets its default here.
 * POST  { action: 'change', id } picks another path; { action: 'next' } starts
 *       the path offered after a finished one; { action: 'mark', mark } records
 *       an action with no table of its own (Compare, Health Score, dividend
 *       calculator).
 *
 * ponytail: settings is one jsonb blob written read-merge-write from several
 * places, so two writes in the same second can drop one key. Derived steps
 * re-stamp on the next load; a lost mark is one tap to redo. A jsonb_set RPC
 * is the upgrade if it ever shows up.
 */
import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/security/api-security';
import { createServerClient } from '@/lib/supabase/client';
import { OPEN_POSITION_FILTER } from '@/lib/holdings/open-position';
import {
  assignPath,
  isGoalId,
  MARKS,
  nextPath,
  PATH_BY_ID,
  PATHS,
  readStoredPath,
  sanitizeGoals,
  visibleSteps,
  type Mark,
  type PathStep,
  type Signal,
  type StoredPath,
} from '@/lib/path/paths';

type Db = ReturnType<typeof createServerClient>;
type Settings = Record<string, unknown>;

async function loadUser(db: Db, userId: string): Promise<{ settings: Settings; level: unknown } | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (db as any).from('users').select('settings, experience_level').eq('id', userId).single();
  if (error || !data) return null;
  return { settings: (data.settings as Settings) ?? {}, level: data.experience_level };
}

async function saveSettings(db: Db, userId: string, settings: Settings): Promise<boolean> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (db as any).from('users').update({ settings }).eq('id', userId);
  if (error) console.error('[api/path] settings write failed', error);
  return !error;
}

/** Head-only count; a failed query counts as 0 (the step stays open) and is logged. */
async function count(query: PromiseLike<{ count: number | null; error: unknown }>, what: string): Promise<number> {
  const { count: n, error } = await query;
  if (error) console.error(`[api/path] ${what} count failed`, error);
  return n ?? 0;
}

/** What each signal measures right now, for the steps in view. One query per kind, all in parallel. */
async function measure(db: Db, userId: string, steps: PathStep[], stored: StoredPath) {
  const kinds = new Set(steps.map((s) => s.signal.kind));
  const slugs = steps.flatMap((s) => ('slug' in s.signal ? [s.signal.slug] : []));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const q = (table: string) => (db as any).from(table).select('*', { count: 'exact', head: true }).eq('user_id', userId);

  const [watchlist, holding, alert, challenges, activeDays, deepDive, savedScreen, courses] = await Promise.all([
    kinds.has('watchlist')
      ? // Distinct symbols: one stock on two lists is still one stock.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (db as any).from('user_watchlist').select('symbol').eq('user_id', userId).limit(100)
          .then(({ data, error }: { data: { symbol: string }[] | null; error: unknown }) => {
            if (error) console.error('[api/path] watchlist read failed', error);
            return new Set((data ?? []).map((r) => r.symbol)).size;
          })
      : 0,
    kinds.has('holding') ? count(q('user_holdings').or(OPEN_POSITION_FILTER), 'holdings') : 0,
    kinds.has('alert') ? count(q('user_alerts'), 'alerts') : 0,
    kinds.has('challenges') ? count(q('academy_user_daily_challenge'), 'challenges') : 0,
    kinds.has('active_days') ? count(q('user_active_days'), 'active days') : 0,
    kinds.has('deep_dive') ? count(q('stock_deep_dives').eq('status', 'done'), 'deep dives') : 0,
    kinds.has('saved_screen') ? count(q('screener_filter_presets'), 'saved screens') : 0,
    slugs.length > 0
      ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (db as any).from('academy_user_course_progress').select('completed_at, academy_courses!inner(slug)')
          .eq('user_id', userId).in('academy_courses.slug', slugs)
          .then(({ data, error }: { data: { completed_at: string | null; academy_courses: { slug: string } }[] | null; error: unknown }) => {
            if (error) console.error('[api/path] course progress read failed', error);
            return new Map((data ?? []).map((r) => [r.academy_courses.slug, !!r.completed_at]));
          })
      : new Map<string, boolean>(),
  ]);

  const value = (signal: Signal): { done: boolean; have?: number; need?: number } => {
    switch (signal.kind) {
      case 'watchlist': return { done: watchlist >= signal.min, have: watchlist, need: signal.min };
      case 'holding': return { done: holding > 0 };
      case 'alert': return { done: alert > 0 };
      case 'challenges': return { done: challenges >= signal.min, have: challenges, need: signal.min };
      case 'active_days': return { done: activeDays >= signal.min, have: activeDays, need: signal.min };
      case 'deep_dive': return { done: deepDive > 0 };
      case 'saved_screen': return { done: savedScreen > 0 };
      case 'course_done': return { done: courses.get(signal.slug) === true };
      case 'course_started': return { done: courses.has(signal.slug) };
      case 'mark': return { done: !!stored.marks?.[signal.mark] };
    }
  };
  return value;
}

async function getHandler(_req: NextRequest, _ctx: unknown, session: { userId: string }): Promise<NextResponse> {
  const db = createServerClient();
  const user = await loadUser(db, session.userId);
  if (!user) return NextResponse.json({ success: false, error: 'Could not load your path' }, { status: 500 });

  const now = new Date().toISOString();
  const goals = sanitizeGoals(user.settings.goals);
  let stored = readStoredPath(user.settings.path);
  const assigned = !stored;
  if (!stored) {
    // Accounts from before paths, and anyone who skipped onboarding: the default for their level.
    const a = assignPath(goals, user.level);
    stored = { id: a.id, source: a.source, started_at: now, done: {} };
  }
  const current: StoredPath = stored;
  const path = PATH_BY_ID.get(current.id)!;
  const steps = visibleSteps(path, user.settings.invests);
  const value = await measure(db, session.userId, steps, current);

  const newlyDone: string[] = [];
  const rows = steps.map((s) => {
    const v = value(s.signal);
    const done = !!current.done[s.id] || v.done;
    if (done && !current.done[s.id]) newlyDone.push(s.id);
    return { id: s.id, done, ...(v.need !== undefined && !done && { have: v.have, need: v.need }) };
  });

  const allDone = rows.every((r) => r.done);
  const finishing = allDone && !stored.finished_at;
  if (assigned || newlyDone.length > 0 || finishing) {
    const done = { ...stored.done, ...Object.fromEntries(newlyDone.map((id) => [id, now])) };
    stored = { ...stored, done, ...(finishing && { finished_at: now }) };
    // Failing to stamp is not fatal: the steps still read done from their data, and stamp next time.
    await saveSettings(db, session.userId, { ...user.settings, path: stored });
  }

  const finishedIds = [...(stored.history ?? []).map((h) => h.id), ...(stored.finished_at ? [stored.id] : [])];
  return NextResponse.json({
    success: true,
    path: { id: stored.id, source: stored.source, started_at: stored.started_at, finished_at: stored.finished_at ?? null },
    steps: rows,
    newly_done: newlyDone,
    assigned,
    finished_now: finishing,
    next: stored.finished_at ? nextPath(stored.id, goals, finishedIds) : null,
  });
}

async function postHandler(req: NextRequest, _ctx: unknown, session: { userId: string }): Promise<NextResponse> {
  const body = (await req.json().catch(() => null)) as { action?: unknown; id?: unknown; mark?: unknown } | null;
  const db = createServerClient();
  const user = await loadUser(db, session.userId);
  if (!user) return NextResponse.json({ success: false, error: 'Could not load your path' }, { status: 500 });

  const now = new Date().toISOString();
  const stored = readStoredPath(user.settings.path);
  const goals = sanitizeGoals(user.settings.goals);

  let path: StoredPath;
  if (body?.action === 'mark') {
    if (typeof body.mark !== 'string' || !(MARKS as readonly string[]).includes(body.mark)) {
      return NextResponse.json({ success: false, error: 'Unknown mark' }, { status: 400 });
    }
    const mark = body.mark as Mark;
    // A mark before the card ever loaded still counts: it starts the default path with it.
    const base = stored ?? { ...assignPath(goals, user.level), started_at: now, done: {} };
    if (base.marks?.[mark]) return NextResponse.json({ success: true });
    path = { ...base, marks: { ...base.marks, [mark]: now } };
  } else if (body?.action === 'change' || body?.action === 'next') {
    let id = body.action === 'change' ? body.id : null;
    if (body.action === 'next' && stored?.finished_at) {
      const finished = [...(stored.history ?? []).map((h) => h.id), stored.id];
      id = nextPath(stored.id, goals, finished);
    }
    if (!isGoalId(id) || !PATHS.some((p) => p.id === id)) {
      return NextResponse.json({ success: false, error: 'Unknown path' }, { status: 400 });
    }
    const history = [...(stored?.history ?? []), ...(stored?.finished_at ? [{ id: stored.id, finished_at: stored.finished_at }] : [])];
    // Stamps carry over: a step two paths share (Compare, Add what you own) stays done.
    path = {
      id,
      source: body.action === 'change' ? 'changed' : stored?.source ?? 'default',
      started_at: now,
      done: stored?.done ?? {},
      ...(stored?.marks && { marks: stored.marks }),
      ...(history.length > 0 && { history }),
    };
  } else {
    return NextResponse.json({ success: false, error: 'Unknown action' }, { status: 400 });
  }

  const ok = await saveSettings(db, session.userId, { ...user.settings, path });
  if (!ok) return NextResponse.json({ success: false, error: 'Could not save your path' }, { status: 500 });
  return NextResponse.json({ success: true, path: { id: path.id } });
}

export const GET = withAuth(getHandler, { rateLimit: { windowMs: 60_000, maxRequests: 30 } });
export const POST = withAuth(postHandler, { rateLimit: { windowMs: 60_000, maxRequests: 20 } });
