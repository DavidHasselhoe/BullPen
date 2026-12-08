# Learning path: plan

Date: 2026-12-08. Plan only, nothing built. Builds on `onboarding-personalization-2026-12-07.md` (Direction B) and is meant to ship with it, after Uneed (~12-11) and before BetaList (late December).

**The idea (David, 12-08, from a Gemini review):** position BullPen as the bridge from "I just heard about index funds" to "I can research a company myself". A journey over months and years, not a one-week curiosity. Onboarding's goal question picks a personal path; the path is a short list of real things to learn and do in BullPen, shown on Home as "what's next". Finishing a path changes the app (Simple view to Full view). Nothing is gated, and no step is ever an investing step.

---

## 0. Decisions in one screen

| | Decision |
|---|---|
| Where it lives | Replaces the first-week checklist on Home (`FirstWeekChecklist.tsx`). Same look, same "ticks itself from real data" rule, no 7-day limit. |
| Goals | 4, phrased as what you want to do *in BullPen*, never as an investment objective: Learn how investing works / Keep up with my stocks / Research companies / Understand dividends. Pick up to 2. |
| Paths | One per goal, 4 to 6 steps. They form a ladder (Learn, then Keep up, then Research) with Dividends as a side path. Finishing one offers the next. |
| Two goals | The first pick is the path; the second becomes the "next path" offered at the end. |
| No goal | Default from experience: beginner gets Learn, intermediate gets Keep up, advanced gets Research. No level either: Keep up. The card always has "Change path". |
| Progress | Derived from tables that already exist for 10 of 13 step kinds. Three steps (compare, Health Score, dividend calculator) leave no trace today, so the action itself records a mark. Done steps are stamped once in `users.settings.path` so they stay done and can be counted. |
| Migration | None. `settings` is jsonb; the user's own row is already writable (the onboarding flush writes it today). |
| Graduation | Offered, never automatic. Finishing a path in Simple view shows the same before/after metric preview as the onboarding experience screen, with "Switch to Full view" / "Keep Simple". |
| Size | About 1.5 days on top of B (B's own estimate was 2 to 3 days). Slightly over the 1 day guessed, because of the progress route and the three marks. |

---

## 1. Goals and paths

### What the app really has (checked 12-08)

- **Academy** (live catalogue from `/api/academy/courses`): 26 courses. Free and beginner: What is a Stock? (5 lessons), Why Stocks Move (5), Reading a Stock Quote (7), Reading Charts (3), Company Fundamentals (8), Diversification & Risk (7), Dividends & Passive Income (7), ETFs & Crypto (6, optional), Investing Psychology (7), Taxes (7), Tax-Advantaged Accounts (6), Bonds (6), Macro Basics (6), Index Funds & Fees (9). Valuation and everything after it is Pro.
- **Order lock is display-only.** `isProgressionLocked` chains courses inside a chapter, so on the /academy map a new account sees only "What is a Stock?" open. But `/api/academy/courses/[slug]` only enforces Pro, so a direct link to `/academy/dividends-income` works for a free user, and one finished lesson unlocks the course on the map (`lessonsDone > 0`). The path needs one small change so the map doesn't show a lock on the course the path just sent someone to (build step 4).
- **Free vs Pro** (`lib/billing/entitlements.ts`, `quotas.ts`): Why Today and the Daily Brief are Pro. Bull chat is 5 a day free. Compare explain 5 a day. Deep Dive 1 a month free. Alerts on 5 stocks free. 1 saved screen free. Health Score, Compare, the dividend calculator and Academy free courses are free. **Every core step below works on the free plan.** Where the Pro feature is the natural one (Why Today), the step uses its free twin (ask Bull why a stock moved).
- **Signals in Supabase** that already mark an action: `user_watchlist`, `watchlist_lists`, `user_holdings` (open positions only: `useHoldings()` / `OPEN_POSITION_FILTER`), `ai_conversations`, `user_alerts`, `academy_user_course_progress` (`completed_at`), `academy_user_lesson_progress`, `academy_user_daily_challenge`, `stock_deep_dives` (has `user_id`), `stock_theses`, `screener_filter_presets`, `user_active_days`.
- **No trace today:** opening a Compare, opening a Health Score breakdown, using the dividend calculator. Stock pages viewed live in localStorage only (`useRecentlyViewed`).

### The four goals

Onboarding screen (B's "What brings you here?"), pick up to 2:

| id | Label | Sub-line |
|---|---|---|
| `learn` | Learn how investing works | Short lessons and plain-English answers. |
| `keep_up` | Keep up with my stocks | Know why they move and what's coming up. |
| `research` | Research companies | Health, valuation and the numbers behind a company. |
| `dividends` | Understand dividends | How payouts work and what they add up to. |

Changed from the 12-07 research doc's five: "Dividend income" became "Understand dividends" (income is an investment objective, one of the suitability inputs; see section 5). "Find new ideas" folded into Research (ideas are securities, which is the closest a goal gets to a recommendation). "Keep track of what I own" folded into Keep up, which leads with adding holdings when `settings.invests === 'yes'`.

### The paths

Each step: label (UI copy, final wording at polish), where the button goes, and what marks it done. "Mark" means the new tiny record in section 4.

**Learn how investing works** (`learn`), for beginners. The bridge's first rung: from what a stock is to what an index fund is.

| # | Step | Goes to | Done when |
|---|---|---|---|
| 1 | Follow 3 stocks or funds | search / starter picker | `user_watchlist` count ≥ 3 (onboarding usually ticks this: endowed progress) |
| 2 | Finish "What is a Stock?" | `/academy/what-is-a-stock` | course `completed_at` set |
| 3 | Ask Bull to explain something in plain English | Bull with "What does P/E mean? Use {name} as the example." | any `ai_conversations` row |
| 4 | Start "Index Funds & Fees" | `/academy/index-funds-and-fees` | ≥ 1 lesson of that course done |
| 5 | Answer 3 daily challenges | `/academy` (today's challenge) | `academy_user_daily_challenge` count ≥ 3 (one a day, so 3 different days) |
| 6 | Set your first alert | the alert sheet on one of their stocks | any `user_alerts` row |

**Keep up with my stocks** (`keep_up`). The habit rung: the morning email and Home only have something to say when there are stocks to talk about, and the two people who came back had 9 and 12.

| # | Step | Goes to | Done when |
|---|---|---|---|
| 1 | Add what you own (only if `invests === 'yes'`) | `/holdings` | open holding (`quantity > 0`) |
| 2 | Follow 5 stocks | search | `user_watchlist` count ≥ 5 |
| 3 | Ask Bull why one of your stocks moved | Bull with `starterPromptWhyMoving` | any `ai_conversations` row |
| 4 | Set a price alert on one of your stocks | alert sheet | any `user_alerts` row |
| 5 | Finish "Why Stocks Move" | `/academy/reading-a-stock-price` | course `completed_at` |
| 6 | Check in on 3 different days | (no button; shows "2 of 3") | `user_active_days` count ≥ 3 |

**Research companies** (`research`). The rung Gemini's pitch ends on: analysing an individual company. Finishing it is the natural graduation to Full view.

| # | Step | Goes to | Done when |
|---|---|---|---|
| 1 | Open the Health Score of a stock you follow | first followed stock's page, scrolled to the score | mark `health_score` (opening the breakdown) |
| 2 | Compare two stocks you follow | `/tools/compare` prefilled with their first two | mark `compare` (compare loaded with 2+ symbols) |
| 3 | Finish "Company Fundamentals" | `/academy/company-fundamentals` | course `completed_at` |
| 4 | Run a Deep Dive on a stock you follow | stock page Deep Dive (1 free a month) | any `stock_deep_dives` row |
| 5 | Save a screener search | `/tools/screener` | any `screener_filter_presets` row |
| 6 | Write down why you follow a stock | thesis composer on a followed stock | any `stock_theses` row (open question 3: theses are public) |

**Understand dividends** (`dividends`). Side path off the ladder; its "next" is Research.

| # | Step | Goes to | Done when |
|---|---|---|---|
| 1 | Finish "Dividends & Passive Income" | `/academy/dividends-income` | course `completed_at` |
| 2 | Work out a stock's yearly dividend | `/tools/dividend` prefilled with a followed stock | mark `dividend_calc` |
| 3 | Ask Bull how a company's dividend is covered | Bull with "How well is {name}'s dividend covered by its earnings?" | any `ai_conversations` row |
| 4 | Compare two stocks you follow | `/tools/compare` | mark `compare` (shared with Research) |
| 5 | Add what you own (only if `invests === 'yes'`) | `/holdings` | open holding |

Generic signals ("any Bull conversation", "any alert") tick a step even if the action happened earlier for another reason. That is on purpose (same rule as today's checklist): the person did the thing, and a step that won't tick feels broken.

### The ladder

`learn` → `keep_up` → `research`. `dividends` → `research`. After `research`: no next path; the card says the paths are done and offers Academy's Pro "Research a Company" chapter as the place to keep going (open question 4). The second goal picked in onboarding overrides the default "next".

---

## 2. Onboarding

B's order (7 screens + trial), with the goal question first:

1. **What brings you here?** (goal, up to 2) ← new
2. How long have you been investing? (experience, have)
3. What are you into? (interests, B) ← new
4. Pick stocks (have)
5. Do you invest already? (have)
6. Alerts (have)
7. Your BullPen (preview + signup, have) ← gets a path block
8. Trial offer

Goal first because it is the easiest, most personal answer (first screen is where people leave) and it frames everything after it. It sits before experience, so "Learn how investing works" + "Experienced" is possible; the goal wins for the path, experience still sets the view and Bull's tone.

**How the path is chosen:** `goals[0]` if present, else experience (beginner → learn, intermediate → keep_up, advanced → research), else keep_up. Written once at flush as `settings.path.id`. Experience never filters steps; an advanced person on the Learn path can "Change path" in one tap.

**End of onboarding (screen 7):** one short block under the watchlist, no new screen:

> **Your path: Keep up with your stocks**
> ✓ Follow 5 stocks
> ○ Ask Bull why one of your stocks moved
> 6 steps, at your own pace. It's on Home.

The first row usually shows ticked from the picks just made (endowed progress), and only the first two rows show. Signed-out visitors see it too; it is computed from the draft, not the account.

---

## 3. In the app

### The Home card ("Your path")

Replaces `FirstWeekChecklist` (same `HomeSection` / `homePanel` look, same progress bar, same "a done row is a record, not a control"). Registered as a Home widget (`your_path`, first in `DASHBOARD_WIDGETS`) so Settings > Customize Home can move it, hide it, and bring it back with no new settings code. The card's own "Hide" adds it to `homepage_widget_hidden`, so there is one way it is hidden.

Text sketch, in progress:

```
Your path · Keep up with your stocks            Change · Hide
▓▓▓▓▓▓░░░░░░  2 of 6
✓ Follow 5 stocks
✓ Ask Bull why one of your stocks moved
● Set a price alert on one of your stocks                    →
  Get a ping when NVDA moves, instead of checking.
○ Finish "Why Stocks Move"
○ Check in on 3 different days
```

States:

| State | What shows |
|---|---|
| New (0 done) | Path name, "6 steps, at your own pace", first step expanded with its button. |
| In progress | Done rows ticked and muted, the next step expanded (label, one-line why, arrow), later steps muted. |
| Step just done | A step stamped since the card last rendered gets the check drawn in (opacity/scale, 200 ms, off under reduced motion), then the next step expands. No toast, no confetti. |
| Path finished | "Path done: Keep up with your stocks." Then, in Simple view, the graduation offer; then "Next: Research companies" (start) and "Hide". |
| Dismissed | Gone. Customize Home lists "Your path" to turn back on. |
| No goal / skipped | Same card with the default path and the header "A path to start with". "Change" opens the four goals as a small menu. |

Placement: first of the customizable sections, so it renders just below the fixed rows (portfolio hero, Since last visit, the push prompt) and above the Daily Brief. That is one row lower than the checklist sits today; the gain is that hide, show and reorder come free from Customize Home. Not shown while the starter picker is up (same rule as the checklist), so an empty account first picks stocks. B's "goal decides which Home card leads" applies to the widgets below; the path card is always first unless the person moves it.

No time limit. A path is months, not a week. If the card annoys someone, it is one tap to hide.

### Bull's first suggested questions

`usePersonalStarterPrompts` (`BullpenChat.tsx`) gets the goal:

- If the path's next step is a Bull step, its question is prompt 1.
- The other prompts per goal, all about a stock the person chose, never "which stock should I buy": learn: "What does P/E mean? Use {name}." / "What is an index fund?"; keep_up: "What's been moving {name} lately?" / "When does {name} report next?"; research: "How healthy is {name} financially?" / "Compare {a} and {b}"; dividends: "How well is {name}'s dividend covered?" / "What is a dividend yield?"
- Strings in the `ai` namespace next to the existing `starterPrompt*` keys.

### Academy

- Each goal has a first course: learn → What is a Stock?, keep_up → Why Stocks Move, research → Company Fundamentals, dividends → Dividends & Passive Income. All free and beginner.
- `/academy` "Next up" (`findCurrentCourse`) prefers the path's course while it is incomplete.
- `listCoursesWithProgress` passes the path's course as exempt to `isProgressionLocked`, so the map never shows a lock on the course the path just linked to. Nothing else about Academy's order changes.

### Graduation

On path finish, if `level !== 'advanced'`: a short block in the finished card, reusing the metric preview from `ExperienceStep.tsx`:

> You've done the basics. Want the full view?
> Today you see "Price vs Earnings". Full view shows "P/E (TTM)" and every row of the numbers.
> **Switch to Full view** · Keep Simple

The two labels come from the same glossary entry `ExperienceStep` uses (`getGlossaryEntry('P/E')`), and like that screen it shows no example figure (a number that belongs to no company would be a synthetic number).

"Switch" calls `useExperienceLevel().setLevel('advanced')` (the same write as the Settings toggle). Either answer is stored as `settings.path.graduation` so it is asked once per path, and Settings keeps the toggle for later. Open question 1: whether a beginner finishing Learn should be offered intermediate (Bull stops defining every term, view stays Simple) before Full.

### Advanced users

Same card with the Research path by default (or their goal). No graduation block. Many will hide it, which is fine and measurable (`path_hidden`).

### Existing accounts

My call: accounts created before ship date get no card (they have no goal and are past onboarding). The 36 existing accounts include 2 that come back; a surprise to-do list on their Home is a change they didn't ask for. Open question 2.

---

## 4. Data model

```ts
// users.settings (jsonb), written by the onboarding flush and the path routes
goals?: ('learn' | 'keep_up' | 'research' | 'dividends')[]   // ≤ 2, in pick order (B)
interests?: string[]                                             // B, not used by the path
path?: {
  id: 'learn' | 'keep_up' | 'research' | 'dividends'
  source: 'goal' | 'default' | 'changed'
  started_at: string                       // ISO
  done: Record<string, string>             // stepId → ISO, stamped once, never removed
  marks?: Record<'compare' | 'health_score' | 'dividend_calc', string>  // actions with no table of their own
  finished_at?: string
  graduation?: 'accepted' | 'declined'
  history?: { id: string; finished_at: string }[]   // earlier paths, for "next path" and analytics
}
```

- **Path definitions** are code, not data: `lib/path/paths.ts`, a plain array of paths and steps (id, i18n key, href builder, signal key, condition such as `invests === 'yes'`). Changing a path is a reviewable diff, like `academy-roadmap.ts`.
- **Progress route** `GET /api/path/progress`: `getUser()`, `withRateLimit`, then parallel `count: 'exact', head: true` queries on the tables in section 1 for this user only (holdings with `OPEN_POSITION_FILTER`), plus the course progress for the path's Academy slugs. It stamps newly done steps into `settings.path.done` (fetch-merge-write, same as `hideFirstWeek`) and returns `{ path, steps: [{ id, done }], newly_done: [...] }`. One request instead of eight client hooks. TanStack Query key `['path-progress', userId]`, `staleTime` 60 s, invalidated after the actions that complete steps.
- **Mark route** `POST /api/path/mark { mark }`: allowlist of the three marks, sets the date if absent. Called from Compare (2+ symbols loaded), the Health Score breakdown opening, and the dividend calculator's first result. Fire-and-forget is fine here because nothing the person asked for depends on it, but a failure is logged, not swallowed silently, and the step simply stays open.
- **Stamps make "done" sticky.** Selling everything or deleting a watchlist does not un-tick a step. It also makes completion countable in SQL without PostHog.
- **Migration:** none. **RLS:** unchanged; the routes use the service client scoped to `getUser().id`, and the user's row is already updatable by its owner. A person could edit their own `settings.path` and tick their own steps, which harms nobody.
- **Known ceiling:** settings is one jsonb blob written read-merge-write from several places, so two writes in the same second can drop one key. Derived steps re-stamp on the next load; only a mark could be lost, and the person would redo one tap. Acceptable at this size; a `jsonb_set` RPC is the upgrade if it ever shows up.

---

## 5. Legal and copy

- **MiFID II Art. 4(4) / Delegated Reg. 2017/565 Art. 9:** a personal recommendation is advice about a financial instrument presented as suitable for that person or based on their circumstances. The path never names a security on its own: every stock in a step is one the person already follows ("{name}" = their first followed stock). Steps are features and lessons, never "buy", "add an ETF", "diversify into".
- **No suitability inputs:** goals are phrased as uses of BullPen ("Understand dividends"), not objectives ("Earn dividend income", "Grow my money"). No risk, horizon, income or amount questions, as decided 12-07.
- **Copy:** "Popular in…" and "Well-known…" only (B's interest lists). Never "for you", "recommended", "matches your goal", "good for beginners" next to a security. The path itself may say "your path" because it is a list of app actions.
- **Bull prompts** ask about a stock the person chose, in general terms ("How well is {name}'s dividend covered by its earnings?"), never "Should I buy {name}?" or "Is {name} right for me?".
- **No em or en dashes** in any UI string (CLAUDE.md). The copy in this doc follows that; recheck at polish.
- **i18n:** the Home card, step labels, hints, Bull prompts and graduation block go in `discover` / `ai` like the checklist and get `npm run i18n:translate -- --ns=discover` and `--ns=ai` (review the diff). The onboarding screens, including the new goal screen, are hardcoded English today, all of them; the goal screen follows that unless David wants onboarding translated as a whole (open question 5).
- Age gate, email footers, renewal terms, session replay, chat retention: untouched.

---

## 6. Measurement

**Baseline** (Supabase, real signups 09-23 to 12-07, from the 12-07 doc): 19 signups; 2 active on 2+ days (10.5%); 10 have a watchlist, median 6 stocks; 0 holdings; 2 saved Bull conversations; 1 trial, cancelled. Academy completion for these accounts was not read (the Supabase connector was down on 12-08); read it before shipping so there is a number to compare.

**Events** (PostHog, via `trackEvent`; they replace `first_week_task` / `first_week_hidden`):

| Event | Props |
|---|---|
| `get_started_step_answered` (existing) | `step_key: 'goals'`, `value: 'learn,keep_up'` |
| `path_assigned` | `path`, `source` (goal/default/changed), `level` |
| `path_card_viewed` | `path`, `done`, `total` (once per day per browser) |
| `path_step_clicked` | `path`, `step` |
| `path_step_completed` | `path`, `step`, `index`, `days_since_signup` (fired from `newly_done`, so once) |
| `path_finished` | `path`, `days_since_start` |
| `path_graduation_answered` | `path`, `from_level`, `accepted` |
| `path_changed` | `from`, `to` |
| `path_hidden` | `path`, `done` |

PostHog only sees people who accept cookies and does not identify users (10-23 activation analysis), so **per-person numbers come from Supabase**: `settings->'path'->'done'` stamps, `user_active_days`, `user_watchlist`. PostHog is for clicks and the per-screen onboarding drop.

**What would show it works**, read after ~30 signups (Uneed + BetaList), compared with the 19-signup baseline, as direction rather than proof:

1. Day-2+ return within 7 days of signup: baseline 2 of 19. Anything clearly above that, with the returners having path steps done.
2. Path steps done in the first 7 days: median ≥ 2 beyond the auto-ticked first step.
3. Picks per signup (watchlist size): baseline median 6 among the 10 who have one; the Keep up path asks for 5.
4. Academy: first course started within 7 days (baseline to read).
5. Health checks: onboarding completion does not fall after the goal screen (`get_started_step_viewed` for step 1 vs step 7), and `path_hidden` stays a minority.

---

## 7. Build order

Prerequisite: B's goal screen. This plan supplies its options (section 1) and storage (`goals` in `PendingOnboarding`, written by `flush.ts` like `invests`). Each step below is one session's work on `preview`.

| # | Step | Files | Size |
|---|---|---|---|
| 1 | Path definitions + assignment. `lib/path/paths.ts` (paths, steps, signals, hrefs), `assignPath(goals, level)`, written in `flush.ts`. Assert-based check `npm run test-paths`: every Academy slug is a published free course, every href is a real route, every step has an `en` string, no UI string has an em/en dash. | `lib/path/`, `lib/onboarding/flush.ts`, `scripts/` | 2 h |
| 2 | Progress and mark routes. | `app/api/path/progress`, `app/api/path/mark` | 3 h |
| 3 | Home card `YourPath.tsx` (states, Change menu, Hide), registered in `DASHBOARD_WIDGETS`; `FirstWeekChecklist.tsx` deleted; preview block on onboarding screen 7. | `components/dashboard/`, `lib/dashboard/widgets.ts`, `components/get-started/PreviewStep.tsx` | 4 h |
| 4 | The three marks (Compare, Health Score breakdown, dividend calculator); Bull prompts by goal; Academy "next up" + lock exemption. | `app/tools/compare`, `components/stock/HealthScore*`, `app/tools/dividend`, `components/ai/BullpenChat.tsx`, `lib/academy/` | 2 h |
| 5 | Graduation block (reuse the `ExperienceStep` preview). | `components/dashboard/YourPath.tsx` | 1 h |
| 6 | Events, `i18n:translate` for `discover` + `ai`, then one `/impeccable polish` on Home + onboarding (with B's screens, one pass at the end). | | 2 h |

About 1.5 days. Steps 1 and 2 can run in parallel; 3 needs 1; 4 and 5 need 3.

### Out of scope

- Any step that is an investing action (buy, sell, "add an ETF", "diversify").
- Gating anything behind the path, or locking path steps behind each other.
- XP, badges, streak rewards or leaderboard entries for path steps.
- Emails or push about the path (a "Next on your path" line in the morning email is a sensible later step once the card proves itself).
- Paths for existing accounts (open question 2).
- Model-written or per-person-generated paths; stock suggestions inside the path.
- A/B testing (traffic too small).
- New tables or migrations.

---

## 8. Open questions for David

1. **Graduation:** straight to Full view at the end of any path (simple), or two rungs: a beginner finishing Learn is offered "Bull stops explaining every basic term" (intermediate, view stays Simple), and Full view comes at the end of the next path?
2. **Existing accounts:** no path card for accounts made before ship (my call), or show it to everyone with the default path?
3. **Research step 6 writes a public thesis.** Keep it (it is the most "I analysed this" step there is), or swap it for something private?
4. **After Research:** may the finished card point to Academy's Pro chapter (Valuation onward)? It is an upsell inside a guide; the alternative is just "You've done the paths".
5. **Onboarding language:** keep the new goal screen English like the rest of onboarding, or translate onboarding as a whole now (about half a day)?
6. **Path card replaces the first-week checklist** for new accounts (my call, to avoid two to-do cards on Home). Agree?

## Sources in the repo

`components/dashboard/FirstWeekChecklist.tsx`, `app/dashboard/DashboardClient.tsx`, `lib/dashboard/widgets.ts`, `components/get-started/GetStartedFlow.tsx`, `lib/onboarding/flush.ts`, `lib/onboarding/pending-onboarding.ts`, `lib/academy/unlock.ts`, `lib/academy/course-list.ts`, `app/api/academy/courses/[slug]/route.ts`, `components/ai/BullpenChat.tsx`, `lib/billing/entitlements.ts`, `lib/billing/quotas.ts`, `hooks/use-experience-level.ts`, migrations 037, 059, 060, 182. Live catalogue: `https://bullpeninvest.com/api/academy/courses` (12-08).
