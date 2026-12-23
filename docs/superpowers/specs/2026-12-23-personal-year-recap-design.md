# "Your 2026" about the person, not only their stocks

Design for David's approval, 2026-12-23. Builds on `docs/superpowers/plans/2026-12-04-your-2026-in-stocks.md`.

## Why

David: "it has to be THEIR wrapped, not just a general one, it must feel like it's about the user." Today every slide is about companies. Two people with the same stocks get the same recap.

## Goals

- The story leads with what the person did: what they opened, asked, followed and missed.
- About 10 slides, never more than 11.
- It feels personal for someone with only a watchlist too: 17 of the 38 accounts that are not David's or the test one have a watchlist, 5 own stocks.
- The picture people share says something about them.

## Not goals

- No AI-written text. It costs money per person and can get a fact wrong.
- No comparison with other BullPen users ("top 5%"). There are too few accounts for that to be honest.
- No new tracking or tables. Only what is stored already.
- The signed-out picker and the shared `/2026/<picks>` pages stay as they are.

## What would make it a failure

- A sad number: "You asked Bull 1 question."
- A wrong number, or "all year" about something counted only since April or July.
- A missed stock that feels like a telling-off.
- Something private in the shared picture.

## Approaches

1. **You lead (David picked this, 2026-12-23).** The person is the story; general slides only fill gaps. More work: the order differs per person.
2. Add personal slides before the last one. Faster, but 13 to 14 slides and still a general opening.
3. AI writes each recap. Dropped, see "Not goals".

## The slides, in order

A slide is left out when its rule is not met.

| # | Slide | Shown when |
|---|---|---|
| 1 | "David, this was your 2026" (first name, or "This was your 2026") | always |
| 2 | Guess: "Which stock did you open the most?" | slide 3 shows, and 3+ stocks were opened |
| 3 | "Micron. You opened it N times, on 89 different days." | opened 5+ times on 3+ days |
| 4 | Best year. If it is also slide 3's stock: "It was also your best" | always |
| 5 | Hardest year | as today |
| 6 | Your stocks since you bought them | as today |
| 7a | "The one that got away" (people who own stocks) | see below |
| 7b | "Your best find": the stock that rose most since they followed it (people who own none) | up 5% or more, followed 14+ days |
| 8 | "You asked Bull N questions" | 10 or more |
| 9 | "You're a Checker" and the reason | always |
| 10 | Share | always |

**Gap fillers**, added in this order while there are fewer than 8 slides: today's guess ("Which one had the best year?", only without slide 2), biggest comeback, how many beat the market, favorite kind of company.

**The one that got away:** opened 3+ times or put on the watchlist, never owned (no holding, purchase or sale, sold ones included), first seen 30+ days ago, up 20% or more since then. The biggest rise wins. Tone is light: "Moderna. You looked 9 times and never bought it. It is up 87% since your first look." No amounts, no "you would have made".

**Types.** The first match wins, and the slide always gives the reason:

| Type | Rule | Reason line |
|---|---|---|
| The Checker | one stock opened on 20+ days | "You opened Micron on 89 different days." |
| The Asker | 20+ Bull questions | "You asked Bull 64 questions." |
| The Learner | 10+ Academy lessons | "You finished 13 lessons." |
| The Explorer | 15+ different stocks opened | "You looked at 32 different stocks." |
| The Collector | 10+ stocks followed | "You follow 12 stocks." |
| The Owner | owns stocks | "You own 6 stocks." |
| The Scout | everyone else | "You follow 4 stocks. Next year starts here." |

## The numbers

- **Opened N times:** page visits less than 10 minutes after the last one on the same stock count as one, so reloads do not inflate it. Stored since April 12.
- **Days:** different calendar days, UTC.
- **Bull questions:** the person's own messages in saved chats. Counted, never quoted. Deleted chats are not counted. Saved since July 17.
- **Lessons:** finished Academy lessons.
- **Price changes:** from `daily_closes`, like every other number here. Only stocks it covers can appear.
- The last slide's small print says what is counted since when.
- Only 2026 counts, also when someone opens the recap in January.

## The picture

- Type, most opened stock with its year, and one fact (Bull questions, days or lessons, whichever is strongest and not already used for the type).
- Never: amounts, average prices, "since you bought", missed stocks, or the person's name.
- Drawn from the signed-in session at its own address, so no personal fact is ever in a URL, and never cached in public.
- The link that is shared still opens the companies-only page.
- Someone with no strong fact gets today's companies picture.

## Left to the builder

- Animation and layout inside today's slide frame and colors. Green and red stay for gains and losses; personal slides are black or white.
- One pure function takes the counts and returns the slide list and type, with a test beside `scripts/test-year-story.ts`.
- Visit rows can pass 1000 per person, so they need paging.
- All seven languages by hand, as the current text was. The picture stays English.

## Done looks like

- Checked with three real shapes: heavy use (David's Gmail account), owns a few stocks, watchlist only.
- Every number checked against the database for each.
- `YEAR_LIVE` stays off until David says launch.
