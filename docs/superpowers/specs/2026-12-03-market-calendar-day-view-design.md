# Market Calendar: one day at a time

Status: approved by David on 2026-12-03. Mockup: direction A on https://claude.ai/artifact/XGbAvPKE5BggYPozwq44nA

## Why

David, 2026-12-03: "the market calender has a lot of empty space, space that i think we could utilize in a more clever way. The current calender is efficient but is very clunky, with economy reports, earnings reports and dividends in one view."

Today the Week view shows three logos a day with one unlabelled dollar figure, hides the rest behind "+19 more" and a popup, spends two of seven columns on an empty weekend, and leaves the lower 45% of a desktop window blank.

## Goals

- The selected day fills the page, with nothing hidden in a popup.
- Economic reports, earnings and dividends each have their own place.
- A beginner can read every number: it says what it is, and whether a result beat or missed expectations.
- The phone works the same way as the desktop.

**Not goals:** new data or paid calls, price moves after a report, new icons (a separate session owns those), changes to `/tools/economy`.

**Would make it a failure:** terminal-style density, always-visible walls of text, or a quiet day that is blank again.

## Approaches

- **A. One day at a time.** Pick a day, and it fills the page. Comparing two days takes a click. **David picked this one.**
- **B. What matters this week.** A briefing with no grid. Easiest to read, slower for finding one date or company.
- **C. A row for each kind.** The whole week at once, but the busiest screen, with gaps on quiet days.

## What it does

David chose the direction. The details below were proposed to him and approved with this document.

### Choosing a day
- Five day tabs, Monday to Friday. Each shows the date, its economic report and time, how many companies report (or "8 beat, 4 missed" afterwards), a few logos, and a "2 yours" tag.
- A weekend tab appears only if something is scheduled that day. On a Saturday or Sunday the page opens on the coming Monday.
- The page opens on today. The selected day is the existing `date` in the URL, so links from notifications keep working.
- A market holiday or half day says so on its tab and at the top of the day.

### The day
- **Main column, earnings.** Today and later: before the market opens, after it closes, and time not announced. Past days: one Results list. The user's own stocks come first, then the largest companies.
- Each row has logo, name, ticker and profit per share, labelled "expected", or the result with Beat, Missed or In line. A row links to the stock page. Estimated report dates stay marked as estimates.
- Ten rows per group, then "Show all 34", which expands in place.
- **Side column.** The day's economic report with its explanation and, once out, its result; then dividends, splits and IPOs. Each appears only when the day has one. Last, the next economic report that week.
- **Quiet days.** With no earnings, the side sections take the full width, so Friday's jobs report leads the page.
- **Phone.** The same tabs, then economy, earnings, and the rest in one column.

### What changes around it
- **List view goes away.** The day panel replaces it. Old `view=list` links open Week.
- **Month view stays.** Clicking a day opens that day in Week, and Back returns to the month.
- **The Earnings, Dividends, Splits and IPOs filter chips go away**, since each kind has its own section.
- **"Show: All companies" stays**, and so does the menu for choosing economic releases. That menu also decides which releases notify people, and `/tools/economy` links to it with `?pick=economic`.
- **The "Your events" row goes away.** The "yours" tags and the top of each list replace it.

## Constraints

- All data comes from the existing `useCalendarEvents` and `/api/calendar/*`. "Show all" reuses the single-day request (`per_day=200`) the popup makes today.
- Dividends are built last. The live feed mixes in foreign listings (McDonald's at $129.87), and a separate session is fixing that. The section does not ship before the fix.
- A failed load shows an error with a retry. Today the page ignores the hook's `error` and looks like an empty week.
- Green and red only for Beat and Missed, always with the word. No em or en dashes in copy. All strings translated. 44px touch targets, keyboard movement between tabs, light and dark.

## Left to the builder

Component split, exact spacing, loading placeholders. Reuse `EconomicDetailRow`, `buildDayModel`, `CompanyLogo`, `MarketDayChip` and `ControlSelect`. Delete what nothing uses afterwards (`ListCalendar`, `DayDetailDialog`, `YourWeekStrip`, the week half of `DayCell`), but keep `ECONOMIC_ICONS`, which `/tools/economy` imports. Extend `scripts/test-calendar-day-model.ts` for the earnings groups and the weekend start day. Finish with `/impeccable polish`.
