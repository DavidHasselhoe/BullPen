# Personal Year Recap Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/2026` tells a signed-in person's own year (what they opened, asked, followed and missed), and the shared picture says something about them.

**Architecture:** A pure file turns raw counts into facts, a type and a slide order. A server file reads the rows for the signed-in person. The deck draws the slides in that order. A session-only route draws the personal picture.

**Tech Stack:** Next.js 16 App Router, Supabase service client, i18next, `next/og`. No new dependency, table or paid call.

**Spec:** `docs/superpowers/specs/2026-12-23-personal-year-recap-design.md`

## Global Constraints

- `YEAR_LIVE` stays off. Nothing is committed without David: this checkout is shared, and "end session" commits.
- About 10 slides, never more than 11. Gap fillers join only while there are fewer than 8.
- No em or en dash in text a person reads. Plain words.
- Picture: never amounts, average prices, "since you bought", missed stocks or the person's name. No personal fact in a URL. `private, no-store`.
- Only 2026 counts. A failed read means "no fact", never a partial number.
- Touch only year files; other locale files belong to another session.

## Review Focus

- A person with nothing but a watchlist: still 4+ slides, a type, no zero or "1 question". (Task 1)
- Reloading a stock page: counts once. (Task 1)
- A stock they sold or bought earlier: never "never bought". (Task 1, checked in Task 5)
- A favorite that is not covered by `daily_closes` (crypto, small stocks): skipped, not blank. (Task 2)
- Signed out, or a second account in the same browser, asking for the personal picture: 404, and never the first person's. (Task 4)

---

### Task 1: Facts, type and order

**Files:** Create `lib/year/year-person.ts`. Test: `scripts/test-year-person.ts`, added to `npm run test-year-story`.

**Produces:**
- `interface Opened { ticker: string; name: string; visits: number; days: number }`
- `interface PersonFacts { firstName: string | null; opened: Opened[]; openedCount: number; bull: number; lessons: number; followed: number; owned: number; missed: { ticker; name; visits; pct } | null; find: { ticker; name; pct } | null }`. `opened` is the top 4 covered stocks, most first.
- `countVisits(rows: { ticker: string; visited_at: string }[]): { ticker: string; visits: number; days: number; first: string }[]`
- `obsession(p: PersonFacts): Opened | null` (5+ visits on 3+ days)
- `personType(p): { type: YearType; n: number; name?: string }`
- `pictureFact(p): { kind: 'bull' | 'days' | 'lessons'; n: number } | null`, never the one the type already used
- `slideOrder(available: ReadonlySet<string>, mine: boolean): string[]`

- [ ] Write tests: visits 0, 5, 9 and 25 minutes apart give 2; 3 days give `days: 3`; type rules at 19/20 days, 19/20 questions, 9/10 lessons, 14/15 opened, 9/10 followed, then Owner, then Scout; watchlist-only order is `intro, guess, best, comeback, hardest, market, favorite, type, share` cut to 8; a full person gets 10 with no fillers; a stranger's deck keeps today's order.
- [ ] Run, see it fail, implement, run `npm run test-year-story`, see it pass.

### Task 2: Read the person's year

**Files:** Create `lib/year/year-person-data.ts`. Modify `lib/year/my-year.ts`, `lib/year/year-story.ts` (`MyYear` gains `person: PersonFacts`).

**Produces:** `getPersonFacts(userId: string, year: { end: string; moves: Map<string, number> }, owned: number): Promise<PersonFacts>`

- [ ] Read visits (paged, `id` tiebreaker), saved chats (`role: 'user'` messages), finished lessons, watchlist, first name, and every symbol in holdings, purchases and sales.
- [ ] Missed: owns stocks; opened 3+ times or followed; never owned; first seen 30+ days before `end`; up 20%+. Find: owns none; followed 14+ days; up 5%+. Price at the first stored close on or after that day.
- [ ] Compare with SQL for David's account: Micron 159 visits on 89 days, 167 questions.

### Task 3: The slides

**Files:** Modify `components/year/YearDeck.tsx`, `lib/i18n/locales/*/year.json` (all eight).

- [ ] Each slide goes in a map by key: `intro, openGuess, opened, guess, best, comeback, hardest, market, favorite, bought, missed, find, bull, type, share`. `slideOrder` picks and sorts.
- [ ] A best stock that is also the obsession says "It was also your best".
- [ ] The last slide's small print adds the April 12 and July 17 start dates when those counts are shown.
- [ ] Lint and typecheck the touched files.

### Task 4: The personal picture

**Files:** Create `lib/render/year-card.tsx` (`Tall`, `PersonTall`, `loadLogos`, moved out of the route) and `app/api/og/year/me/route.tsx`. Modify `app/api/og/year/[picks]/route.tsx`, `YearDeck.tsx` (`Share`).

- [ ] `GET /api/og/year/me`: session only, 404 signed out, 1080 x 1920, `private, no-store`, same rate limit as the other.
- [ ] Shows type, reason, most opened stock (else best stock) with its year, and `pictureFact`. The Owner and The Scout without an obsession keep the companies picture.
- [ ] Share sends this picture with the companies-only link.

### Task 5: Check three real shapes

- [ ] Signed-in browser run on the account David is signed in to; the other shapes through a check of facts and order against real rows, read only.
- [ ] Phone size (375 x 667 and 812): no slide scrolls, except the last may.
- [ ] Every shown number matches SQL. No console errors. `npm run test-no-sold-as-owned` passes.
