/**
 * Why Today, shared between the streamed "Why?" panel and the explanations
 * Home shows inline.
 *
 * One explanation per stock per trading day per language, cached in Redis and
 * served to every user who asks. A call averages ~$0.10 (the web search pulls
 * ~36k input tokens), so the second person asking about META today should
 * cost nothing.
 *
 * A shared answer must be built from numbers the server fetched itself: a
 * prompt taking the browser's word for "META is up 40%" would let one person
 * put a made-up explanation in front of everyone else.
 */

import { getAnthropic } from '@/lib/ai/anthropic-client';
import { languageName, isSupportedLanguage } from '@/lib/i18n/language-names';
import { WHY_TODAY_MIN_MOVE } from '@/lib/ai/why-today-shared';
import { sessionDateET } from '@/lib/market-data/trading-day';
import { rdel, rget, rset, rsetnx } from '@/lib/cache/redis-cache';
import { createServerClient } from '@/lib/supabase/client';
import { checkRateLimit } from '@/lib/security/rate-limiter';
import { logAiCall } from '@/lib/billing/log-ai-call';
import type { InlineWhy } from '@/lib/ai/why-today-shared';
import { resolveCik } from '@/lib/segments/cik';
import { fetchRecentFilings } from '@/lib/edgar/edgar-watch';

export { WHY_TODAY_MIN_MOVE };
export type { InlineWhy } from '@/lib/ai/why-today-shared';

export const WHY_TODAY_MODEL = 'claude-sonnet-5-5';

/**
 * The key carries the session date, so a long life can't serve a stale day:
 * it only has to outlast the gap until the next session. 36h didn't. Friday's
 * answers expired Saturday evening, and a weekend visit (which still reads
 * Friday's key) paid to write them again: 5 calls on Sunday 2026-10-04.
 * Four days covers a Friday answer through a Monday holiday.
 */
const CACHE_TTL_SECONDS = 4 * 24 * 60 * 60;

export interface WhyTodayMove {
  ticker: string;
  price: number;
  change: number;
  changePct: number;
}

export interface CachedWhyToday {
  text: string;
  /** The move the text explains, to tell when it has gone stale. */
  changePct: number;
  generatedAt: string;
}

export function whyTodayLanguage(raw: unknown): string {
  const code = String(raw ?? 'en').slice(0, 5);
  return isSupportedLanguage(code) ? code : 'en';
}

/**
 * The ET trading day whose move a quote's change describes. Before 4:00 ET a
 * stock quote still shows the previous session's move, and a weekend shows
 * Friday's (holidays aside: that costs one extra generation, not a wrong
 * answer). Crypto trades around the clock, so its day is the ET date.
 */
export function whyTodaySessionDate(ticker: string, now = new Date()): string {
  return sessionDateET(now, ticker.includes('/'));
}

/** A holding pinned to a listing (mic_code) keeps its own entry: bare KOG is Kroger, not Kongsberg. */
export function whyTodayKey(ticker: string, language: string, mic?: string | null): string {
  return `whytoday:v2:${whyTodaySessionDate(ticker)}:${language}:${ticker}${mic ? `@${mic}` : ''}`;
}

/**
 * Keeps the day's answer after Redis lets it go, for the stock page chart's
 * big-move markers (migration 207). Fire and forget: a failed write costs one
 * story, never the answer.
 */
export function keepWhyStory(ticker: string, language: string, answer: CachedWhyToday): void {
  void createServerClient()
    .from('stock_move_stories')
    .upsert({
      ticker,
      session_date: whyTodaySessionDate(ticker),
      language,
      change_pct: answer.changePct,
      text: answer.text,
      generated_at: answer.generatedAt,
    })
    .then(({ error }) => { if (error) console.error('[why-today] story not kept:', ticker, error.message); });
}

export const whyTodayLockKey = (key: string) => `${key}:lock`;
export const WHY_TODAY_CACHE_TTL = CACHE_TTL_SECONDS;

/**
 * The same stock can turn around, or move much further, after it was
 * explained. "Much further" is relative to the move: the answer never states
 * the percent, so CEG at +9% tells the same story as at +6%. A flat 3 points
 * rewrote it on every leg of a big day (CEG 4x and NBIS 3x on 2026-10-06).
 * Small moves keep the 3-point floor.
 */
export function isStale(cached: CachedWhyToday, currentPct: number): boolean {
  const flipped = Math.sign(cached.changePct) !== Math.sign(currentPct) && Math.abs(currentPct) >= WHY_TODAY_MIN_MOVE;
  return flipped || Math.abs(currentPct - cached.changePct) > Math.max(3, Math.abs(cached.changePct) / 2);
}

/** An answer this young is left alone: the filing check is for news that broke later in the day. */
const FILING_CHECK_AFTER_MS = 20 * 60_000;
/** SEC asks for polite polling: one submissions read per ticker per 10 minutes, shared by everyone. */
const FILING_CACHE_TTL_SECONDS = 10 * 60;

/**
 * 8-K items that can explain a price move: results (2.02), announcements
 * (7.01, 8.01), deals and their end (1.01, 1.02, 2.01, 5.01), debt raised
 * (2.03, convertibles move stocks), restructuring and write-downs (2.05,
 * 2.06), bankruptcy, a cyber incident, delisting, a restatement (1.03, 1.05,
 * 3.01, 4.02), executives leaving (5.02). Shareholder votes (5.07), bylaws,
 * auditor changes and an exhibits-only 9.01 do not: rewriting for them pays
 * for the same answer twice.
 */
const MATERIAL_8K_ITEMS = new Set(['1.01', '1.02', '1.03', '1.05', '2.01', '2.02', '2.03', '2.05', '2.06', '3.01', '4.02', '5.01', '5.02', '7.01', '8.01']);

export function isMaterial8K(items: string): boolean {
  return items.split(',').some((i) => MATERIAL_8K_ITEMS.has(i.trim()));
}

/** Acceptance time of a ticker's newest material 8-K, '' when it has none, no CIK, or SEC did not answer. */
async function latest8K(ticker: string): Promise<string> {
  const key = `whytoday:8k:v2:${ticker}`;
  const hit = await rget<string>(key);
  if (hit !== null) return hit;
  let at = '';
  try {
    const cik = await resolveCik(ticker);
    if (cik) at = (await fetchRecentFilings(cik)).find((f) => f.form === '8-K' && isMaterial8K(f.items))?.acceptanceDateTime ?? '';
  } catch (err) {
    // SEC down means no rewrite, never a failed answer.
    console.error(`[why-today] 8-K check failed for ${ticker}:`, err);
  }
  void rset(key, at, FILING_CACHE_TTL_SECONDS);
  return at;
}

/**
 * isStale, or the company filed an 8-K after the answer was written. The move
 * size can hold while its reason changes: a stock up 6% on an upgrade that then
 * files a guidance cut at noon still reads +6%, and the morning's answer would
 * keep explaining the wrong news. Crypto and listing-pinned holdings (KOG on
 * XSTU, whose bare ticker is another company's CIK) are left to isStale alone.
 */
export async function needsRewrite(
  ticker: string,
  cached: CachedWhyToday,
  currentPct: number,
  mic?: string | null,
): Promise<boolean> {
  if (isStale(cached, currentPct)) return true;
  const writtenAt = Date.parse(cached.generatedAt);
  if (ticker.includes('/') || mic || !(Date.now() - writtenAt >= FILING_CHECK_AFTER_MS)) return false;
  const filed = Date.parse(await latest8K(ticker));
  return Number.isFinite(filed) && filed > writtenAt;
}

/**
 * Today's explanation for a move, only if someone already paid for it. Never
 * generates: no AI call and no quota, so a crawler can trigger it freely. Null
 * for a small move, a miss, or an answer that no longer fits the move.
 * Shared by /api/stock/[ticker]/why-today-cached and the stock page's server
 * render, so both hide a stale answer the same way.
 */
export async function peekWhyToday(ticker: string, changePct: number, language: unknown): Promise<CachedWhyToday | null> {
  if (!Number.isFinite(changePct) || Math.abs(changePct) < WHY_TODAY_MIN_MOVE) return null;
  const cached = await rget<CachedWhyToday>(whyTodayKey(ticker, whyTodayLanguage(language)));
  return cached && !(await needsRewrite(ticker, cached, changePct)) ? cached : null;
}

/** Request body shared by the streamed and the one-shot call, so both say the same thing. */
export function whyTodayRequest(move: WhyTodayMove, language: string) {
  const languagePrefix = language !== 'en'
    ? `[Language: You MUST respond entirely in ${languageName(language)}. Do not switch to English under any circumstance.]\n\n`
    : '';
  const direction = move.changePct >= 0 ? 'up' : 'down';
  return {
    model: WHY_TODAY_MODEL,
    // Sonnet 5.5 rejects thinking: disabled. Low effort skips thinking on most
    // of these, and max_tokens leaves room for it when it doesn't.
    max_tokens: 2000,
    output_config: { effort: 'low' as const },
    betas: ['web-search-2025-03-05'],
    // Search results are ~80% of the cost (avg 34k input tokens uncapped).
    // Two leaves room for one follow-up, e.g. a sympathy move whose catalyst
    // is another company's news.
    tools: [{ type: 'web_search_20250305' as const, name: 'web_search' as const, max_uses: 2 }],
    system:
      languagePrefix +
      'Explain why a stock moved today, using only what you find in current news. Search first and write nothing ' +
      'before your searches are done: only your final answer is shown. ' +
      'The answer is one or two short sentences, 35 words at most, plain text with no bullets, headers or bold. ' +
      'Lead with the cause: "Piper Sandler raised its price target to $400, citing cloud demand." ' +
      'Write like a news ticker. Never refer to yourself, the search, or the question: no "I", "let me", "based on", ' +
      '"it appears", "no specific catalyst was found". The reader already sees the ticker, the date and the percent ' +
      'move, so do not restate them. ' +
      'When no company news explains the move, say what it moved with instead, in the same direct voice: a sector or ' +
      'peer move, the broader market, or follow-through on an earlier move. For example "No company news today. ' +
      'Shares are giving back part of Tuesday\'s 11% surge." or "No company news today. Shares rose with other ' +
      'nuclear power stocks." Name a sector or market cause only if you found it in the news. Never invent a cause. ' +
      'When the cause is another listed company (a customer, rival or partner), put its ticker after its name with a ' +
      'dollar sign: "Shares rose after Oracle ($ORCL) raised its cloud forecast." Readers can hover it. Only when you ' +
      'are certain of the ticker, and never for the stock being explained. Never after a possessive: "a forecast from ' +
      'Oracle ($ORCL)", not "Oracle\'s ($ORCL) forecast". ' +
      'Never use an em dash (—) or en dash (–) to connect clauses; use a period or comma instead. ' +
      // "Monday's near-3% rebound" was read as a −3% move: a hyphen before a number is a minus sign to the eye.
      'Never put a hyphen directly before a number: write "nearly 3%", "a 3% rebound" or "rose 3%", not "near-3%" ' +
      'or "3%-plus". Give earlier moves a direction word (rose, fell, rebound, drop) so the sign is never in doubt.',
    messages: [{
      role: 'user' as const,
      content:
        `$${move.ticker} is ${direction} ${Math.abs(move.changePct).toFixed(2)}% ($${Math.abs(move.change).toFixed(2)}) today, ${whyTodaySessionDate(move.ticker)}. ` +
        `Current price: $${move.price.toFixed(2)}. ` +
        `Search for the specific news or catalyst driving this move right now.`,
    }],
  };
}

/** One-shot generation for Home. Returns the text and token usage for cost logging. */
export async function generateWhyToday(move: WhyTodayMove, language: string) {
  const res = await getAnthropic().beta.messages.create(whyTodayRequest(move, language));
  // Anything written before the last search result is narration ("Let me search..."), not the answer.
  const lastSearch = res.content.findLastIndex((b) => b.type === 'web_search_tool_result');
  const text = res.content
    .slice(lastSearch + 1)
    .map((b) => (b.type === 'text' ? b.text : ''))
    .join('')
    .trim();
  return {
    text,
    inputTokens: res.usage.input_tokens,
    outputTokens: res.usage.output_tokens,
    webSearches: res.usage.server_tool_use?.web_search_requests ?? 0,
  };
}

/**
 * The free teaser: the first whole sentence of an answer, or null when there
 * is nothing safe to show. A one-sentence answer would give the whole thing
 * away, and "No company news" is not a reason. Shared by the upgrade dialog's
 * preview and Bull, so free accounts see the same amount in both.
 */
export function whyTodayTeaser(text: string, language: string): { point: string; more: number } | null {
  const trimmed = text.trim();
  if (/^no company news/i.test(trimmed)) return null;
  // ICU breaks after "U.S." too, so a fragment shorter than a real sentence joins the next one.
  // ponytail: length heuristic, not an abbreviation list; a miss only means no preview.
  const parts: string[] = [];
  for (const { segment } of new Intl.Segmenter(language, { granularity: 'sentence' }).segment(trimmed)) {
    const s = segment.trim();
    if (!s) continue;
    const last = parts.length - 1;
    if (last >= 0 && parts[last].length < 25) parts[last] = `${parts[last]} ${s}`;
    else parts.push(s);
  }
  return parts.length < 2 ? null : { point: parts[0], more: parts.length - 1 };
}

/** Generations one account may trigger per day. Cache hits are free and uncapped. */
export const WHY_TODAY_DAILY_GENERATIONS = { free: 2, pro: 20 };

/**
 * One stock's explanation: today's cached answer if it still fits the move,
 * otherwise a fresh one when the caller may generate. Shared by Home's inline
 * explanations and Bull's getWhyToday tool so both spend under one lock and
 * one per-account daily cap.
 *
 * `quote` must be the server's own: whatever is generated here is cached and
 * shown to everyone.
 */
export async function resolveWhyToday(opts: {
  userId: string;
  ticker: string;
  quote: { c: number; d: number; dp: number; priorSession?: boolean } | undefined;
  language: string;
  mic?: string | null;
  /** False: read the cache only. */
  mayGenerate: boolean;
  dailyCap: number;
  source: 'inline' | 'bull' | 'recap';
}): Promise<InlineWhy> {
  const { userId, ticker, quote: q, language, mic } = opts;
  if (!q || !Number.isFinite(q.dp) || !(q.c > 0) || (!q.priorSession && Math.abs(q.dp) < WHY_TODAY_MIN_MOVE)) return { status: 'skipped' };

  const key = whyTodayKey(ticker, language, mic);
  const cached = await rget<CachedWhyToday>(key);
  const ready = (c: CachedWhyToday): InlineWhy => ({ status: 'ready', text: c.text, changePct: c.changePct });
  // A quote still showing the last session says nothing about today: judging
  // by it replaced correct pre-market answers with yesterday's cause at the open.
  if (cached && (q.priorSession || !(await needsRewrite(ticker, cached, q.dp, mic)))) return ready(cached);
  // Past this point any cached answer no longer fits the move, so it is never
  // shown: nothing beats "shares fell" beside a stock up 10%. Same for
  // cache-only callers, as on the stock page's cached route.
  if (!opts.mayGenerate || q.priorSession) return { status: 'skipped' };

  const lock = whyTodayLockKey(key);
  // Someone else is writing it right now.
  if (!(await rsetnx(lock, 90))) return { status: 'pending' };
  try {
    const cap = await checkRateLimit(`why-today-gen:${userId}`, { windowMs: 24 * 60 * 60 * 1000, maxRequests: opts.dailyCap });
    if (!cap.allowed) return { status: 'skipped' };

    const move = { ticker, price: q.c, change: q.d, changePct: q.dp };
    const { text, inputTokens, outputTokens, webSearches } = await generateWhyToday(move, language);
    void logAiCall({
      userId,
      feature: 'why_today',
      model: WHY_TODAY_MODEL,
      inputTokens,
      outputTokens,
      webSearches,
      metadata: { ticker, [opts.source]: true },
    });
    if (!text) return { status: 'skipped' };
    const fresh: CachedWhyToday = { text, changePct: q.dp, generatedAt: new Date().toISOString() };
    await rset(key, fresh, WHY_TODAY_CACHE_TTL);
    if (!mic) keepWhyStory(ticker, language, fresh);
    return ready(fresh);
  } catch (err) {
    console.error(`[why-today/${opts.source}] generation failed:`, ticker, err);
    return { status: 'skipped' };
  } finally {
    void rdel(lock);
  }
}
