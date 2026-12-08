# Holdings AI insights: a living layer on the Holdings page

_Brainstormed with David on 2026-12-08. Status: direction chosen (approach C) and open questions answered; not built. No app code was written for this document._

## Why

David's words: the cost of AI insights for users' holdings, "a 'why today' for the portfolio, or some sort of insight for each user, making their portfolio feel more 'alive' instead of just a table of stocks. It needs to bring them value, something they don't get on their own brokerage, dynamic, fun and stupidly easy."

And, once the five ideas below were on the table: "it should never be the same thing, it has to feel like something new that the user learns, something that summarizes for them and makes them go 'wow i didn't know that' or 'that makes sense'. I want their holdings page to feel alive, that's what differentiates us from other holdings apps/trackers."

Who it is for (David's call): **the thing that makes Pro worth paying for, shown to free users sometimes** so they know it exists and see the value. A bit of both.

## Goals, non-goals, anti-goals

**Goals**
- Every visit to Holdings teaches the user one thing about *their own* money they did not know, or explains something they saw.
- Never the same thing twice (rule below).
- Every number shown is real and fetched by us. The model words facts, it never supplies them.
- Cheap enough per user that cost never decides whether a user gets it.

**Non-goals**
- Not a news digest (Finnhub cannot be displayed; TwelveData news is pending, see `project_twelvedata_news_endpoint`).
- Not Home. Home already shows "your movers" with inline Why Today (`components/dashboard/PortfolioHero.tsx`), and the learning-path session is planning Home's onboarding card. This lives on Holdings.
- Not a replacement for the risk analysis, which stays an on-demand deep look.

**Anti-goals (would be a failure even if it worked)**
- A sentence on every row every day: a table with sentences, the thing David wants to escape.
- Repeating itself within a week, or faking novelty on a quiet day.
- Telling anyone what to do with their money (see Legal).
- A number the model made up (`feedback-never-ship-synthetic-numbers`).
- Model-written text cut off with "…" (CLAUDE.md "Never cut off generated text": use `<ClampedText>`).

## What exists today (grounding, checked 2026-12-08)

| Piece | What it does | Cost (measured, `ai_usage`, last 30 days) |
|---|---|---|
| Why Today (`lib/ai/why-today.ts`) | One explanation per stock per session per language, Redis-cached and shared by every user. Sonnet 5.5 + web search (max 2). Shown for moves ≥ 2%. Free 2 generations/day, Pro 20; cache hits free. | 353 calls, $15.34, **$0.043 avg** |
| Close recap push (`createPortfolioRecapNotification`, `lib/ai/recap-why.ts`) | Pro close recap carries the top mover's Why; bounded to 20 stocks a run. | inside Why Today |
| Home portfolio hero | Your biggest movers with their Why inline. | inside Why Today |
| Daily Brief | One shared brief for all Pro, on purpose. | 29 calls, $1.52 |
| Weekly Pick | Opus pipeline, ~$3/run. | $12.02 |
| Risk analysis (`components/holdings/risk-analysis/`) | On demand, Sonnet. Has a "Recommendations" list (legal grey area, see Open questions). | 2 calls, $0.05 |
| Health Score history, `daily_closes`, `congress_trades`, `institutional_holdings` | Data the fact engine can read for free. `daily_closes` covers 535 tickers from 2025-12-30 (15 of the 16 held tickers). `health_score_history` from 2026-07-09. | 0 |

All AI spend in the last 30 days: about $32.

**Real usage:** 36 accounts, 4 signups in 30 days, 3 signed in during the last 7 days, 8 with open holdings (4.3 positions on average, p90 about 7), 16 distinct held tickers. Cost is therefore modelled at 50, 500 and 5,000 active users, not today's numbers.

**Prices** (claude-api skill, cached 2026-11-03, per million tokens): Haiku 5.5 $0.10 in / $0.50 out; Sonnet 5.5 $2 / $10; Opus 5.5 $4 / $20. Batch API is 50% off. Web search $10 per 1,000. Pro is $12/month or $108/year.

## Ideas considered

Fourteen were generated. Five were kept, and David liked all five. They became one system rather than five features.

Kept:
1. **Your portfolio's Why Today.** "You're down 1.2%, almost all from NVDA (−4%, export-rule news). Your other 4 barely moved." Attribution is arithmetic; the reason is the cached per-stock Why.
2. **Since you last looked.** What is new, old and changed since the last visit: earnings landed, dividend paid, Health Score moved, a member of Congress traded your stock.
3. **Living rows.** A row gets one line only when something happened to that stock.
4. **Calm context on a red day.** "MU has fallen 5%+ in a day 14 times in 5 years. A month later it was higher in 9 of them." History, not advice.
5. **Your week as a story.** Sunday, Pro. "This week you were a chip fund in disguise."

Cut, with the reason:
- **You vs the S&P 500**, **milestones** (one year held, doubled): good, but no AI needed. They become fact types below, worded by template.
- **News digest for your stocks:** blocked until TwelveData news replaces Finnhub.
- **A daily sentence on every row:** the anti-goal.
- **One free-form daily AI note per portfolio:** this is approach A below.
- **A personalised Daily Brief:** one shared brief is intentional (`project_daily_brief_personalization_deferred`).
- **Analyst rating changes, insider buys:** `/insider_transactions` is 200 TwelveData credits per symbol, too expensive for a fan-out over every held stock.
- **Portfolio-builder style "what to add":** advice. Out.

## Approaches

**A. One AI call per portfolio per day, writing freely.** Simplest to start. It repeats itself within a week, can invent numbers, and cannot promise novelty. Fails David's two hardest rules.

**B. Fact engine → picker → writer.** Plain code computes candidate insights from data we already hold. Each candidate carries its real numbers and a stable key. A picker chooses the most surprising candidate this user has not seen. A cheap model only puts it into words, with a template as fallback. Novelty is guaranteed by stored keys, numbers are always ours, and cost is about a cent per user per month. The catch: variety is only as wide as the fact types we write.

**C. B, plus a Sunday story** written more freely by Sonnet from that week's facts, run through the Batch API.

**Chosen: C** (David, 2026-12-08). B gives daily novelty with real numbers. The Sunday story adds the fun, shareable voice that a template cannot.

## The design

### The novelty rule

Proposed in the conversation, not corrected by David:
- **A given fact is never shown to the same user twice.** A fact is identified by its key (for example `twin_bet:AMD+NVDA`, `earnings_streak:NVDA:2026-Q3`).
- **The same type never leads two days in a row.**
- **A quiet day says so.** "Nothing new about your stocks today. Next up: NVDA reports Wednesday." Novelty is never faked by re-wording an old fact.

A fact may come back only when its numbers materially change, which gives it a new key (the twin-bet correlation falls apart, a new earnings quarter extends the streak).

### Fact types, v1

Each type is a pure function: holdings plus cached data in, zero or more candidates out (`{ type, key, symbols, numbers, surprise }`). Each has a template sentence. All the data is already stored or cached; the TwelveData column says what, if anything, it adds.

| Type | Example | Data | TwelveData |
|---|---|---|---|
| `day_attribution` | "Almost all of today's −1.2% came from NVDA." + its cached Why | quotes, weights, Why Today cache | none new (batch quotes already fetched) |
| `twin_bet` | "NVDA and AMD moved the same way on 85% of days this year. You own the same bet twice." | `daily_closes` (1 year) | 0 |
| `hidden_concentration` | "62% of your money is in one sector: semiconductors." | holdings + sector | 0 |
| `earnings_soon` | "NVDA reports Wednesday. After its last 4 reports it moved 7% on average the next day." | earnings calendar + `daily_closes` | via `calendar-days.ts`, cached |
| `earnings_streak` | "NVDA has beaten estimates 8 quarters in a row." | earnings history (cached for the EPS dot chart) | cached |
| `red_day_context` | "MU fell 5%+ in a day 14 times in 5 years; a month later it was higher in 9." | 5-year daily candles | `/time_series` 1 credit per symbol, cached 30 days |
| `dividend_income` | "Your stocks will pay you about $212 this year. Next: AAPL, $9.60 on Feb 13." | dividends (DividendIncomeCard data) | cached |
| `congress_trade` | "A member of Congress bought MU on Dec 2." | `congress_trades` (disclosure in last 14 days) | 0 |
| `fund_moved` | "Berkshire added to your AAPL last quarter." | `institutional_holdings` | 0 |
| `health_change` | "MU's Health Score went from C to B since you bought it." | `health_score_history` | 0 |
| `milestone` | "You've held AAPL a year today. Up 31% since you bought." | holdings + `daily_closes` | 0 |
| `vs_index` | "This month your stocks are up 4.1%, the S&P 500 1.8%." | holdings + SPY close | 0 |
| `biggest_winner` | "Your biggest gain so far: NVDA, +$1,240 since you bought." | holdings + quotes | 0 |

That is 13 types. With 4 or 5 holdings this gives several weeks of fresh facts, and the event-driven types (`earnings_soon`, `congress_trade`, `fund_moved`, `red_day_context`, `day_attribution`) keep refilling the pool.

### The picker

Score = a static surprise weight per type × personal dollar impact × recency. Then filter out seen keys and yesterday's type. Event types jump the queue on their day: `red_day_context` when a holding falls 5% or more, `day_attribution` when the portfolio moves 1% or more. Pure function, with one self-check that fails if a seen key comes back or a type repeats.

### The writer

- **Daily: Haiku 5.5.** Input: the chosen fact's JSON (numbers, names, dates) plus a short style guide. Output, through structured outputs: a headline (one line), a body (at most 2 sentences), and an optional follow-up question for an "Ask Bull" chip.
- **Two checks before anything is shown:**
  1. Every number in the output must appear in the input.
  2. An advice-word lint rejects imperatives such as should, consider, buy, sell, trim, rebalance, add more.
  If either fails, the template sentence is shown instead. The user always sees something true.
- Logged with `logAiCall`, feature `holdings_insight`.
- Generated lazily on the first Holdings open of the day and stored, so a user who never opens Holdings costs nothing.
- **Sunday story: Sonnet 5.5 through the Batch API.** It runs Saturday night for Pro users who opened Holdings that week. Input is that week's shown facts plus the week's portfolio move. Output is 4 to 6 short sentences in Bull's voice, with the same two checks. Shown as a card on Holdings from Sunday morning.

### Where the user sees it

- **Top of Holdings: "Today on your stocks."** One insight card. Pro can tap "Another one" for up to 2 more that day. Rendered with `<ClampedText>`, never cut off.
- **"Since you last looked" strip** under it: a short list of events since the previous visit (new / changed), plain code, no AI. It covers David's "show what is new, old and changed" rule (`feedback-stupidly-easy-to-understand`).
- **Living rows:** a one-line note under a row only while a fact about that stock is live (a Why on a big move, "Reports Wed", "Berkshire added"). Quiet rows stay quiet.
- **Sunday story card** on Holdings, replacing the daily card on Sundays, plus a Monday push for Pro (no email).

The exact look is for the build phase, with `/impeccable` and DESIGN.md. It is not decided here.

### Free vs Pro (my proposal, from David's "a bit of both")

| | Free | Pro |
|---|---|---|
| Since you last looked | yes | yes |
| Living rows | the badge (for example "Reports Wed") | the badge and the line |
| Daily insight | in full **one day a week**: the first visit after a high-surprise fact (a red day, a twin bet, a Congress trade). Other days show the headline type ("A surprise about two of your stocks") with "Pro sees a new one every day" | every day, up to 3 |
| Sunday story | the first one, then one a month | every week |

Free sampling reuses the free-peek pattern (`lib/billing/free-peek.ts`: a $0 `ai_usage` row marks the redemption, no new column). Following CLAUDE.md, the gate lives in one function shared by the API route and the client hook.

### Legal fit

Describe and explain, never recommend:
- "You own the same bet twice" states a fact. "Consider selling one" is advice and is never written.
- The advice-word lint enforces this in code, not just in the prompt.
- Historical base rates (`red_day_context`) are stated as history with the sample size, never as a prediction.
- `docs/agent/legal-compliance.md` has no rule on investment advice yet. The existing risk-analysis "Recommendations" list is the closer call (see Open questions).

## Cost model

Measured where we can, estimated where we must. Estimates are marked.

**Per call**
- Daily insight, Haiku 5.5. Estimate: 1,500 input tokens, 120 output. 1,500 × $0.10/M + 120 × $0.50/M = **$0.0002**.
- Sunday story, Sonnet 5.5 via Batch. Estimate: 4,000 input, 450 output. (4,000 × $2 + 450 × $10)/M = $0.0125, halved = **$0.006**.
- Why Today for a held stock that moved. Measured: **$0.043**, shared per stock per day, so it is paid once whatever the number of holders.
- `red_day_context` history: 1 TwelveData credit per symbol per 30 days. Negligible.

**Per active user per month**
- Pro: up to 3 insights × 20 visit days × $0.0002 = $0.012, plus 4.3 stories × $0.006 = $0.026. **About 4 cents.**
- Free (sampled): about 4 insights plus 1 story. **Under 1 cent.**

**Shared Why Today for living rows.** This is the real cost driver, and it does not scale with users. It scales with distinct held tickers that move 2% or more. Upper bound, assuming 15% of held tickers move 2%+ on a given day, 21 trading days, and none already explained by Home (many will be):

| Active users | Distinct held tickers (estimate) | Why Today generations/day | Shared Why Today/month | Per-user insights + stories (all Pro, worst case) | **Total/month, worst case** |
|---|---|---|---|---|---|
| 50 | 80 | 12 | $11 | $2 | **~$13** |
| 500 | 400 | 60 | $54 | $20 | **~$74** |
| 5,000 | 1,500 | 225 | $203 | $200 | **~$400** |

**Against revenue:** at 5,000 users with 10% on Pro, that is 500 × $12 = $6,000 a month, and this costs at most about 7% of it. Per Pro user it is about 4 cents against $12 (0.3%), before the shared Why. Cost does not limit this feature; repetition and wrong numbers are the risks.

Side note: `lib/billing/pricing.ts` lists Sonnet 5.5 cache reads at $0.20/M, while the skill's current table says $0.10/M. The admin cost dashboard slightly overstates cached Sonnet calls. A one-line fix, separate from this work.

## Build steps

The order lets each phase ship and be measured on its own. AI comes after the facts have proven themselves.

1. **Fact engine + picker + templates + the Free/Pro gate, no AI.** Fact types as pure functions with self-checks. Migration: a `holding_insights` table (`user_id`, `key`, `type`, `shown_at`, `numbers jsonb`) as both the seen store and the day's card. The gate ships in this phase, not later, so free users never have something taken away. "Today on your stocks" card on Holdings showing template text. PostHog: `holdings_insight_viewed {type}`, `holdings_insight_next`, `holdings_insight_ask_bull`. Runs at $0 and tests whether the facts themselves surprise anyone.
2. **Since you last looked strip.** Needs a last-Holdings-visit time per user (the newest `shown_at` works).
3. **Living rows.** Row notes from live facts; Why Today only through the existing shared cache and gate.
4. **Haiku writer** with the number check, the advice lint and template fallback; `holdings_insight` in `ai_usage`.
5. **Sunday story.** Saturday-night batch job (a cron route listed in `docs/agent/scheduled-work.md`; run `npm run test-cron-coverage`), the Sunday card, and the Monday push for Pro.
6. **`/impeccable polish`** on Holdings before it ships (`feedback-polish-at-the-end`).

**What success looks like:** among users with holdings, the share who open Holdings on a second day. Also `holdings_insight_next` taps (people want more) and upgrades started from the insight gate. With 8 accounts holding stocks, none of these can decide anything for months, so the phases run as one continuous build (builder-check call), not go/no-go gates. The early signal is David's own reaction on his portfolio and the QA account.

### Calls made after the builder check (marked so David can check them)

- **Gate in phase 1**, not phase 5: shipping the full card to everyone and then gating it would take something away from free users.
- **Language:** the stored row keeps the fact's numbers, not rendered text. Templates are i18n strings rendered at view time in the user's language. Model text is generated in the user's language and cached per language, the same way Why Today is. The number check compares digits with locale separators stripped.
- **Legal:** templates describe, they never judge ("Your biggest gain so far", not "Your best decision"). Phase 1 adds a short "no personal advice" section to `docs/agent/legal-compliance.md`: what the lint bans, and that base rates are history with a sample size. The card carries the existing "Not investment advice" footnote style used elsewhere, if there is one, rather than new copy.

## Decided with David (after the builder check)

1. **Sunday story delivery:** a card on Holdings plus a Monday push for Pro, through the existing push plumbing (as the close recap does). **No email**, which keeps `sendEmail`, CAN-SPAM footers and unsubscribe paths out of scope.
2. **Free sampling** (David asked for my call): one full insight a week, timed to the user's most surprising fact that week; the first Sunday story, then one a month. A taste of the best fact sells Pro; six missed days are felt. If upgrades from the gate stay at zero after a month of real traffic, loosen it: it is one number in the shared gate function.
3. **A portfolio with nothing new today gets an honest card:** "Quiet day. Next up: NVDA reports Wednesday." No dependency on the learning-path plan.

## Still open (separate from this build)

- **Risk analysis "Recommendations"** (`components/holdings/risk-analysis/Recommendations.tsx`) is the existing feature closest to personal advice. Worth its own look.
- `lib/billing/pricing.ts` Sonnet 5.5 cache-read rate ($0.20 vs the skill's $0.10).

## Left to the builder

The card's visual design (via `/impeccable` and DESIGN.md), the exact surprise weights, the prompt wording, and the exact thresholds (twin-bet correlation, concentration percentage) as long as each is a named constant with a comment saying why.
