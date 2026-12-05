# Health check, 2026-12-05

First run of `docs/agent/health-check.md`, so there is no earlier report to compare with. These numbers are the baseline. Window: 2026-11-05 to 2026-12-05 (Vercel errors: the last 7 days, the most the tool returns; pg_stat_statements: since its reset on 2026-11-16).

## Summary

- **The worst gap was paid TwelveData calls that signed-out visitors could trigger without a credit reservation.** This is the same class as the 11-27 crawler bursts, but on routes outside `/api/stock/`, which `guestCacheOnly` doesn't cover. Five routes are fixed and reserve now: `enrich-sectors` (open to any free account), the asset profile, the movers sparklines, the dividend tool, and rate limits on both compare routes. The sweep that found them is now step 2.d2 of the protocol.
- **Security otherwise holds.** No vulnerable production dependencies. No committed secrets. All security headers are present. Every cron, admin, webhook and user-write route checks auth. The access rules changed in this window (saved screens, migrations 196-197) behave correctly when tested as a signed-in user. Every database function that `anon` or `authenticated` can call checks `auth.uid()` itself.
- **Performance:** no function timeouts in 7 days. Ordinary page traffic no longer hits the TwelveData cap. Its last organic cap error was 12-01, after the 11-27 fix. `/stock/AAPL` scores 64-71 on mobile Lighthouse because the cookie banner is the largest element and renders after hydration (LCP 11-13 s in the lab).
- **One error source removed:** a cache-only freshness check filled 15 of the top 50 Vercel error groups (about 250 events a week).

## Numbers

| Measure | 2026-12-05 | Last run | Change |
|---|---|---|---|
| npm audit, production, high / critical | 0 / 0 | n/a | baseline |
| tsc errors (ratchet) | 606 | n/a | baseline |
| Guardrail scripts passing | 10 / 10 | n/a | baseline |
| Supabase security advisors, WARN / INFO | 17 / 19 | n/a | baseline |
| Supabase performance advisors (unused index / other) | 52 / 1 | n/a | baseline |
| Vercel error-level log lines, 7 days | 2,027 | n/a | baseline |
| Vercel function timeouts, 7 days | 0 | n/a | baseline |
| TwelveData cap errors since 12-01 12:00 UTC | 69 (all cron: screener refresh 47, prefetch 21, plus 1 ISR render) | n/a | baseline |
| GitHub Actions failures since 11-05 | 4 of 321 runs (none since 11-23) | n/a | baseline |
| `cron_completed` failures, 8 days | 2 of ~4,000 runs | n/a | baseline |
| Lighthouse `/` (best of 2) | 99, LCP 1.4 s, CLS 0, TBT 120 ms | n/a | baseline |
| Lighthouse `/stock/AAPL` (best of 2) | 71, LCP 12.6 s, CLS 0, TBT 210 ms | n/a | baseline |
| Lighthouse `/discover` (best of 2) | 81, LCP 4.6 s, CLS 0, TBT 140 ms | n/a | baseline |
| Top DB time: Realtime WAL polling | 12.5% | n/a | baseline |
| Top DB time: `refresh_sector_metric_stats` | 8.7% (877 ms mean, ~100 calls a day) | n/a | baseline |
| Ponytail open items | 13 (5 from 11-28, 8 new; 1 doc drift fixed here) | n/a | baseline |
| Users / push subscribers / holders | 36 / 3 / 8 | n/a | baseline |

## Fixed in this run

All are on `preview`, each as its own commit, with lint and the tsc ratchet green after each one.

- `6f96cfa1` **Freshness check skips cache-only requests.** Before this, every signed-out stock view logged a certain failure (`[fundamentals-freshness] Error for X: Market data is read from cache only`). Checked with a one-off script: it now returns `cache_only` with no TwelveData call and nothing logged.
- `ca2661e8` **`/api/companies/enrich-sectors` reserves organic credits.** Any signed-in account could send 20 tickers, 20 times a minute, each an unreserved 10-credit `/profile` call: up to 4,000 credits a minute against the 610 cap. The holdings page already shows "Other" and retries when a sector is missing.
- `84f863ff` **`/api/asset/[slug]/profile` reserves before the signed-out `/profile` call.** It has no app-side cache, so every unknown slug was a paid call (up to 600 credits a minute per IP). When the budget is full it uses the existing inferred-name fallback, which isn't CDN-cached.
- `0a47f19e` **`movers-sparklines` and the dividend tool reserve per symbol.** Sparklines cost 15 credits a call, and the CDN key is the raw query string, so a reordered list skipped the CDN. The dividend tool cost up to 30 credits a call. When the budget is full, sparklines come back empty and uncached, and the dividend tool returns its existing try-again 429.
- `aff4cd38` **Rate limit (30 a minute per IP) on `/api/compare` and `/api/compare/company`.** They had none. They reserve from the cron share, so a signed-out loop could starve the nightly jobs.
- `77148a63` **Deleted two stock API routes nothing calls** (see Over-engineering below).
- **CLAUDE.md**: the API-route rule pointed at `lib/security/rate-limit.ts`, which doesn't exist. It now names `withRateLimit`.
- **Protocol updated** (`docs/agent/health-check.md`): added the open-paid-route sweep, the unauthenticated GitHub API for Actions, where Lighthouse now records the LCP element, and that the Vercel usage page needs a sign-in.

### Applied after review (items 2-5 and 7 below, same day)

- `0ac584f1` **KVUE was already handled.** `b82d2085` (12-03) made the listing decide, and prod `/stock/KVUE` renders "Delisted" with a 200. The errors left were the fallback's `console.error`, which fired before the listing check confirmed the delisting. It now logs only when the delisting stays unconfirmed. No TwelveData call was needed.
- `29ef1ce0` **The cookie banner is server-rendered.** It's in the HTML for everyone. An inline script marks `<html data-consent>` before first paint for a visitor who already chose (consent lives in localStorage, which the server can't see), and `useSyncExternalStore` removes the banner at hydration. That also replaced the effect and the 500 ms timer. Checked locally: first visit, Accept, a returning visit and the dark landing page, with no hydration warnings. Compare the `/stock/AAPL` LCP next run.
- `86d3f6eb` **Sector and industry medians refresh every 10th prefetch batch plus the last**, instead of all ~121. I chose this over a workflow step after the loop: it's one condition in the route, and a sweep that stops early still refreshes.
- `d83d2f8f` **`/api/search` reserves its credit.** When it's refused it answers 429, and `useInstantSearch` already keeps the local catalogue's results and doesn't retry.
- `aabff9b6` **Rate limits on brokerage `sync` (6 a minute) and `connect` (10 a minute).**

Checked on the dev server with inputs that return before any paid call (all seven touched routes answered as expected). The new compare limit couldn't be seen locally because `withRateLimit` is skipped when `NODE_ENV=development`.

## Needs a decision

1. **Turn on leaked-password protection in Supabase Auth** (Dashboard, Authentication, then Passwords). It's the only security advisor finding that is a real gap. It checks new passwords against HaveIBeenPwned. It needs the Pro plan, which the org has had since 11-23. It's a dashboard setting, so you have to change it yourself. *Recommendation: turn it on.*
2. ~~**KVUE (and any other delisted ticker) crashes the stock page.**~~ Done, see `0ac584f1` above: it had been fixed on 12-03 already. KVUE has left `search_index` and `screener_stats`, which points to a delisting (the Kimberly-Clark deal). TwelveData answers its quote with "There is an error in the query", which `buildSnapshot` doesn't treat as "confirmed invalid". So `app/stock/[ticker]/page.tsx:79` throws `no quote for KVUE` on every crawl: 37 errors on `/stock/KVUE` this week (PLUG and UEIC hit the same throw on single days, from transient misses). Options: (a) treat that TwelveData answer, together with "not in search_index", as confirmed invalid and show the delisted state; (b) return 404/410 for tickers missing from `search_index` with no cached quote. *Recommendation: (a), since the delisted handling already exists (`npm run test-delisted`). It costs one TwelveData quote to confirm, so it needs your OK.*
3. ~~**Cookie banner is the LCP element on stock pages**~~ Done (`29ef1ce0`). (`/stock/AAPL`: 11-13 s in the mobile lab, score 64-71). Every first visit from search sees it, so Google's field LCP for those pages is the banner's paint time. Options: render the banner in the server HTML so it paints with first contentful paint, or make it small enough that the page heading stays the largest element. *Recommendation: server-render it. This touches consent UX and `docs/agent/legal-compliance.md`, so it's your call.*
4. ~~**`refresh_sector_metric_stats` runs after every prefetch batch**~~ Done (`86d3f6eb`). (`app/api/cron/prefetch-market-data/route.ts:412`). It averages 877 ms, about 100 times a day, which is 8.7% of all database time since 11-16. The comment there calls it "noise next to the batch's own I/O", but that measured share says otherwise. It runs per batch on purpose, so one failed batch can't leave the medians stale for a day. Options: run it every 10th batch plus the last one, or have the workflow call it once after the loop. *Recommendation: once after the loop in `cron-prefetch-market-data.yml`, keeping the per-batch call only when the loop `break`s early.*
5. ~~**`/api/search` buys one `symbolSearch` credit per uncached query, open to signed-out callers at 100 a minute per IP.**~~ Done (`d83d2f8f`). It's cached per query, but random queries skip the cache. I didn't add a reservation because search is the core navigation, and an empty result under load is worse than for sparklines. Options: reserve and fall back to the local catalogue search, or leave it as is (the worst case is about 100 credits a minute per IP). *Recommendation: reserve, with the instant-search catalogue as the fallback.*
6. **The nightly screener refresh still goes past the TwelveData cap** (night of 12-03, 01:12-02:27 UTC: 47 cap errors on `/api/screener/refresh`, `[dividend-schedule]` and `/statistics` 429s). That night those tickers kept TwelveData's raw yield and stale stats. One night out of five, so watch it next run instead of changing anything now. Note that `/api/screener/refresh` sends no `cron_completed`, so PostHog's cron alerts can't see it fail.
7. ~~**Brokerage `sync` and `connect` call the paid SnapTrade API with a login check but no rate limit.**~~ Done (`aabff9b6`). SnapTrade bills per connected user, not per call, so this is low risk. Adding `withRateLimit` would be a two-line change if you want it.

## Watch next run

- **Half days.** 2026-12-24 (Thursday) closes at 13:00 ET. `hooks/use-trading-session.ts:10`, `app/api/stock/[ticker]/extended-hours/route.ts:25` and `scripts/watch-earnings.ts:75` all carry `ponytail:` notes saying they treat a half day as a full one. That day, the app will show "market open" from 13:00 to 16:00.
- **Weekly pick.** The 11-30 06:30 UTC run failed with `[weekly-pick] ground stage failed: only 0 names survived grounding` and recovered on the 13:14 retry. If the first Monday run fails again, it's a data-readiness race, not a fluke.
- **`market-data-cache` and `translate` cache writes fail with `fetch failed` / `ETIMEDOUT`** (167 and 129 events a week). These writes are fire-and-forget to Supabase, so nobody sees it. The count is the thing to compare next run.
- **Ponytail ceilings:** none reached. 2,186 commits against the 6,000 the anonymous GitHub limit allows (`lib/github/commit-activity.ts`), and 36 users against the "fine for ~10 holders" notes.

## Over-engineering (ponytail audit)

The repo is still lean. Every dependency has an importer, and there is one orphan file (`lib/discord/bot-message.ts`, 67 lines, which is D5).

**From the 11-28 audit:**
- Done: items 1-5, 9 and 10.
- Still open: D4 (`app/api/academy/explain`, no caller), D5, D6 (`app/api/admin/refresh-fundamentals`, no caller), item 7 (recharts, now 9 files), item 8 (11 hand-rolled `1e12 → T` ladders, no shared formatter yet).
- The CLAUDE.md path drift (`rate-limit.ts`) is fixed in this run.
- D4-D6 still need your call before anything is deleted.

**Deleted in this run** (`77148a63`): `app/api/stock/[ticker]/news` (public, no rate limit, served Finnhub news) and `app/api/stock/[ticker]/logo` (superseded by `/api/logo`). Neither had a caller.

**New, by payoff (about -400 lines in total, plus 136 locale lines):**
1. The code that strips code fences from model output and pulls out the JSON is copied 13 times. Keep the `lib/ai/portfolio-builder/schema.ts` version as the shared one. About -50 lines.
2. Three hand-rolled "x ago" helpers (AlertCard, DailyBriefWidget, ActivityFeed) plus 136 locale lines. Lift NotificationItem's `Intl.RelativeTimeFormat` into one `fmtRelative`.
3. Five social routes each build their own cookie-based Supabase client. `createSessionClient()` already does this. About -60 lines.
4. 23 copies of `new Anthropic({ apiKey: ... })` plus 5 lazy getters. One shared client in `lib/ai` covers them. About -35 lines.
5. Five SEC fetch helpers, each with its own `userAgent()`. Replace with one `secFetch` in `lib/edgar`. About -25 lines.
6. Exact copies of shared helpers: `isTradingDay` (home/since), `addDays` (four copies), `gradeColor` (HealthRing). About -25 lines.
7. `lib/market-data/index.ts` only re-exports from two clients, and there are four `escapeHtml` copies. About -38 lines.

None of these change behaviour, so they're a good batch for one "apply the audit" session.

## Dependencies a major version behind

Not upgraded here. Each one is its own task.

| Package | Current | Latest |
|---|---|---|
| `@anthropic-ai/sdk` | 0.92.0 | 1.17.0 |
| `@supabase/ssr` | 0.9.0 | 0.12.7 (0.x minors can break) |
| `stripe` | 22.3.0 | 23.2.0 |
| `typescript` | 5.9.3 | 7.0.2 |
| `eslint` | 9.39.2 | 10.16.0 |

Same-major updates are available too (`next` 16.5.0, `@supabase/supabase-js` 2.120.0, `@tanstack/react-query` 5.108.5, `react` 19.3.1, `tailwindcss` 4.3.5).

## Accepted

These are known and judged fine. Next run won't raise them again unless something about them changes.

- **19 tables with RLS on and no policies** (`rls_enabled_no_policy`): service-role-only tables by design (referrals, security_events, stripe_trial_fingerprints, snaptrade_users and others). No policy means `anon` and `authenticated` are denied.
- **14 `SECURITY DEFINER` functions callable by `anon` / `authenticated`**: each one checks `auth.uid()` itself. `get_hot_picks` returns only public per-ticker click counts. `record_referral`, which grants the trial, isn't executable by either role, and it refuses self-referral, second referrals and accounts older than 24 hours.
- **`pg_trgm` and `vector` in the `public` schema**: moving them means recreating dependent indexes, for an advisory with no exploit path here.
- **52 "unused index" notices**: the stats only cover since 11-16, and several indexes back rare paths (alerts, admin, deep-dive pending). Never drop one on this notice alone.
- **Auth DB connection cap of 10, absolute rather than a percentage**: matters only after a compute upgrade.
- **`/api/instagram/oauth/callback` prints the long-lived token and doesn't check `state`**: it stores nothing, so whoever completes the flow only sees their own token. It's a one-time setup helper.
- **`DEP0169 url.parse()` deprecation warning on four cron routes**: comes from a dependency, not app code.
- **Home's "Your news" widget shows Finnhub news** (`/api/market/news`): this is the existing usage the Finnhub licence note accepts, until the TwelveData news endpoint replaces it. It's not a new surface.

## Skipped

- **Vercel cost (step 3.e):** the browser pane isn't signed in to Vercel.
