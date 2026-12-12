# Health Check Protocol

When the user says **"health check"**, run this sequence. It looks at security, performance and code health across the whole app, not one diff. It ends in a dated report, plus small commits to `preview` for the clear-cut fixes. It never merges to `main` (that is "end session"'s job), and it can run in the same session before "end session".

**Ground rules for the whole run**
- **Production is read-only.** `execute_sql` runs `SELECT` only. Any DB change is a migration, and goes to the user first unless it is plainly additive (an index on a foreign key, an initplan-wrapped `auth.uid()`).
- **No paid calls without asking** (TwelveData credits, AI models). Every script below is free. If you think a paid one would help, give its cost and ask first.
- **Never `npm run build` while the dev server is running.** Never `npm audit fix --force`.
- **Fix only when the fix is clear, small and verifiable.** Commit each one by itself to `preview` with a real message, run `npm run lint` after it, and push. A behaviour change, a trade-off, a deletion of something that might be in use, or anything you are not sure is real goes in the report under **Needs a decision**.
- **Each finding needs evidence:** a file:line, a query result, a log line or a number. A guess does not count.

## 0. Find the last report

```bash
ls docs/research/health-check-*.md
```
Read the newest one. Its **Numbers** table is what this run is compared against. Its **Accepted** list holds findings the user already decided to keep: do not raise them again unless something about them changed. Its **Needs a decision** items that are still open carry over. The review window is from that report's date to today, or 30 days if there is no report yet.

## 1. Free guardrails

```bash
npm run lint
npm run typecheck-ratchet
npm run test-no-truncated-text
npm run test-no-sold-as-owned
npm run test-cron-coverage
npm run test-credit-budget
npm run test-guest-cache-only
npm run test-paging
npm run test-age-gate
npm run test-email-footer
npm run test-paid-route-limits
npm run test-alert-limit
```
Compare `node_modules` with the lockfile first (`npm ls --depth=0` prints `invalid` when they differ) and run `npm ci` if it is stale: on 2026-12-12 the first pass ran against packages a major version old. None of these call TwelveData or a model. Each one guards a rule that shipped broken before. A failure means a regression: fix it before you continue. If the ratchet's error count dropped, commit the lowered baseline. Record the tsc error count.

## 2. Security

**a. Dependencies.**
```bash
npm audit --omit=dev
```
Look at high and critical findings only, and check each one is reachable from the code, not just present in the tree. `npm audit fix` (no `--force`) is fine as its own commit if lint still passes. Anything that needs a major bump goes to **Needs a decision**.

**b. Supabase advisors.** Supabase MCP `get_advisors` with type `security`, project `kgqpzuvhslqazurfrqya`. Compare against the last report. Every new finding gets a line: tables without RLS, `SECURITY DEFINER` functions that `anon` or `authenticated` can execute, mutable `search_path`, Auth settings. A function that grants anything (Pro, trial days, rewards, quota) and that a user can call directly is critical. That is how the referral self-grant exploit worked.

**c. RLS that only looks right.** For each migration in the window that creates or changes a policy, test it as the `authenticated` role in a rolled-back transaction using the QA account. Run one allowed case and one rejected case:
```sql
begin;
select set_config('request.jwt.claims', '{"sub":"<qa uid>","role":"authenticated"}', true);
set local role authenticated;
-- the writes under test
rollback;
```
App routes write with the service role, so a broken policy passes every normal test. Migrations 135-137 fixed three that had been dead for weeks. Watch for these three mistakes:
- a policy that queries its own table (`42P17` infinite recursion)
- a Pro check that reads `public.users` (column grants block it, so use `(select public.i_am_pro())`)
- an unqualified column in a subquery that resolves to the inner table

**d. Route guards.** Sweep `app/api/**/route.ts` for:
- a cron route that does not check the `CRON_SECRET` bearer
- a route that mutates user data without `getUser()`, or that trusts a user id from the body or query instead
- an AI, export or other expensive route with no rate limit (`withRateLimit` or `checkRateLimit`)
- an admin route that does not check the role on the server

Use one Explore subagent for the sweep. Read every hit yourself before you report it.

**d2. Paid calls open to signed-out callers.** `guestCacheOnly` only covers `/api/stock/*`. Every other route that reaches TwelveData from a caller-supplied ticker needs a reservation (`tryReserveOrganicCredits`, or `tryReserveCredits` inside the lib function). This lists the candidates:
```bash
for f in $(grep -rlE "from '@/lib/twelvedata/twelvedata-client'" app/api --include=route.ts | grep -v "^app/api/stock/\|^app/api/cron/\|^app/api/admin/"); do auth=$(grep -cE "withAuth|getCurrentUserId|getUser\(|CRON_SECRET|isAdmin" $f); res=$(grep -cE "tryReserve|guestCacheOnly|runCacheOnly|spendAsGuest" $f); [ "$auth" = 0 ] && [ "$res" = 0 ] && echo "$f"; done
```
Most hits only read caches or import a type. For each of the rest, follow the call into `lib/` to see whether the reservation happens there. On 2026-12-05 this found four unreserved routes and two with no rate limit. `withRateLimit` counts per path, so on a `[ticker]` route every ticker gets its own allowance: a route that spends money needs its own per-user `checkRateLimit` or a reservation. Note that `withRateLimit` does nothing in development, so a limit can't be tested on localhost; add the route to `scripts/test-paid-route-limits.ts` instead.

**e. Secrets and headers.**
```bash
git grep -nE "(sk_live_|sk-ant-[a-z0-9]+-|whsec_)[A-Za-z0-9_-]{16,}" -- ':!*.md' ':!.env.example'
git grep -l "SUPABASE_SERVICE_ROLE_KEY" -- '*.ts' '*.tsx' | xargs grep -l "use client"
git grep -ohE "NEXT_PUBLIC_[A-Z0-9_]+" -- '*.ts' '*.tsx' | sort -u
```
Read the headers (`strict-transport-security`, `content-security-policy`, `x-frame-options`, `x-content-type-options`, `referrer-policy`, `permissions-policy`) from a real browser on the live site, for example `fetch('/').then((r) => [...r.headers])` in the page: since 2026-12-10 Vercel's bot challenge answers `curl` with a 429. The first two commands should print nothing. The third lists every variable that ships to the browser. On 2026-12-05 these were `APP_URL`, `GOOGLE_CLIENT_ID`, `POSTHOG_HOST`, `POSTHOG_KEY`, `SUPABASE_ANON_KEY`, `SUPABASE_URL` and `VAPID_PUBLIC_KEY`, all of which are meant to be public. A new one needs a reason. A committed key gets rotated at the provider, not just deleted from the file, because git history keeps it. Report any security header that is missing.

## 3. Performance

**a. Production errors.** Use the Vercel MCP `get_runtime_errors`, then `get_runtime_logs` for the top groups, over the window (team `team_WADpWhyieR8hWCfrZRdUG3TB`, project `prj_vEwnmFwacDFUk31DlDe43uB9AWky`, environment production). Record the top 10 by count, the function timeout count and the 5xx count. Text searches over 7 days time out, so use `group_by` or windows of a few hours. A timeout on a crawler-heavy stock route points at the DB or TwelveData, not the JS.

**b. Database.** `get_advisors` with type `performance`, then:
```sql
select left(query, 160) as q, calls, round(total_exec_time) as total_ms, round(mean_exec_time::numeric, 1) as mean_ms
from pg_stat_statements order by total_exec_time desc limit 15;
```
Missing FK indexes and `auth_rls_initplan` fixes are clear-cut. "Unused index" notices are not: the stats may not cover real usage, so never drop an index on that alone. Note any query whose share of total time grew since the last report.

**c. TwelveData credits.** Check whether any cron or route ran up against the 610/min cap in the window (Vercel logs for `TwelveDataRateLimitError` / `plan_restricted`, and the PostHog `cron_completed` events). PostHog's `twelvedata_hot_call` shows which minutes passed the cap and which route did it. Any new fan-out over symbols in the window must reserve against `lib/twelvedata/credit-budget.ts`.

**d. Page speed.** Run `npx lighthouse <url> --only-categories=performance --output=json --quiet` (mobile, default throttling) twice each on `https://bullpeninvest.com/`, `/stock/AAPL` and `/discover`. Record the better run's score, LCP, CLS and TBT. A drop of more than 10 points or 0.1 CLS against the last report gets investigated, starting with what shipped in the window. The LCP element is in `audits['lcp-breakdown-insight'].details.items[1]` (`snippet`, `nodeLabel`). On `/stock/*` it has been the cookie banner text since at least 11-15. Two lab runs can miss a layout shift that real visitors get, so also read the field data: PostHog `$web_vitals`, p75 of CLS and LCP by path, before and after the last report.

**e. Cost.** Look at Vercel's Usage page (Active CPU, function invocations, Observability events) and compare with the last report. Overages cost real money. The browser pane needs a Vercel sign-in for this. If it isn't signed in, ask the user to sign in on the pane, or report the step as skipped.

## 4. Code health

**a. Over-engineering.** Run `/ponytail-audit`. Mark the previous audit's open items (`docs/research/ponytail-audit-*.md`) as done or still open. Do not apply deletions in this run unless they are dead code with zero references.

**b. Deferred shortcuts.** Run `/ponytail-debt`. Point out any `ponytail:` comment whose ceiling has now been reached (for example, a "fine under N users" note where we are now past N).

**c. Dependencies drifting.**
```bash
npm outdated
```
Report majors that are behind for `next`, `react`, `@supabase/*`, `@anthropic-ai/sdk`, `stripe` and `@tanstack/*`. Do not upgrade majors here. Each one is its own task.

**d. Scheduled work.** This only works while the repo is public, because `gh` is not installed and there is no read token here. A 404 means it is private (it was on 2026-12-12): report the step as skipped, and check that the Actions minutes are paid for.
```bash
curl -s "https://api.github.com/repos/DavidHasselhoe/BullPen/actions/runs?status=failure&per_page=100&created=%3E<window start>"
```
In PostHog, run `execute-sql` on `cron_completed` over the window, grouped by `properties.job`, with runs, `countIf(properties.ok = false OR toInt(properties.status) >= 400)` and `max(timestamp)`. Compare each job's last run with its schedule (`docs/agent/scheduled-work.md`). `/api/screener/refresh` does not send `cron_completed`, so read its errors in the Vercel logs. Repeated failures of one workflow, or a silent cron, is a finding.

## 5. Report

Write `docs/research/health-check-YYYY-MM-DD.md` with these sections, in this order:

1. **Summary.** Three to five lines: the worst open risk, what got fixed, and the trend.
2. **Numbers.** One table with this run, the last run and the change: npm audit high/critical, tsc errors, security advisor count, performance advisor count, Vercel errors / timeouts / 5xx in the window, Lighthouse score + LCP + CLS for each of the three pages, ponytail open items.
3. **Fixed in this run.** Each item with its commit hash.
4. **Needs a decision.** Each item with its evidence, the options and your recommendation.
5. **Accepted.** Carried forward from the last report, plus anything the user accepts during this run.

Commit the report to `preview` and push. Then give the user the summary and the **Needs a decision** list in chat, and ask about those items one at a time.
