# Health check, 2026-12-12

Second run of `docs/agent/health-check.md`. Window: 2026-12-05 to 2026-12-12 (86 commits, 607 TypeScript files changed). Compared with `health-check-2026-12-05.md`.

## Summary

- **Worst open risk: the GitHub repo is no longer public, so the nightly data jobs now use metered Actions minutes.** They need roughly 23,000 minutes a month. A private repo on GitHub Free includes 2,000. If GitHub blocks the runs, market data stops refreshing, and our cron alerts would miss part of it. The next of these jobs starts at 22:00 UTC on 12-12.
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
| GitHub Actions failures | unavailable (repo private) | 4 of 321 | |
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

1. **The repo is private, and the nightly jobs depend on free Actions minutes.** Urgent.
   - *Evidence:* `api.github.com/repos/DavidHasselhoe/BullPen` and the web page answer 404, while the account answers 200 and git still works. The public changelog stopped getting commits after 12-09, so the change was probably made around 12-10. The long loops add up to about 750-850 minutes a day: Stats ~195, Discovery ~77, Extended ~260, Calendar ~45, Market Data ~137, Financials ~35 or more.
   - *Cost:* about 23,000 minutes a month at [$0.006 a minute](https://docs.github.com/en/billing/reference/actions-runner-pricing), after the [2,000 included](https://docs.github.com/en/billing/reference/product-usage-included) on GitHub Free: roughly $125-140 a month. At this rate the included minutes last under three days.
   - *Not known:* which GitHub plan and Actions budget the account has. The jobs ran normally through 10:02 UTC on 12-12.
   - *If it is blocked:* `dispatch-workflow` still reports success, because GitHub accepts the request before it refuses the run, and `/api/screener/refresh` sends no `cron_completed`.
   - *Also affected:* the public changelog shows "No commits" for 12-10 to 12-12, when there were 29 on 12-10 and 7 on 12-11.
   - *Options:* (a) make the repo public again, which restores everything at no cost; (b) keep it private and set an Actions budget of about $150 a month; (c) keep it private and move the loops to a self-hosted runner or QStash, which is a project of its own.
   - *Recommendation:* (a) if nothing needs it to be private. No secrets were found in the current files; git history was not scanned. Otherwise (b) today, then (c).

2. **Market Data starts before Extended has finished, which breaks the TwelveData cap around 07:00.**
   - *Evidence:* four of the eight minutes over the cap were between 07:03 and 07:09 UTC on 12-07, 12-09, 12-10 and 12-12, and two more at 07:17-07:18. The highest of those on a normal day was 1,033 credits. Extended starts at 02:40 and now runs past 07:00, because its first tier grew from 2,011 to 2,127 tickers since 11-17. That is about 25 more minutes. The 3,847-credit minute on 12-10 was a bot burst, already fixed and live.
   - *Options:* (a) move Market Data from 07:00 to 07:30 and Financials from 09:30 to 10:00; (b) leave it, since the jobs retry.
   - *Recommendation:* (a). The trade-off is that on a backlog day Financials reaches half an hour further into US market hours. It depends on item 1.

3. **Rate limits that are missing or don't cap spend.** Found by the route sweep and then read in the code. Bot protection challenges scripted visitors since 12-10, which lowers the risk of the signed-out ones.
   - `app/api/logo/[ticker]/route.ts:103`: signed-out, and any made-up ticker costs 1 credit with no reservation and no length limit.
   - `app/api/holdings/sparklines/route.ts:61` (60 symbols a call) and `app/api/watchlist/sparklines/route.ts:46` (20 symbols a call, no server cache): any free account, with no limit and no reservation. About 10 holdings calls reach the account-wide cap.
   - `app/api/stock/[ticker]/competitors/route.ts:159`: one Haiku call per made-up ticker for any signed-in account. `withRateLimit` counts per path, so every ticker gets its own 20 a minute.
   - `app/api/stock/[ticker]/company-profile/route.ts:25`: the same per-path counting. Translation is cached, so the total is bounded.
   - Low risk: `stock/[ticker]/earnings` and `earnings-calendar` (both reserve credits), `brokerage/accounts` and `brokerage/disconnect`.
   - *Recommendation:* fix the first four in one small batch: reserve credits on the logo and sparkline routes, and give the competitors route a fixed per-user limit. I didn't do it here because proving the refusal path needs a few paid credits.

4. **Two smaller gate gaps.**
   - `app/api/alerts/[id]/route.ts:41`: resuming a paused alert doesn't check the free limit of 5 stocks, so a free user can go past it by pausing, adding and resuming. *Recommendation: use the same check as creating an alert.*
   - `app/api/auth/report-failed-login/route.ts`: trusts the result the browser sends. Eight fake reports lock any email address out for 15 minutes, and real attackers can skip the report. *Recommendation: leave it. The lockout expires by itself, and it would need server-side login to do properly.*

5. **Delete three things nothing calls** (carried over from the ponytail audit): `app/api/academy/explain`, `lib/discord/bot-message.ts` (67 lines) and `app/api/admin/refresh-fundamentals`. *Recommendation: delete the first and third. Keep the Discord file only if the publish button is still planned.*

6. **Leaked-password protection looks turned on.** The advisor no longer lists it. *Please confirm, and it comes off the list.*

## Watch next run

- **One function timeout:** `/api/cron/prefetch-market-data` hit its 120-second limit on 12-12 at 09:32:50 UTC, in the `phase=reported` step that finished in under a second on every other day since 11-30. A killed function sends no `cron_completed`, so the alerts can't see it. Act if it happens again.
- **Field layout shift on `/stock/*`** once `9b28c03f` is live. It should drop below 0.1.
- **Cookie banner on stock pages:** still the largest element in the lab, but LCP halved after it was server-rendered.
- **Failed cache writes:** `market-data-cache` 115 (was 167), `translate` 13 (was 129).
- **`/stock/RHT`:** 17 errors this week, mostly from a listing that needs a TwelveData add-on.

Closed from last time: the 12-24 half day (handled since `52ac1f82`), the weekly pick's first Monday run (12-07 succeeded), and the screener refresh going over the cap (now explained by item 2).

## Over-engineering and deferred shortcuts

- Done since 12-05: shared JSON extraction, `fmtRelative`, `createSessionClient`, one Anthropic client, `secFetch`, and the duplicated date and HTML helpers.
- Still open: the three in item 5, recharts (11 files, was 9), hand-written "T/B/M" number ladders (`1e12` in 45 places), the 26-line re-export in `lib/market-data/index.ts`, and six generated icons nothing imports (community, history, logo, new-chat, preset, track-record).
- About 70 `ponytail:` notes. One has passed its limit: `lib/github/commit-activity.ts` assumes a public repo (item 1).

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
- **GitHub Actions failures:** needs a public repo or a token.
- **Migration 206 (`holding_insights`), rejected insert:** reading was tested as a signed-in user (5 own rows, 0 of anyone else's). The insert is denied by having no insert policy, but I didn't run it.
