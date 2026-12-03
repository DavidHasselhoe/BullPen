# Market Calendar Day View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Week view of `/tools/calendar` shows one selected day across the whole page, with earnings, economic reports, dividends, splits and IPOs each in their own place.

**Architecture:** The rules (which day opens, which tabs show, how earnings are grouped, beat or missed) go in one pure file with script tests. Two new components, the day tabs and the day panel, render them inside the existing `CalendarClientPage`. The data hook and API routes stay as they are, except that the hook also reports economic load errors and gains a retry.

**Tech Stack:** Next.js 16, React 19, TypeScript, Tailwind 4, Radix Tabs (`components/ui/tabs.tsx`), TanStack Query, react-i18next. Tests are `tsx` scripts.

**Spec:** `docs/superpowers/specs/2026-12-03-market-calendar-day-view-design.md`. Mockup: direction A on https://claude.ai/artifact/XGbAvPKE5BggYPozwq44nA

## Global Constraints

- `C:/bullpen` is shared with other sessions, on branch `preview`. Never commit, stash, reset or switch branches: David's "end session" does the commit. This replaces the commit steps of the execution skills, and a reviewer reads the working-tree diff of the files listed in each task.
- Do not edit `package.json`, `lib/market-data/calendar-days.ts` or `lib/twelvedata/twelvedata-client.ts`. Another session is changing them.
- No paid API calls without asking David. That includes `npm run i18n:translate`: write the translations by hand.
- Green and red only for Beat and Missed, always with the word. No em or en dashes in copy. 44px touch targets. Light and dark.
- Lucide icons stay as they are. No `setState` in effects (lint fails on it).
- Before UI code, read `.agents/skills/ui-ux-pro-max/SKILL.md`, `PRODUCT.md` and `DESIGN.md`.

## Review Focus

1. Someone who once switched the Earnings chip off has that saved. With the chips gone they must still see earnings. (Task 3)
2. On a day with more than 60 reports, the first request leaves out the smaller companies. The user's own small stock must still appear. (Tasks 1 and 2)
3. $1.234 against an expected $1.23 shows as two equal amounts, so it must read In line, not Beat. (Task 1)
4. A link to a Saturday with nothing scheduled must still show a selected tab. (Task 1)
5. A company with no published result on a past day is not a miss, and must not read as still upcoming. (Tasks 1 and 2)

---

### Task 1: Day rules

**Files:**
- Create: `components/tools/calendar/day-view.ts`
- Test: `scripts/test-calendar-day-model.ts` (append inside `main()`, using `node:assert/strict`)

**Interfaces:**
- Consumes: `DayModel`, `UnifiedEvent`, `EarningsItem` from `./types`; `dayHasEvents` from `./day-model`; `EconomicEvent`.
- Produces:

```ts
export function startDay(today: string): string
export function tabDays(week: DayModel[], selected: string): DayModel[]
export function withFullDay(events: UnifiedEvent[], date: string, full: UnifiedEvent[]): UnifiedEvent[]
export type EpsVerdict = 'beat' | 'missed' | 'inline'
export function epsVerdict(e: Pick<EarningsItem, 'eps_actual' | 'eps_estimate'>): EpsVerdict | null
export interface EarningsGroup { key: 'results' | 'before' | 'after' | 'unknown'; events: UnifiedEvent[] }
export function earningsGroups(day: DayModel, isPast: boolean): EarningsGroup[]
export function earningsSummary(day: DayModel, isPast: boolean): { total: number; beat: number; missed: number }
export function nextRelease(economic: EconomicEvent[], selected: string, now: Date): EconomicEvent | null
```

- [ ] **Step 1: Write the failing tests**

```ts
const rep = (symbol: string, raw: object, marketCap = 1) =>
  ev({ symbol, date: '2026-08-04', type: 'earnings', marketCap, raw: raw as never });
const model = (events: UnifiedEvent[], mine: string[] = [], totals?: Record<string, { earnings: number }>) =>
  buildDayModel(events, weekDates, new Set(mine), allTypes, 3, totals);
const tuesday = (...args: Parameters<typeof model>) => model(...args)[1];

// Weekends open on the coming Monday.
assert.equal(startDay('2026-12-03'), '2026-12-03');
assert.equal(startDay('2026-12-05'), '2026-12-07');
assert.equal(startDay('2026-12-06'), '2026-12-07');

// Monday to Friday, plus a weekend day only when it has events or is the one selected.
assert.equal(tabDays(model([]), '2026-08-04').length, 5);
assert.equal(tabDays(model([]), '2026-08-08').length, 6);
assert.equal(tabDays(model([ev({ symbol: 'X', date: '2026-08-09', type: 'splits' })]), '2026-08-04').length, 6);

// Compared as displayed, in cents.
assert.equal(epsVerdict({ eps_actual: 1.234, eps_estimate: 1.23 }), 'inline');
assert.equal(epsVerdict({ eps_actual: 1.25, eps_estimate: 1.23 }), 'beat');
assert.equal(epsVerdict({ eps_actual: -0.2, eps_estimate: -0.1 }), 'missed');
assert.equal(epsVerdict({ eps_actual: null, eps_estimate: 1 }), null);

// Upcoming: by time, empty groups left out, the user's stocks first. Past: one list.
const reports = [rep('BIG', { time: 'BMO' }, 9), rep('MINE', { time: 'BMO' }, 2), rep('LATE', { time: 'After Hours' }), rep('TBA', { time: '' })];
const shape = (past: boolean) => earningsGroups(tuesday(reports, ['MINE']), past).map((g) => [g.key, g.events.map((e) => e.symbol)]);
assert.deepEqual(shape(false), [['before', ['MINE', 'BIG']], ['after', ['LATE']], ['unknown', ['TBA']]]);
assert.deepEqual(shape(true), [['results', ['MINE', 'BIG', 'LATE', 'TBA']]]);

// A missing result is neither a beat nor a miss, and upcoming days only count companies.
const results = [rep('A', { eps_actual: 2, eps_estimate: 1 }), rep('B', { eps_actual: 1, eps_estimate: 2 }), rep('C', { eps_actual: null, eps_estimate: 1 })];
assert.deepEqual(earningsSummary(tuesday(results), true), { total: 3, beat: 1, missed: 1 });
assert.deepEqual(earningsSummary(tuesday(results), false), { total: 3, beat: 0, missed: 0 });
// Only part of a busy day has loaded, so a beat count would be wrong.
assert.deepEqual(earningsSummary(tuesday(results, [], { '2026-08-04': { earnings: 90 } }), true), { total: 90, beat: 0, missed: 0 });

// The full day replaces that day's rows, which brings in a small stock the first request left out.
const merged = withFullDay([rep('BIG', {}), ev({ symbol: 'WED', date: '2026-08-05', type: 'earnings' })], '2026-08-04', [rep('BIG', {}), rep('TINY', {})]);
assert.deepEqual(merged.map((e) => e.symbol).sort(), ['BIG', 'TINY', 'WED']);
// Nothing loaded yet: keep what is there.
assert.equal(withFullDay(merged, '2026-08-04', []), merged);

// Later than the selected day and not released yet.
const release = (date: string) => ({ date, release_at: `${date}T12:30:00Z` }) as never;
const releases = [release('2026-08-04'), release('2026-08-05'), release('2026-08-07')];
assert.equal(nextRelease(releases, '2026-08-03', new Date('2026-08-06T00:00:00Z'))?.date, '2026-08-07');
assert.equal(nextRelease(releases, '2026-08-07', new Date('2026-08-06T00:00:00Z')), null);
```

- [ ] **Step 2:** Run `npm run test-calendar-day-model`. Expected: it fails because `day-view` does not exist.
- [ ] **Step 3: Implement `day-view.ts`** to the signatures above. `BMO` and any `time` starting with "pre" mean before; `AMC` and any starting with "after" mean after, ignoring case.
- [ ] **Step 4:** Run `npm run test-calendar-day-model`. Expected: every check passes, old ones included.

### Task 2: The day fills the Week view

**Files:**
- Create: `components/tools/calendar/DayTabs.tsx`, `components/tools/calendar/DayPanel.tsx`
- Modify: `app/tools/calendar/CalendarClientPage.tsx`, `components/tools/calendar/useCalendarEvents.ts`, `components/tools/calendar/EventRows.tsx`, `lib/i18n/locales/{en,es,fr,de,ja,zh,no,qa}/tools.json`

**Interfaces:**
- Consumes: everything Task 1 produces.
- Produces:

```ts
// DayTabs renders the Radix TabsList and triggers; the page owns the surrounding <Tabs value={selected}>.
DayTabs(props: { days: DayModel[]; today: string })
DayPanel(props: { day: DayModel; today: string; next: EconomicEvent | null; isPartial: boolean })
// useCalendarEvents: `error` now includes the economic query, and the result gains:
retry: () => void   // refetches only the queries that failed
```

- [ ] **Step 1: Add the strings** to all eight locale files. Write real translations for six of them, and the pseudo form for `qa` by hand, since `i18n:pseudo` rewrites files other sessions have changed. Reuse existing keys where the English matches. New English copy:

| Where | Text |
|---|---|
| Tab | "{{count}} yours", "{{count}} company reports" / "{{count}} companies report", "{{beat}} beat, {{missed}} missed", "No earnings", "No economic report" |
| Groups | "Before the market opens", "After the market closes", "Time not announced", "Results", with "Profit per share" beside the heading |
| Rows | "expected", "{{amount}} expected", "Beat", "Missed", "In line", "No result yet", "No forecast" |
| Panel | "Show all {{count}}", "Next: {{name}}", "Nothing scheduled on {{date}}." |
| Error | "Some of the calendar didn't load.", "Try again" |

- [ ] **Step 2: Build `DayTabs`** with the layout of mockup A: date and "Today", "yours" tag, economic report and time (`fmtReleaseTimeForViewer`), earnings summary, up to six logos. With several economic reports, show the first by `ECONOMIC_KIND_ORDER` and "+1". `MarketDayChip` marks a holiday or half day. On a phone the tab keeps the date and the count ("2 yours", otherwise the number of companies).
- [ ] **Step 3: Build `DayPanel`.** Full date and market note on top. Earnings groups on the left, ten rows each, then "Show all N" in place. On the right, in order: `EconomicDetailRow` for each report, splits, IPOs, next report. Skip empty sections. With no earnings, the right side takes the full width. On a phone: economy, earnings, the rest.
  - An earnings row is one link to the stock page: logo, name, ticker, "Estimated" mark, amount, verdict. A past row with no result reads "No result yet".
  - Splits and IPOs reuse `DetailEventRow`. Make its green and red status and amount colours neutral.
  - "Nothing scheduled" appears only when the day is empty and `isPartial` is false.
- [ ] **Step 4: Wire the page.**
  - In Week view the selected day is `date` from the URL, or `startDay(today)` without one. Previous and next week land on that week's Monday. "Today" goes to `startDay(today)`.
  - Change the URL with `window.history.replaceState` instead of `router.replace`, so a tab switches without waiting for the server (`node_modules/next/dist/docs/01-app/01-getting-started/04-linking-and-navigating.md`).
  - When `dayTotals` for the selected day is higher than the rows received, fetch that day with `useCalendarEvents(day, day, { perDay: 200, enabled })` and, once it has loaded without an error, pass it through `withFullDay` before the scope filter.
  - Until Task 4, the Week model uses a `WEEK_TYPES` set of earnings, splits and IPOs, so hidden dividends never count as "yours".
  - A failed load shows a `role="alert"` message with "Try again", above whatever did load. The "no confirmed earnings" notice stays hidden while there is an error.
- [ ] **Step 5: Check it in the browser** at desktop and 375px, light and dark: today, a past day, Friday Dec 4 (no earnings), Thanksgiving week, and `?date=2026-12-05`. Arrow keys move between tabs. Block `/api/calendar/earnings` and confirm the error and the retry. The console is clean.

### Task 3: Remove what the day view replaces

**Files:**
- Modify: `CalendarClientPage.tsx`, `CalendarControls.tsx`, `MonthCalendarGrid.tsx`, `DayCell.tsx`, `lib/market-data/calendar-prefs.ts`, `scripts/test-calendar-day-model.ts`
- Rename: `TypeFilterChips.tsx` to `EconomicReleasesMenu.tsx`, keeping only the menu
- Delete: `ListCalendar.tsx`, `DayDetailDialog.tsx`, `YourWeekStrip.tsx`, `CalendarGrid.tsx` (move `WeekdayHeader` into `MonthCalendarGrid.tsx` first)

**Interfaces:**
- Produces: `CalendarView = 'week' | 'month'`; `CalendarPrefs` without `types`; `EconomicReleasesMenu(props: { kinds: EconomicKind[]; onChange: (kinds: EconomicKind[]) => void; defaultOpen: boolean })`.

- [ ] **Step 1: Write the failing test.** A saved "earnings off" is dropped, and the economic picks survive:

```ts
const saved = parseCalendarPrefs({ types: ['dividends'], scope: 'mine', economicKinds: ['jobs'] });
assert.deepEqual(saved, { scope: 'mine', economicKinds: ['jobs'] });
```

- [ ] **Step 2:** Run `npm run test-calendar-day-model`. Expected: it fails on the extra `types`.
- [ ] **Step 3: Remove** `types` from the prefs, the four filter chips, the "Your events" row, List view and the popup. Month view always shows every kind. `view=list` falls back to Week.
- [ ] **Step 4: Month day click** uses `window.history.pushState` to `view=week&date=<day>`, so Back returns to the month.
- [ ] **Step 5: Delete dead code:** the files above, the week half of `DayCell`, the earnings branch of `DetailEventRow`, and any `calendar*` string no file uses, in all eight locales. Keep `ECONOMIC_ICONS`.
- [ ] **Step 6:** Run `npm run test-calendar-day-model`, `npm run lint` and `npm run typecheck-ratchet`. Expected: all pass, with no type errors in touched files.
- [ ] **Step 7: Check in the browser:** Month, click a day, Back. `?view=list`. `?pick=economic` from `/tools/economy` opens the menu, and changing a pick survives a reload. A notification link with `?view=week&date=...` opens that day.

### Task 4: Dividends

**Starts only when** the "Fix wrong dividend amounts in the Market Calendar" session has reported its fix done, `npm run test-us-dividends` passes, and Dec 1 on the local calendar no longer shows McDonald's at $129.87. Otherwise leave this task unbuilt and tell David.

**Files:**
- Modify: `DayPanel.tsx`, `CalendarClientPage.tsx`, the eight `tools.json` files

- [ ] **Step 1:** Add dividends to `WEEK_TYPES`, then a section between the economic report and splits. Heading "Dividend cutoff", text "Buying on this day or later is too late for the next payment.", `DetailEventRow` rows, ten and then "Show all N".
- [ ] **Step 2:** Check Friday Dec 4 in the browser: the amounts are plausible quarterly payments, and the section sits beside the jobs report.

### Task 5: Finish

- [ ] **Step 1:** Run `/impeccable polish app/tools/calendar` and apply its fixes.
- [ ] **Step 2:** Run `npm run test-calendar-day-model`, `npm run test-no-truncated-text`, `npm run lint` and `npm run typecheck-ratchet`. Expected: all pass.
- [ ] **Step 3:** Compare the page with the mockup at desktop and 375px, and send David a screenshot of each.
