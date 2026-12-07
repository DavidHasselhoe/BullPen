/**
 * Shared cold-start price seeding for real-time SSE price streams.
 *
 * Two-level dedup, cheapest first:
 *   1. Redis per-symbol cache (session-aware TTL, batched via a single MGET) — shared
 *      across serverless instances AND across routes (the heatmap stream and
 *      per-stock price streams read/write the same keys), so a symbol seeded
 *      by one surface moments ago is free for the next.
 *   2. TwelveData batch fetch — only for the true remainder, chunked to stay
 *      under the /batch request cap. Each chunk resolves independently, so
 *      callers get results as soon as their chunk lands rather than waiting
 *      for the single slowest chunk to hold back everything else.
 *
 * Deliberately does NOT gate on WsManager.hasPrevClose: that map is set once
 * per symbol and never expires, so on a warm process it would report almost
 * every S&P 500 symbol as "already seeded" and skip fetching a price for it —
 * even though hasPrevClose only means the previous close is known, not that
 * this new listener has ever received a *current* price. Redis's TTL is
 * the real dedup boundary; the WsManager map is only used to pre-populate
 * prevClose for tick math, which is idempotent and safe to set redundantly.
 */

import { WsManager } from './ws-manager';
import { getStockQuotes, isOutsideRegularSessionET, withRateLimitRetry } from '@/lib/twelvedata/twelvedata-client';
import { rmget, rset } from '@/lib/cache/redis-cache';
import { marketCloseMinutesET, secondsUntilNextOpenET } from '@/lib/market-data/trading-day';
import { chunk } from '@/lib/utils';
import { tryReserveOrganicCredits } from '@/lib/twelvedata/credit-budget';

/**
 * Waits for room in the shared per-minute TwelveData bucket before a chunk
 * fires. Without it the S&P 500 board fired ~503 credits at once, unrecorded,
 * on top of whatever crons and Discover had just spent: TwelveData rate-limited
 * every 100-symbol sub-request, getStockQuotes dropped them silently, and only
 * the 3-symbol tail chunk (ZBH, ZBRA, ZTS) made it onto the heatmap. Every
 * seedPrices caller (price streams, Discover, heatmap) waits here, so the wait
 * is short: past 10s the chunk is skipped rather than fired blind, and the
 * heatmap serves its last complete board instead.
 */
async function reserveSeedCredits(cost: number): Promise<boolean> {
  const deadline = Date.now() + 10_000;
  while (!(await tryReserveOrganicCredits(cost))) {
    if (Date.now() > deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  return true;
}

export interface SeededQuote {
  price: number;
  change?: number;
  changePercent?: number;
  previousClose: number;
  volume?: number;
}

// v (day volume) rides along so a cache hit still fills the Volume column:
// off-session the seed is held until the next pre-market, so every load
// between sessions is a cache hit and the column read "—" all night.
interface SeedQuote { c: number; d: number; dp: number; pc: number; v?: number }

/**
 * How long a seed stays shared. Every SSE connect (and each open tab
 * reconnects every 4.5 min) re-quotes whatever has expired, about 503
 * credits for the S&P 500 board, so a flat 15s meant ~110 credits/min per
 * idle tab around the clock. 15s in the regular session, 60s in pre/post
 * (plus 15 min after 20:00 ET for late prints to settle), and from then until
 * the next 04:00 ET pre-market on a trading day: the prepost quote cannot
 * move in that gap.
 */
export function seedTtlSeconds(now = new Date()): number {
  const et = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' }));
  const mins = et.getHours() * 60 + et.getMinutes();
  const weekday = et.getDay() >= 1 && et.getDay() <= 5;
  const close = marketCloseMinutesET(now); // 13:00 on a half day
  if (weekday && mins >= 570 && mins < close) return 15;
  if (weekday && mins >= 240 && mins < close + 255) return 60;
  return Math.max(60, secondsUntilNextOpenET(now, 4, 0));
}
// TwelveData /batch caps at ~120 requests per call. Larger chunks mean fewer
// concurrent outbound requests, which both reduces the odds of any one chunk
// stalling and cuts total credit round-trips.
const SEED_CHUNK = 100;

function seedKey(sym: string) { return `seed:${sym}`; }

// previousClose is constant for the whole ET trading day (it only changes at
// the close), so it's cached separately with a TTL that expires at the next
// ET midnight — lets a cold-start instance pre-seed WsManager's prevClose
// instantly from Redis so the first WS tick computes changePercent correctly.
function pcKey(sym: string) { return `pc:${sym}`; }

function secondsToEtMidnight(): number {
  const now = new Date();
  const et = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' }));
  const next = new Date(et);
  next.setHours(24, 0, 0, 0);
  return Math.max(60, Math.round((next.getTime() - et.getTime()) / 1000));
}

/**
 * Resolves initial prices for `symbols`, invoking `onSeed` as soon as each
 * one is available — Redis hits resolve as a single early batch, then each
 * TwelveData chunk fires `onSeed` for its symbols the moment it lands. A slow
 * chunk only delays its own symbols, never the ones that already resolved.
 */
export async function seedPrices(
  symbols: string[],
  onSeed: (symbol: string, quote: SeededQuote) => void
): Promise<void> {
  if (symbols.length === 0) return;

  // Level 1: one batched MGET for every requested symbol's live-price cache.
  const redisCached = await rmget<SeedQuote>(symbols.map(seedKey));

  const stillNeeded: string[] = [];
  for (const sym of symbols) {
    const q = redisCached.get(seedKey(sym));
    if (q && q.c > 0) {
      const prevClose = q.pc > 0 ? q.pc : q.c;
      WsManager.seedPrevClose(sym, prevClose);
      onSeed(sym, {
        price: q.c,
        change: isFinite(q.d) ? q.d : undefined,
        changePercent: isFinite(q.dp) ? q.dp : undefined,
        previousClose: prevClose,
        ...(q.v ? { volume: q.v } : {}),
      });
    } else {
      stillNeeded.push(sym);
    }
  }

  if (stillNeeded.length === 0) return;

  // Outside regular hours (pre-market, post-market, or the overnight/weekend
  // gap), request prepost data so `close` reflects the actual last extended-
  // hours print instead of the regular close. Deliberately broader than
  // isExtendedHoursET() — without it, a fresh page load/reconnect after the
  // post-market session has ended (but before the next pre-market begins)
  // seeds the "live" price from the plain close, silently discarding a real
  // after-hours print until the next WS tick (which may not come until the
  // next session opens).
  const prepost = isOutsideRegularSessionET();

  // Level 1.5: pre-seed prevClose from the day-stable pc: cache (batched too).
  // Doesn't emit a price, but guarantees the next WS tick computes a correct
  // changePercent even before the REST fetch below returns — or if it fails.
  const pcCached = await rmget<number>(stillNeeded.map(pcKey));
  for (const sym of stillNeeded) {
    const pc = pcCached.get(pcKey(sym));
    if (pc && pc > 0) WsManager.seedPrevClose(sym, pc);
  }

  // Level 2: fetch the true remainder from TwelveData in chunks. Each chunk's
  // failure is isolated — one bad chunk won't block or blank the others.
  // withRateLimitRetry absorbs the transient network errors (ECONNRESET,
  // truncated JSON bodies) seen intermittently on Vercel's outbound TwelveData
  // calls — without it, a blip here permanently blanks that chunk's ~100
  // symbols for the life of the SSE connection, since seeding only runs once
  // at connect time and un-ticked symbols (e.g. pre-market) never get a
  // second chance.
  const seedTtl = seedTtlSeconds();
  const chunks = chunk(stillNeeded, SEED_CHUNK);

  await Promise.all(
    chunks.map(async (chunk) => {
      try {
        if (!(await reserveSeedCredits(chunk.length))) {
          console.warn(`[seed-prices] no credit budget for ${chunk.length} symbols, skipped`);
          return;
        }
        const quotes = await withRateLimitRetry(() => getStockQuotes(chunk, { prepost }));
        for (const [sym, quote] of quotes.entries()) {
          if (!quote || quote.c <= 0) continue;
          const prevClose = quote.pc > 0 ? quote.pc : quote.c;
          WsManager.seedPrevClose(sym, prevClose);
          onSeed(sym, {
            price: quote.c,
            change: isFinite(quote.d) ? quote.d : undefined,
            changePercent: isFinite(quote.dp) ? quote.dp : undefined,
            previousClose: prevClose,
            volume: quote.volume,
          });
          // Write to Redis so sibling instances/routes skip this fetch (see seedTtlSeconds).
          void rset<SeedQuote>(seedKey(sym), { c: quote.c, d: quote.d, dp: quote.dp, pc: prevClose, v: quote.volume }, seedTtl);
          void rset<number>(pcKey(sym), prevClose, secondsToEtMidnight());
        }
      } catch (err) {
        if (process.env.NODE_ENV === 'development') {
          console.warn('[seed-prices] chunk failed:', err instanceof Error ? err.message : err);
        }
        // Non-fatal — other chunks + WS ticks still deliver prices
      }
    })
  );
}
