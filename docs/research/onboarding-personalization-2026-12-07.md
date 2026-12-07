# Longer, personalized onboarding: evaluation and pitch

Date: 2026-12-07. Research and evaluation only, nothing built.
Question from David: should onboarding get longer, with get-to-know-you questions first and the app set up from the answers, before the Uneed (~2026-12-11) and BetaList (accepted 11-27, "about a month", so likely late December) launches?

**Short answer:** yes to "every answer visibly sets something up", no to "longer for its own sake". The evidence that length itself converts is thin and comes from paywall-at-the-end subscription quizzes (Noom, Lose It!). What does hold up is that questions help when the person sees the product change because of them. BullPen today asks four things, and one of them (`invests`) barely changes anything. BullPen's own numbers say the leak is not the onboarding screens but what happens after: 2 of 19 real signups since 09-23 came back on a second day, and both had built big watchlists (9 and 12 stocks).

---

## 1. What the research says

### The claim David probably read

Three pieces from the last few months say "make onboarding longer":

- **Mobbin, "The long onboarding: a study of 1,460 flows"** (byline 2026-07-13, updated 2026-12-01). 986 apps, average 25 screens, **Finance averages 40.1 screens**, Health & Fitness 35.8. It names five things that make long flows feel short: a progress bar, personal questions, a "mirror" (showing the answers back), a taste of the product, and a plan built from the answers. It is a catalogue of what flows look like, and says so itself: it has no conversion data. Its line worth keeping: "Copying a pattern will not copy a result." https://mobbin.com/blog/the-long-onboarding-a-study-of-1-460-flows
- **RevenueCat, "Why your onboarding experience might be too short"** (2023-08-24). Lose It! said trial starts went up "double digits" as onboarding got longer, with no sample sizes. Mechanism credited: the promise that answers personalize the product, plus loss aversion. The author also warns long flows can make less money overall and says to judge on realized revenue, not trial starts. https://www.revenuecat.com/blog/growth/why-your-onboarding-experience-might-be-too-short
- Kilo Health / Monkey Taps style posts ("we made onboarding longer and revenue went up"), and Twilio's signup test where four short questions (language, product, use case, developer or not) lifted conversion about 5% with no personalization behind them (podcast recap, anecdotal). https://www.growthtalent.org/insights/laura-schaffer-on-why-adding-friction-to-your-signup-flow-boosted

Finance apps being longest in Mobbin's data is mostly regulation, not engagement design: brokers must collect identity and suitability answers (Robinhood asks experience, finances, risk tolerance, objectives and time horizon, and turns them into a risk profile for its recommendations; https://cdn.robinhood.com/assets/robinhood/legal/reg-bi-disclosure.pdf). BullPen is not a broker and should not copy those questions (see section 5).

### The one real experiment

**Everlove (RevenueCat case study, 2026-11-19):** A/B test on 24,000 users, 28-step vs 19-step onboarding. The shorter flow raised onboarding completion from 78.1% to 86.7%, but trial starts among people who reached the paywall fell 18% (3.83% to 3.13%). Net initial conversion was not significantly different (3.35% vs 3.11%). The author's takeaway: find where the funnel leaks before changing length, and consider asking the removed questions later, after product use. https://www.revenuecat.com/blog/growth/everlove-onboarding-experiment

So with a large sample, length moved *where* people dropped, not *how many* converted.

### The psychology, and its fine print

- **IKEA effect** (Norton, Mochon & Ariely, Journal of Consumer Psychology 2012): people value what they built more, but only when the work is completed successfully. When the creation was destroyed or unfinished, the effect disappeared. For onboarding: answers only create attachment if they visibly become *something*. https://dash.harvard.edu/handle/1/12136084
- **Endowed progress** (Nunes & Drèze, Journal of Consumer Research 2006): a loyalty card that starts 2 of 10 stamped gets completed more, and faster, than a blank 8-stamp card. BullPen already uses this (the onboarding bar starts at 20%, shipped 09-01). https://msbfile03.usc.edu/digitalmeasures/jnunes/intellcont/Endowed%20Progress%20Effect-1.pdf
- **Sunk cost / commitment:** cited in every Noom breakdown, measured in none. Noom's 100+ screens end in a paid plan; the "I've come this far" pull acts on a purchase decision at the end of the quiz.

### Counter-evidence: when long onboarding hurts

- Drop-off compounds: at a steady per-screen loss, five screens lose far more than five times one screen (UXCam's arithmetic: 30% per step over five steps leaves about 17%). https://uxcam.com/blog/drop-off-rates/
- Adapty's 2026 onboarding report: exits cluster on the first screen (10.2% of sessions end there) and almost nobody leaves on the second-to-last; long flows take 12x longer, not just more screens. https://adapty.io/state-of-onboarding/report/
- Apps where the user already knows what they came for do better short (Mobbin's examples: Google News with 2 screens, Midjourney with 3). Someone arriving from a "BullPen" BetaList post knows roughly what they want.
- **Duolingo** went the other way: it moved signup *after* the first lesson, so people get value before giving anything. Reported numbers vary by source (sign-up rate up about 20%, later wall tweaks +8.2% DAU) and are secondary. https://review.firstround.com/the-tenets-of-a-b-testing-from-duolingos-master-growth-hacker
- Investing-specific: Seeking Alpha and Yahoo Finance personalize through what you follow and Home customization, not a get-to-know-you quiz (no documented onboarding quiz found). https://seekingalpha.com/article/4726656-customize-your-homepage

### What applies to BullPen

1. Questions are fine, even several, **if each one visibly changes what the person sees next**. The plan/mirror screen does the persuading, not the question count.
2. BullPen's trial offer is *after* signup and skippable. The Noom mechanism (long quiz, then pay to see your plan) acts on a paywall BullPen does not put at the end of the quiz, and David has said he wants the trial offer on day one, not a hard paywall.
3. BullPen's problem is day 2, not day 0 (section 3). A longer day 0 only helps if it builds something that brings people back: a watchlist that makes the morning email worth opening.
4. With 1 to 5 signups a week, BullPen cannot run an A/B test. Whatever ships is judged on direction and on not breaking completion.

---

## 2. Today's flow, from the code

| # | Screen | Where | Collected | Stored as | What uses it downstream |
|---|---|---|---|---|---|
| 0 | Landing / stock page CTA, Google One Tap, /register | various | name, email, DOB (18+ gate), terms | `users`, `terms_accepted_at` | Age gate (`lib/auth/age-gate.ts` + mig 147) |
| 1 | "How should BullPen explain things?" | `ExplainStyleStep.tsx` | plain / market | `users.experience_level` beginner / intermediate (`flush.ts`) | 12 components (TermTooltip labels, stats grid, health score, financials, insider card), Bull's system prefix, Deep Dive prompt. **Real effect.** |
| 2 | "Pick stocks you own or follow" | `PickStocksStep.tsx` | 1 to 20 stocks; same 11 starters for everyone (`starter-stocks.ts`) | watchlist rows | Home, Why Today, morning email, alerts. **Biggest effect.** "Own" is never recorded. |
| 3 | "Do you invest already?" (shipped 11-16) | `InvestStep.tsx` | yes / not_yet | `settings.invests` | Only `FirstWeekChecklist.tsx`: moves "Add what you own" to the top for yes, hides it for not yet. **Nearly decoration.** The card text promises "Home then follows your real portfolio" but nothing routes them to import. |
| 4 | "What should we tell you about?" | `AlertsStep.tsx` | 4 in-app kinds + morning email, all on by default | `settings.notifications` (only the ones turned off) | Notifications and the morning email. **Real effect** (email is the main return driver). |
| 5 | Preview + signup | `PreviewStep.tsx` | | | Live prices and Health Scores of the picks, one sentence about alerts. The closest thing to a "mirror". |
| 6 | 7-day trial offer | `app/get-started/trial/page.tsx` | | Stripe | Skippable "Continue with Free". Email verification is only required here (`VerifyEmailNotice`); Supabase Confirm email is OFF since 10-09. |
| | Home | `StarterPicker.tsx`, `FirstWeekChecklist.tsx` | | | Starter picker for an empty account; 4-task first-week checklist for 7 days. |

Other facts that matter:

- Signed-in new accounts (Google from sign-in buttons, /register) are routed to `/get-started?setup=1` (`setupOr()` in `lib/auth/auth.ts`), but the header has "Skip for now". Explicit `next` destinations (checkout, a stock page's Watch) skip setup.
- Bull already accepts `risk_profile`, `investment_horizon` and `response_style` from Settings (`lib/ai/agent.ts` prefixes). Set by 5, 3 and 2 of 36 accounts. The risk prefix tells Bull to "lead with upside" for aggressive users and not dwell on risks. See section 5.
- Academy does not read `experience_level`; there is no "start here" course routing.
- Onboarding copy is hardcoded English (no `useTranslation`), so new onboarding screens add no translation cost but also stay English for non-English visitors.

---

## 3. BullPen's numbers

Source: production Supabase (`users`, `user_watchlist`, `user_holdings`, `ai_conversations`, `user_active_days`), real accounts created 2026-09-23 to 2026-12-07, internal and test addresses excluded. PostHog step events (`get_started_step_viewed` / `_answered`, `stocks_picked`, `trial_offer_viewed`) exist but were **not read**: the built-in browser is not signed in to PostHog and there is no API key in `.env.local`. PostHog also only sees visitors who accept cookies, so Supabase is the better source at this size anyway.

**19 signups in 11 weeks.** Weekly: 1, 1, 3, 4, 6, 1, 0, 1, 0, 1, 1. 4 since 11-01.

| | Count | Note |
|---|---|---|
| Went through setup (level set) | 12 of 19 | 7 never set a level: some predate the 10-05 setup routing, but 4 of the 15 since then also skipped or left it (2 Google, 2 email) |
| Have a watchlist | 10 of 19 | median 6 stocks among those 10 |
| Added a holding | **0 of 19** | |
| Answered "Do you invest already?" | 1 of the 2 signups since it shipped 11-16 | answered "not yet"; the other skipped setup |
| Saved Bull conversation | 2 of 19 | |
| Active on 2+ days (`user_active_days`, tracked since ~10-24) | **2 of 19** | 28d40553: beginner, 9 stocks, 5 days. fb2eb0c1: intermediate, 12 stocks, 9 days |
| Trial started / paying | 1 trial ever (10-21), cancelled within minutes | |

The two who came back are the two with the biggest watchlists. The 9 accounts with no watchlist have, between them, one return visit on a later day. **With n = 2 this is direction, not evidence**, but it fits the product's logic: the morning email and Home only have something to say when there are stocks to talk about, and the 11-02 decision to require a pick was made for exactly that reason.

The 10-23 analysis already found the onboarding screens themselves are not the leak (of the people who start /get-started, most reach the preview and the trial offer). The leaks are: people who never enter setup, and people who finish it and never return.

**What a launch can tell us:** Uneed and BetaList might bring tens of signups, not hundreds. Enough to see whether completion collapses (bad) and whether watchlist size per signup rises, not enough to measure a conversion lift.

---

## 4. The questions, judged by what they would change

Rule used: if the answer changes nothing the person can see within their first two sessions, it is decoration and is cut.

| Question | What it would change | Verdict |
|---|---|---|
| **Explain style** (have) | Labels across 12 surfaces + Bull's tone | Keep. Already the best screen: it shows the difference. |
| **What brings you here?** (new; pick up to 2: understand why my stocks move / find new ideas / keep track of what I own / learn the basics / dividend income) | Order of the first-week checklist; first Academy course offered (learn the basics -> "What is a Stock?", dividend income -> "Dividends & Passive Income", find ideas -> "Valuation: Cheap or Expensive?"); Bull's first suggested questions; which Home card leads (Why Today vs Discover ideas vs holdings) | **Worth asking**, only if all four of those are wired. Goals map to *features and lessons*, never to securities. |
| **What are you interested in?** (new; chips: tech & AI, dividends, index funds & ETFs, healthcare, energy, banks, crypto, well-known brands) | The pick step's suggestions: popular names *in that area* instead of the same 11 for everyone, so people find stocks they actually care about and pick more of them | **Worth asking.** This is the one most likely to move watchlist size, the only number that tracks with return. Suggestions must be labelled as popular or well-known, not "for you" (section 5). |
| **Do you invest already?** (have) | Today: one checklist row moves. Could: "yes" goes straight to the import step after the trial page (screenshot, CSV/PDF, or broker connect), and the preview says so | **Keep, but make it do something**, or cut it. As shipped it promises "Home then follows your real portfolio" and doesn't deliver. |
| Which broker do you use? | Would preselect SnapTrade connect | Fold into "yes" above as an optional follow-up later; not its own screen. |
| **Alerts** (have) | Notifications and the morning email | Keep. |
| Risk comfort | Bull's existing risk prefix (frames answers around upside or downside); would tempt starter picks by risk | **Don't ask.** Reads as a suitability questionnaire; see section 5. |
| Time horizon | Bull's horizon prefix | **Don't ask**, same reason. |
| Age, income, net worth, account size | Nothing BullPen does | Don't ask. Decoration with privacy cost. |
| Your name / nickname | Greeting | Decoration; Google already gives it. |
| Which Home cards do you want? | Home layout | Don't ask (11-16 evaluation: defaults are rarely changed, Customize Home exists). |
| How did you hear about us? | Nothing for the user; attribution for David | Skip; UTMs and referrers already cover the launches. |

---

## 5. Legal guardrails (`docs/agent/legal-compliance.md`, Bull's system prompt)

- **Age gate stays where it is** (signup form + mig 147 trigger, `AgeCheckGate` for Google). New questions don't touch it. Don't ask age again in the quiz.
- **No personalized investment advice.** The EU test (MiFID II Art. 4(4) with Delegated Regulation 2017/565 Art. 9; ESMA supervisory briefing July 2023) is whether a recommendation about a financial instrument is *presented as suitable for that person* or *based on a consideration of their circumstances*. General information addressed to the public is not a personal recommendation. https://www.regulationtomorrow.com/2023/07/esma-supervisory-briefing-on-understanding-the-definition-of-advice-under-mifid-ii/ In the US, the SEC's 2021 request on "digital engagement practices" was about exactly this kind of personalized nudging by brokers and advisers. https://www.sec.gov/news/press-release/2021-167
- What that means for onboarding:
  - Interests change *which popular lists are shown* ("Popular in dividends", "Well-known tech names"). Never "Recommended for you", "Matches your goals", "Good for beginners", or anything ranked by the person's answers.
  - Goals route to features and lessons, not to stocks.
  - No risk, horizon, income or "how much do you invest" questions. Those are the inputs of a suitability assessment, and asking them before showing stocks makes the stocks read as an assessment's output.
- **Found in passing (not part of this task):** Bull's existing `riskPrefix` in `lib/ai/agent.ts` tells the model, for "aggressive" users, to lead with upside and not dwell on risks. That is a person's circumstances shaping how a specific stock is presented, close to the Art. 9 line, and five accounts have it set. Worth a separate look; not changed here.

---

## 6. Three directions

### Direction A: "Every answer pays off" (no new questions)

Same five screens. Make the answers you already collect visibly set the app up, and end with a plan.

1. **Preview becomes "Your BullPen"** (the mirror + plan): "Explained in plain English. Following 6 stocks. Your first morning email arrives tomorrow. This week: Apple reports earnings Thursday, Coca-Cola pays a dividend Friday." Built from real calendar data for the picks (`/api/calendar` and existing earnings/dividend caches; no synthetic numbers, lines with no event simply don't render).
2. **"Do you invest already? Yes"** goes to holdings import after the trial page (screenshot / CSV / PDF / broker), with "Later" one tap away. The preview line says "Next, add what you own". Fixes the promise the screen already makes.
3. **Pick step nudge to 3+** with a reason: "Pick a few. Your morning email only has news when your stocks do." (Copy only; no minimum change.)
4. Bull's first-open prompts use the picks (the checklist already does this; extend to the panel's empty state if not already).

- Screens: 5 + trial (unchanged).
- Effort: about 1 day, plus a polish pass. English-only copy.
- Fits **before Uneed** (~12-11) if started by 12-08.
- Measure: share of signups reaching the preview (should not fall), picks per signup, holdings added by "yes" answerers, day-2+ return within 7 days (`user_active_days`).

### Direction B: "Get to know you" (David's idea, done carefully, recommended)

A plus two new questions at the front, each wired to something visible.

Screen order (7 + trial):
1. **What brings you here?** (up to 2) -> checklist order, first Academy course, Bull's first questions, which Home card leads.
2. **How should BullPen explain things?** (have)
3. **What are you into?** (chips, optional, "Skip" allowed) -> the pick step's suggestions.
4. **Pick stocks** (have), suggestions now grouped as "Popular in dividends", "Well-known tech names" etc. from the chips, falling back to today's 11. Lists come from existing curated sources (`lib/discover/theme-config.ts` baskets, core retail ETFs in `lib/search/index-rank.ts`, sector lists), hand-checked, no model picks.
5. **Do you invest already?** (have, now routing to import as in A)
6. **Alerts** (have)
7. **Your BullPen** (A's plan screen) + signup
8. Trial offer

Why this order: the easiest, most personal question first (Adapty: the first screen is where people leave, so it must be easy and interesting), the explain choice second while attention is high, interests right before the pick list they shape, so the payoff is visible one screen later.

- Effort: about 2 to 3 days including A, plus `/impeccable polish`. Needs one small settings write (`settings.goals`, `settings.interests`, same flush path as `invests`), the course mapping, and the curated interest lists. No migration (settings is jsonb).
- Fits **before BetaList** (late December), **not** before Uneed without rushing it.
- Measure: per-screen drop from `get_started_step_viewed` (it already exists; read it in PostHog with David signed in), share skipping the interests chips, picks per signup vs the baseline (10 of 19 have a list, median 6 stocks), first Academy lesson within 7 days, day-2+ return. Expect to call it only after ~30 signups.

### Direction C: Noom-style long quiz (10 to 15 screens, interstitials, plan, then trial)

Goals, experience, interests, habits ("how often do you check your stocks?"), a "building your BullPen" loading screen, a plan, then the trial offer as the last step of the quiz.

- Effort: about a week.
- Not recommended now:
  - The evidence that length itself converts is anecdotal; the one 24k-user test was flat.
  - The mechanism acts on a paywall at the end of the quiz; BullPen's offer is a skippable trial after signup.
  - It would need either the suitability-style questions section 5 rules out, or filler questions that change nothing.
  - Fake "building your plan" screens clash with PRODUCT.md's calm, not-machine-generated register.
  - Traffic is too small to learn from it, and the measured problem is day 2.

---

## 7. Recommendation

1. **Before Uneed (by ~12-10): Direction A.** About a day. It fixes the one answer that doesn't pay off, adds the plan screen that does the "I've built something" work, and doesn't add a single screen in launch week.
2. **After Uneed, before BetaList: B's two questions on top of A,** if A didn't dent completion. That also gives a crude before/after between the two launches (different audiences, so read it loosely).
3. **Don't build C.** Revisit only if signups reach a level where a real A/B test is possible (a few hundred a month).
4. Separately, worth David's call: Bull's existing risk prefix (section 5), and whether "Skip for now" in setup should stay (4 of 15 recent accounts left setup without a level, so most of the onboarding personalization never reached them).

## Sources

- Mobbin, The long onboarding: a study of 1,460 flows: https://mobbin.com/blog/the-long-onboarding-a-study-of-1-460-flows
- RevenueCat, Why your onboarding experience might be too short: https://www.revenuecat.com/blog/growth/why-your-onboarding-experience-might-be-too-short
- RevenueCat, Everlove onboarding experiment: https://www.revenuecat.com/blog/growth/everlove-onboarding-experiment
- Laura Schaffer (Twilio) on adding friction to signup: https://www.growthtalent.org/insights/laura-schaffer-on-why-adding-friction-to-your-signup-flow-boosted
- Norton, Mochon & Ariely, The IKEA Effect (2012): https://dash.harvard.edu/handle/1/12136084
- Nunes & Drèze, The Endowed Progress Effect (2006): https://msbfile03.usc.edu/digitalmeasures/jnunes/intellcont/Endowed%20Progress%20Effect-1.pdf
- Adapty, State of onboarding 2026: https://adapty.io/state-of-onboarding/report/
- UXCam, drop-off rates: https://uxcam.com/blog/drop-off-rates/
- First Round Review, Duolingo A/B testing: https://review.firstround.com/the-tenets-of-a-b-testing-from-duolingos-master-growth-hacker
- Robinhood Reg BI disclosure: https://cdn.robinhood.com/assets/robinhood/legal/reg-bi-disclosure.pdf
- Seeking Alpha, Customize your homepage: https://seekingalpha.com/article/4726656-customize-your-homepage
- ESMA supervisory briefing on the definition of advice (summary): https://www.regulationtomorrow.com/2023/07/esma-supervisory-briefing-on-understanding-the-definition-of-advice-under-mifid-ii/
- SEC, Digital engagement practices request (2021): https://www.sec.gov/news/press-release/2021-167

---

## Decision (2026-12-07)

David chose **A now, B after Uneed**. A built the same day (uncommitted on `preview`, ships with the next end session, which has to land before Uneed ~12-11):

- `PreviewStep.tsx`: a "what happens next" list under the watchlist: the alerts sentence, "Next, add what you own" for investors, and up to 3 real earnings / dividend-cutoff dates for the picks in the next 7 days (`/api/calendar/earnings|dividends?symbols=`, the same public feeds as Home's Coming up; a failed feed shows no lines).
- `app/get-started/trial/page.tsx`: "Continue with Free" goes to `/holdings` when `settings.invests === 'yes'` (the empty holdings page offers add, CSV/PDF import, Tell Bull and broker connect). `trial_offer_skipped` now carries `to`.
- `PickStocksStep.tsx`: subline asks for a few stocks ("the more you follow, the more Home and your alerts have to tell you").

Checked on localhost (signed out, 1280 px and 375 px): AVGO + COST + AAPL with "yes" showed "Broadcom Inc. reports earnings on Wednesday" and "Costco Wholesale Corp reports earnings on Thursday" (12-09 and 12-10, matching the calendar). The trial-page link was not clicked through signed in.

Disclosed 12-07 (David): the morning email only goes to verified addresses (`lib/email/alert-email.ts`) and email signups verify at the trial offer or from the reminder a day later. `AlertsStep` now says so under the email switch, and the preview sentence ends "once your email address is confirmed".

Found while building, not fixed:
- Searching "Broadcom" in the pick step also lists BMO structured notes ("Barrier Notes ... Linked to Broadcom"), whose logos 404.

## Experience question (2026-12-07, David)

Screen 1 now asks experience instead of terminology (`ExperienceStep.tsx`, replacing `ExplainStyleStep.tsx`): "New to investing" / "I know the basics" / "Experienced", each showing how a metric will read. Saved straight to `users.experience_level` (beginner / intermediate / advanced); payloads staged before this map "Plain English" to beginner and "Market terms" to advanced (`levelFrom`, asserted in `npm run test-onboarding-trial`).

- **Simple mode is now beginner AND intermediate** (`useExperienceLevel().isSimplified = level !== 'advanced'`). Only advanced gets the full view. Bull still differs: beginner explains every term, intermediate has no prefix, advanced is dense.
- The Simple / Full toggle writes intermediate / advanced (was beginner / intermediate).
- Settings and the stock-page level banner describe the levels the new way (English only so far; `npm run i18n:translate -- --ns=settings` and `--ns=stock` re-translate just the 4 changed keys).
- **Data:** the 12 accounts that were intermediate were moved to advanced on 2026-12-07 so they keep the full view they chose (ids: 68d93467, 3c96f688, 370eac9e, 71e1b207, 19edbc44, a9ec02c8, e17878c4, fe3a49dd, cbcd3db3, 95941c7f, 3bf7cbad, fb2eb0c1). Their Bull answers now use the advanced (denser) prefix. Until this code reaches production, the old onboarding and the old toggle still write intermediate, so **right after the production deploy, re-run** `update users set experience_level = 'advanced' where experience_level = 'intermediate' and created_at < '<deploy time>'` (and check any account that switched to intermediate in Settings in between).
