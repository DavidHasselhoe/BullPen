# Health check, 2026-12-12

Second run of `docs/agent/health-check.md`. Window: 2026-12-05 to 2026-12-12 (86 commits, 607 TypeScript files changed). Compared with `health-check-2026-12-05.md`.

## Summary

- **Worst risk, resolved the same day: the GitHub repo had become private**, which would have put the nightly data jobs on metered Actions minutes (about 22,400 a month against 2,000 included). David had not meant it to be private and made it public again at about 19:13 UTC on 12-12, before the next job at 22:00.
- **Fixed after review: two nightly jobs overlapped at 07:00 UTC** and pushed TwelveData over its per-minute cap on most days (item 2). The missing spend limits (item 3) are fixed too.
- **Fixed: stock pages loaded everything below the fold without a scroll.** A layout collapse ran down the page and triggered each section in turn, including the statements that cost about 303 TwelveData credits on an uncached ticker. The same bug caused the layout shift that real visitors were getting.
- **Security holds.** No vulnerable production dependencies, no committed secrets, all security headers present, and every cron, admin and user-data route checks who is calling. Seven routes lack a rate limit, and two AI routes have one that doesn't cap spend (item 3).
- **Trend: better.** Vercel error lines fell from 2,027 to 364 in 7 days, type errors from 606 to 120, and ponytail items from 13 to about 7. The TwelveData cap was still passed in 8 minutes this week.

## Numbers

| Measure | 2026-12-12 | 2026-12-05 | Change |
|---|---|---|---|
| npm audit, production, high / critical | 0 / 0 | 0 / 0 | same |
| tsc errors (ratchet) | 120 | 606 | -486 |
| Guardrail scripts passing | 10 / 10 | 10 / 10 | same |
| Supabase security advisors, WARN / INFO | 16 / 19 | 17 / 19 | -1 |
| Supabase performance advisors (unused index / other) | 50 / 1 | 52 / 1 | -2 |
| Vercel error-level log lines, 7 days | 364 | 2,027 | -1,663 |
| Vercel function timeouts, 7 days | 1 | 0 | +1 |
| Vercel 5xx, 7 days | not measured | not measured | |
| Minutes over the 610-credit cap, 7 days | 8 (max 3,847) | not measured | new measure |
| GitHub Actions failures since the last report | 3 of 90 runs (all 12-10) | 4 of 321 (30 days) | explained below |
| GitHub Actions minutes a day | 746 | not measured | new measure |
| `cron_completed` failures | 1 of ~3,600 | 2 of ~4,000 | -1 |
| Lighthouse `/` (best of 2) | 97, LCP 1.3 s, CLS 0, TBT 180 ms | 99, LCP 1.4 s, CLS 0, TBT 120 ms | -2 |
| Lighthouse `/stock/AAPL` (best of 2) | 74, LCP 6.3 s, CLS 0, TBT 190 ms | 71, LCP 12.6 s, CLS 0, TBT 210 ms | +3, LCP halved |
| Lighthouse `/discover` (best of 2) | 80, LCP 5.0 s, CLS 0, TBT 70 ms | 81, LCP 4.6 s, CLS 0, TBT 140 ms | -1 |
| Field CLS p75, `/stock/*` | 0.217 (n=6) | 0.298 (n=47) | too few visits to compare |
| Top DB time: Realtime WAL polling | 14.6% | 12.5% | +2.1 points |
| Top DB time: `refresh_sector_metric_stats` | 8.4% (since 11-16) | 8.7% | falling slowly, the stats are cumulative |
| Ponytail open items | about 7 | 13 | -6 |
| Users / push subscribers / holders | 36 / 4 / 8 | 36 / 3 / 8 | +1 push |

The worse of the two Lighthouse runs was well below the best one on two pages: `/` 75 (LCP 5.1 s) and `/stock/AAPL` 60 (CLS 0.232). The stock one led to the fix below. The Lighthouse and field numbers are from production, before that fix.

## Fixed in this run

Both are on `preview`. Nothing was merged to `main`, so production still has the stock page bug.

- `9b28c03f` **Stock page sections below the fold no longer load without a scroll.** `LazySection` swapped its placeholder for a `dynamic()` component that had no `loading` state. The section was 0 px tall until its code arrived, which pulled the next section into view, and so on down the page. Each chunk now holds its section's height.

  | `/stock/AAPL` at 412 px, 3 runs each | Production, before | Local, after |
  |---|---|---|
  | Layout shift (CLS) | 0.175 in all three | 0.056 in all three |
  | Requests without a scroll | included `financials` and `segments` | neither |

  The dev server without the fix showed the same collapse (CLS 0.071 to 0.223). All seven sections still load when scrolled to, at 412 px and 1440 px, with no page errors. What remains is the header growing when the index badges and peer pills arrive.
- `6e1b3a58` **Protocol corrected.** The `curl` header check now meets the bot challenge, the Actions query needs a public repo, and a stale `node_modules` can make the guardrails test old packages. Field web vitals and `twelvedata_hot_call` are now part of the run.

`node_modules` on this machine was a major version behind the lockfile for several packages. `npm ci` fixed that, and lint and the ratchet passed again afterwards. No tracked file changed.

## Needs a decision

1. ~~**The repo is private, and the nightly jobs depend on free Actions minutes.**~~ Resolved: public again on 12-12. While it was private, the API and the web page answered 404 and the public changelog stopped getting commits after 12-09. The changelog corrects itself at its next daily fetch. The measured use is 746 minutes a day, which would cost about $120 a month on a private repo at [$0.006 a minute](https://docs.github.com/en/billing/reference/actions-runner-pricing) after the [included minutes](https://docs.github.com/en/billing/reference/product-usage-included). So the loops have to move off GitHub-hosted runners before the repo can ever go private. A pattern scan of the full git history (2,304 commits) for live keys, private keys and env files found nothing.

2. ~~**Market Data starts before Extended has finished, which breaks the TwelveData cap around 07:00.**~~ Done (`01c3ac58`, option a). It takes effect when `preview` is merged to `main`.
   - *Evidence:* four of the eight minutes over the cap were between 07:03 and 07:09 UTC on 12-07, 12-09, 12-10 and 12-12, and two more at 07:17-07:18. The highest of those on a normal day was 1,033 credits. Extended starts at 02:40 and finished at 07:19, 07:06 and 07:06 on 12-10 to 12-12, after Market Data had started at 07:00, because its first tier grew from 2,011 to 2,127 tickers since 11-17. That is about 25 more minutes. The 3,847-credit minute on 12-10 was a bot burst, already fixed and live.
   - *Options:* (a) move Market Data from 07:00 to 07:30 and Financials from 09:30 to 10:00; (b) leave it, since the jobs retry.
   - *Recommendation:* (a). The trade-off is that on a backlog day Financials reaches half an hour further into US market hours.

3. ~~**Rate limits that are missing or don't cap spend.**~~ The logo, sparkline and competitors routes are done (`50f86369`, with a free test: `npm run test-paid-route-limits`). The others in this list stay as they are: each is bounded or low risk. While testing, I also fixed the `Retry-After` header, which told refused callers to wait for thousands of years (`48fde4f5`). Found by the route sweep and then read in the code. Bot protection challenges scripted visitors since 12-10, which lowers the risk of the signed-out ones.
   - `app/api/logo/[ticker]/route.ts:103`: signed-out, and any made-up ticker costs 1 credit with no reservation and no length limit.
   - `app/api/holdings/sparklines/route.ts:61` (60 symbols a call) and `app/api/watchlist/sparklines/route.ts:46` (20 symbols a call, no server cache): any free account, with no limit and no reservation. About 10 holdings calls reach the account-wide cap.
   - `app/api/stock/[ticker]/competitors/route.ts:159`: one Haiku call per made-up ticker for any signed-in account. `withRateLimit` counts per path, so every ticker gets its own 20 a minute.
   - `app/api/stock/[ticker]/company-profile/route.ts:25`: the same per-path counting. Translation is cached, so the total is bounded.
   - Low risk: `stock/[ticker]/earnings` and `earnings-calendar` (both reserve credits), `brokerage/accounts` and `brokerage/disconnect`.

4. **Two smaller gate gaps.**
   - **Done 12-12 (`52b167db`).** Resuming a paused alert now checks the free limit of 5 stocks, with the same check and the same dialog as creating one. Anyone already over it keeps their active alerts. Guardrail: `npm run test-alert-limit`.
   - `app/api/auth/report-failed-login/route.ts`: trusts the result the browser sends. Eight fake reports lock any email address out for 15 minutes, and real attackers can skip the report. *Recommendation: leave it. The lockout expires by itself, and it would need server-side login to do properly.*

5. **Done 12-13 (`7b33ac90`): deleted three things nothing calls.** `app/api/academy/explain`, `app/api/admin/refresh-fundamentals` and the Discord "Publish Now" button (`lib/discord/bot-message.ts` plus `app/api/discord/interactions`), with the `discord-interactions` package. This closes D4-D6 from the ponytail audit. The `academy_glossary_cache` table is still there, now unused.

6. **Leaked-password protection looks turned on.** The advisor no longer lists it. *Please confirm, and it comes off the list.*

## Watch next run

- **One function timeout:** `/api/cron/prefetch-market-data` hit its 120-second limit on 12-12 at 09:32:50 UTC, in the `phase=reported` step that finished in under a second on every other day since 11-30. A killed function sends no `cron_completed`, so the alerts can't see it. Act if it happens again.
- **Field layout shift on `/stock/*`** once `9b28c03f` is live. It should drop below 0.1.
- **Cookie banner on stock pages:** still the largest element in the lab, but LCP halved after it was server-rendered.
- **Failed cache writes:** `market-data-cache` 115 (was 167), `translate` 13 (was 129).
- **`/stock/RHT`:** 17 errors this week, mostly from a listing that needs a TwelveData add-on.

Closed from last time: the 12-24 half day (handled since `52ac1f82`), the weekly pick's first Monday run (12-07 succeeded), and the screener refresh going over the cap (now explained by item 2).

**The three Actions failures on 12-10** are all explained. Extended (17:13) and Calendar (18:59) were backup runs refused by Vercel's new bot challenge; the bypass rule published at 21:43 UTC fixed that. Extended (02:40) ran to the end and reported failure at 07:19. The workflow does that when a batch is skipped after its retries, but the log needs a sign-in, so I couldn't see which one. Every run since has passed.

## Over-engineering and deferred shortcuts

- Done since 12-05: shared JSON extraction, `fmtRelative`, `createSessionClient`, one Anthropic client, `secFetch`, and the duplicated date and HTML helpers.
- Still open: the three in item 5, recharts (11 files, was 9), hand-written "T/B/M" number ladders (`1e12` in 45 places), the 26-line re-export in `lib/market-data/index.ts`, and six generated icons nothing imports (community, history, logo, new-chat, preset, track-record).
- About 70 `ponytail:` notes. None has passed its limit now that the repo is public again (`lib/github/commit-activity.ts` depends on that).

## Dependencies a major version behind

| Package | Installed | Latest |
|---|---|---|
| `typescript` | 6.0.3 | 7.0.2 (blocked by `eslint-config-next`) |
| `eslint` | 9.x | 10.17 |

The Anthropic SDK, Supabase SSR and Stripe upgrades from last time are done. Smaller updates are available for `next` (16.5.1), `react` (19.3.1), `@tanstack/react-query` (5.108.7), `tailwindcss` (4.3.5) and `@anthropic-ai/sdk` (1.20).

## Accepted

Carried forward. Next run won't raise these unless something about them changes.

- **19 tables with RLS on and no policies:** used by the service role only, by design.
- **14 `SECURITY DEFINER` functions callable by `anon` / `authenticated`:** each one checks `auth.uid()` itself.
- **`pg_trgm` and `vector` in the `public` schema.**
- **About 50 "unused index" notices:** never drop one on this notice alone.
- **Auth DB connection cap of 10.**
- **`/api/instagram/oauth/callback` prints the token and doesn't check `state`:** a one-time setup helper that stores nothing.
- **`DEP0169 url.parse()` warnings:** from a dependency.
- **Home's "Your news" widget shows Finnhub news** until the TwelveData news endpoint replaces it.

## Skipped or not checked

- **Vercel cost:** the browser pane isn't signed in to Vercel (also skipped last time).
- **Migration 206 (`holding_insights`), rejected insert:** reading was tested as a signed-in user (5 own rows, 0 of anyone else's). The insert is denied by having no insert policy, but I didn't run it.
