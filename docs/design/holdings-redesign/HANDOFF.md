# My Holdings redesign: handoff for Claude Code

Design board (public): https://claude.ai/artifact/G1gxXhXLntVj6EuMFCdzki
The final design is **5a** (light, "Paper"), **5b** (dark, "Night") and **5f** (phone), plus the headline light from **round 6** and the states in **round 7**. Rounds 1 to 4 are history: ignore them.

`holdings-design.dc.html` in this folder is the board's source. It is a mockup, not production code: read it for exact markup, CSS values and behaviour (search for the class names below), then build it in our stack (Next.js, Tailwind, shadcn tokens in `app/globals.css`). The interesting parts:

| What | Where in `holdings-design.dc.html` |
|---|---|
| Paper and Night colour tokens | CSS `.bp4-paper{` and `.bp4-night{` (plus `--warn` / `--info` further down) |
| Headline, rolling counter | `.bp4-disp`, `.bp4-odo-w`, `.bp4-odo-c`; JS `odo:` in `sc3` |
| Headline light | JS method `sc6(pct,theme,cx,cy)`; CSS `.bp6-glow5` |
| AI insight line and word reveal | CSS `.bp7-ins`, `.bp7-w`, `.bp7-badge::before`; JS `INS` and `insW` in `sc5` |
| Chart/map stage and toggle | CSS `.bp4-segw`, `.bp4-thumb`, `.bp3-tile`, `.bp4-tilesA`; JS `sc3` (`tiles`, `scrub`, `treemap`) |
| Table Simple/Detailed, More menu | CSS `.bp5-tr`, `.bp5-name`, `.bp5-menu`; markup under `id="5a"` |
| Cards grid | CSS `.bp5-card`, `.bp5-day`, `.bp5-divrow` |
| Delayed, loading, calm states | CSS `.bp7-stale`, `.bp7-loading`, `.bp7-calm` |
| Phone overrides | CSS `.bp5m`, `.bp7-mrow`, `.bp7-mpanel` |

## Status (2026-12-14)

- **Scope, decided by David:** everything is built on the review page `/holdings/next`. The live `/holdings` and the rest of the app stay as they are until David approves.
- **Phase 1 is done on that scope.** Tokens, font, grain and the theme fade are in `app/holdings/next/paper-night.css` and `layout.tsx`, not in `app/globals.css`. Moving them there, and checking Discover, a stock page and Academy, waits for approval.
- The `DESIGN.md` rules are in its section 8, limited to the review page.
- The board draws the big headline in Geist, not Newsreader (`.bp2 h1` wins over `.bp4-disp`). Follow the board.
- **Phase 2 is done on that scope**, waiting for review: `Headline`, `BullNote`, `Ledger` and `HeaderControls` in `components/holdings-next/`, the numbers in `lib/holdings/day-move.ts` (`npx tsx scripts/test-day-move.ts`). Where it differs from the text below, and why:
  - The trust line is the existing "Facts from your holdings and market data. Not investment advice." Today's insights are worked out by code, not written by AI, so "AI can get things wrong" and "the last 30 days" would be untrue.
  - The line under the headline names the day ("Since Friday's close") when the last trading day was not yesterday.
  - Dark mode's green light stops at alpha 0.48 (a day of about 1.4%); brighter than that, grey text on it falls under 4.5:1. On phones the light is smaller (150 to 320px).
  - When no insight is open, the note says who moved the portfolio, from the prices on the page.
  - "Read today's brief" shows for Pro only: a free account can't open the brief.
  - The "?" opens on click or tap. `TermTooltip` is hover only.
  - A day that rounds to 0.00% is neutral, with no arrow and no light.
- **Phase 3 is done on that scope**, approved by going ahead: `Stage`, `GainChart` and `TodayMap` in `components/holdings-next/`, the numbers in `lib/holdings/performance-line.ts` and `map-boxes.ts` (`npx tsx scripts/test-performance-line.ts`). Where it differs from the text below, and why:
  - The line and its readout are what the holdings made or lost, not what they were worth. No past portfolio value is stored, and a value line would jump up on every purchase.
  - Every range ends on the live price, and so does the S&P 500, so "points ahead" compares the same moment.
  - A range shows once the account is that old, so no button repeats "All".
  - Percentages in the map mix in 30% ink. Plain gain and loss text falls to 3.7:1 on the strongest tint.
  - Holdings too small to read share one "smaller holdings" box. A lone small one is drawn at the smallest readable size.
  - The map's button reads "Last session" when the market is closed.
  - The view is saved in `users.settings.holdings_view`.
  - The review page's "Who moved your portfolio" list is gone: the map and Bull's note answer it, and the board has no such list.
- **Phase 4 is done on that scope**, approved by going ahead: `PositionsTable` and `PositionRow` in `components/holdings-next/`, the order in `lib/holdings/sort-holdings.ts` (`npx tsx scripts/test-sort-holdings.ts`). Where it differs from the text below, and why:
  - Headers sort on click and More has "Sort by", because today's page can sort and nothing may be lost.
  - The opened row also links to the stock page ("Open NVDA"), because clicking the row no longer goes there.
  - Sold positions (History) sit beside Add holding under the table.
  - Buy or sell is hidden for synced holdings: those change at the broker.
  - The share bar is relative to the largest holding, so small positions stay visible. The number beside it is the real share.
  - A last-close price is grey with a note instead of faded red or green, which was too hard to read.
  - Detailed shows today's move under the price instead of in its own column. Phones have no Simple / Detailed switch, as on board 5f.
  - Amounts wait for the exchange rates, so kroner never starts as a dollar number (also fixes the same gap in the phase 2 numbers).
- **Phase 5 is done on that scope**, approved by going ahead: `UpClose` with `ThisWeekCard`, `DividendsCard`, `HealthCard`, `MixCard` and `RiskCard` in `components/holdings-next/`. `PortfolioRiskAnalysis` got an optional render prop, so running, resuming and the paywall exist once; the live card draws as before. Where it differs from the text below, and why:
  - This week lists pay dates, not ex-dividend dates: money arriving is what the reader asks about. With nothing left this week it shows the next three things within two weeks.
  - Crypto also moves at the weekend, so those two days get a line under the strip. They are in the week's total.
  - Dividends says the yearly total on Pro only, as today.
  - A card with nothing to say (no dividends, no health scores) is not drawn, and the card left alone on its row takes the full width.
  - Your mix opens each name into the holdings behind it, and counts cash when it is tracked.
  - The five health scores are still out of their own maximum (28/30), and each opens what it means and who pulls it up or down.
  - Risk check: a check done on a different number of holdings says so. Before the first check it says how much the three biggest holdings weigh. Failed deletes and a history that didn't load are now shown.
- **Phase 6 is done on that scope**: every state below. How old a price is and when the stream has gone quiet are in `lib/holdings/quote-age.ts` (`npx tsx scripts/test-quote-age.ts`), the first visit of the day in `components/holdings-next/first-visit.ts`. Where it differs from the text below, and why:
  - "Delayed" also covers a live stream that says nothing for more than two minutes while the market is open. The page then asks for prices itself, every 60 to 90 seconds, and recovers on its own.
  - The age is only shown when it is known. A price with no known time says these are the last ones we have.
  - The numbers dim to 0.8 on dark but only 0.89 on paper, where 0.8 put red at 4.0:1.
  - A later visit opens settled, but what the reader sets off still moves: another range, the map switch, "Another insight".
  - A failed holdings load used to show the empty page, as if nothing was owned. It now says so, with a retry.
  - The empty page keeps its design, is translated, and keeps the cash and the sales history of someone who sold everything.
  - The preview banner stays in English: it goes away at the swap.
- **Phase 7 is done on that scope.** Where it differs from board 5f, and why:
  - Connect brokerage is in the More menu under "What you own" on phones, so the header stays on one row. A failed connection is reported there too.
  - The currency switch is one button on phones ("NOK", a tap shows dollars): both names don't fit beside the status pill. Wider screens keep the two-part switch.
  - The Norwegian title is "Min beholdning", as in the menu, and the status names are shorter ("Børs stengt").
  - In Norwegian at 360px the header can still take two rows when the status name is long.
  - A map box too thin for its figures shows its logo and ticker. Tapping it gives the rest.
  - Search and More are 44px high on touch screens, not 34.
- **The final polish is done on that scope**, waiting for review before the swap. What it changed:
  - Exchange rates that don't load used to show dollar amounts under the reader's own currency. The page now shows dollars, says so and offers a retry. Keep this at the swap: it also covers a listing in another currency (EUR), which `app/holdings/page.tsx` still counts 1 to 1 as dollars when the rates are missing.
  - The theme switch is a view transition. Animated colour tokens left every control with its own hover transition behind, with its text invisible for about a third of a second.
  - Keyboard focus has a solid 2px ring, selected text has the page's green, and the dark headline keeps to the app's -0.04em tracking (the board has -0.05em).
  - Room under the last card, so Ask Bull never covers "Run a new check". Rows in Your mix no longer take each other's taps on touch screens.
- **Currency and the 3 second pace:** the rows are paced, the currency is not, so a switch used to show kroner amounts with a dollar sign for up to 3 seconds. The page now only uses paced rows worked out in the currency and rates on screen. Keep this when swapping into `/holdings` (fixed there its own way in 44928b81).

## 2026-12-15: the whole app, behind `/next`

**David decided:** Paper and Night for the whole app, and every page is remade in the Holdings style. Nothing reaches production users until every page is done: the new look is a preview that `/next` turns on (DESIGN.md section 8).

- Done: `DESIGN.md` rewritten for Paper and Night (f1b4f84c). The tokens, Newsreader, the grain, the focus ring and the theme fade are app-wide under `html.look-next` in `app/globals.css`. `middleware.ts` handles `/next`, `/next/off` and `/holdings/next`, and in preview serves this page at `/holdings`. The review banner is replaced by a "New look preview" pill on every page.
- Checked: Discover, a stock page and Academy in Paper and Night, signed out. The landing page keeps its own white (`.landing-force-light`) until it gets its own remake.
- Hardcoded colors: almost all are signal colors (red 292, emerald 256, amber 148 class uses; 6 greys). In preview they are remapped to Paper in `app/globals.css` instead of edited, so production keeps them. Chart hex colors (29 files) and the heatmap's tiles wait for their page's remake.
- Next: remake the pages one at a time, each beside its old version as `app/<page>/next` and served by `middleware.ts` in preview: Home, the stock page (board waiting), Discover, Watchlist, Screener, Academy, the tools, then marketing, login and legal. A remade page goes in `REMADE_PAGES` in `middleware.ts`.

### Home (2026-12-15, direction B from https://claude.ai/artifact/YSw5p8tkbPieZrPF79HFB1)

- `app/dashboard/next/HomeNext.tsx`. Owners get the Holdings opening: title and session pill, `Headline`, `BullNote` (its "Read today's brief" jumps to `#daily-brief`), and three `Ledger` cells (worth now, today, S&P 500). Everyone else keeps `HomeHeader`. Then `TodayTiles` (every owned and watched stock as a tile, a tap opens its `MoverRow` with the inline why), then the old widgets in the user's order, short lists two to a row on a laptop.
- The numbers come from `useHomePortfolio`, as on the old Home. Both pages prefetch through `lib/dashboard/prefetch.ts`. `useCalm` takes a page key, so Home's opening and Holdings' play separately.
- The old Home's portfolio chart is gone on purpose: Holdings has the chart.
- Polished 12-15 (7bf2a0a1); owner view checked signed in, desktop, phone and Night.
- Not done: Home has no live stream or stale-price check (`live` and `delayed` are false). The `homeNext*` keys were translated 2026-12-18 (b77ffa2f). `HomeSection` titles use `--font-display`, which only exists in the preview.

### Carry into the stock page remake (SEO, 2026-12-16)

These are search fixes on the current stock pages. The remake must keep them, in the server-rendered HTML a signed-out visitor (and the CDN copy in `app/cached-stock`) gets:

- **One question heading:** "What does {{name}} do?" (`stock:glanceAboutHeading`) above the company description, in `components/stock/StockGlance.tsx`. It answers the most common search about a company. Keep it a real heading (h2/h3), in the first HTML, worded as a question.
- **"As of" dates on the subpages** (dividends, congress trades, fund holders): the `asOf` line under the price strip in `StockSubpageShell`, a `<time>` with the date the data is from (dividends: when the history was fetched; congress: the newest filing on record; funds: the latest 13F quarter). Not today's date.
- The `Corporation` and `BreadcrumbList` JSON-LD in `app/stock/[ticker]/page.tsx`.

### Stock page (all 4 phases built and polished 2026-12-17, direction A + B's tappable chart from https://claude.ai/artifact/4TLBYpq9nj7xpj4fDRmSe4)

David picked "A with B's tappable chart". Built in phases, each reviewed and approved by David: phase 2 c290fdd7, phase 3 b09b0138, phase 4 0d38bba7, polish 946f8fcb (all on `preview`). It waits for his yes to swap in, with the rest of `/next`.

How it is wired:
- `app/stock/[ticker]/next/page.tsx` renders the old server page with `next`, which swaps the client part for `StockPageNext` and narrows the server SEO sections. So the JSON-LD, `StockGlance` (with the "What does X do?" heading), `WhyMovedSummary`, subpage links, compare links and `SectorPeers` are the old server render, unchanged. `layout.tsx` adds `.paper-night`.
- `middleware.ts`: `REMADE_PAGES` has `/stock/[ticker]`, matched by `isRemade()` (a ticker-shaped path).
- `StockPageNext.tsx`: the old client page's logic (redirects, ETF to `/etf`, recently viewed, visits, AI context, not-found, freshness), with a new header (logo, name, Watch and Alert, Deep Dive, More popover) and no side nav or Back button.
- `StockOpening.tsx`: `useStockMove` (today's move as the old panel measured it), `StockHeadline` (the h1 sentence with `RollingPercent`), `StockBullNote` (cached Why Today first, then code-built facts, Why?, Ask a follow-up, Another insight; the Why? resume after signup), `StockLedger` (company value, this year, from the 1-year high, sales growth).
- `StockStage.tsx` (phase 2): one card, "The price / The business".
  - The price: the line green or red by the chosen period's direction (as Holdings), all 8 ranges, Compare with S&P 500, earnings "E" and buy/sell marks (chart prefs), 1D open/high/low/prev close, numbered biggest days on 6M/YTD/1Y (up to 6, at least 3%) that open the day's move, close, kept story or "results that day", and Ask Bull.
  - The business: last quarters' sales bars, shares the Financials query. No forecast bar: we have no source for company guidance.
- `FullChart.tsx`: the fullscreen chart with all the old inline tools (indicators, presets, volume, chart type, levels); also opened by `?chart=fullscreen`. The old inline indicator buttons are only here now. Tell David if he asks where they went.
- Stories: migration 207 `stock_move_stories` (applied), written by `keepWhyStory()` in `lib/ai/why-today.ts` whenever a Why Today answer is cached, read by `/api/stock/[ticker]/move-stories` (signed in only, like Why Today). Filled from 2026-12-16 on; older days have none.
- Shared change: `RollingPercent` in `components/holdings-next/Headline.tsx` draws its digits with CSS (`data-c`, `::before`) and has an sr-only number, so headings read as text. Affects Holdings and Home too.
- `StockUpClose.tsx` (phase 3):
  - `StockPosition`: "Your N shares are up $X" (plural `Trans`), the paid/worth bar, You paid / Worth now, Today, Average cost. Owners only: no sample position for non-owners (never ship synthetic numbers).
  - "{name}, up close" cards, each drawn only when it has something true to say: health bloom (petals in ink, not green: the One Signal Rule; reuses `getMethodology`, `buildExplainQuery` from `HealthScoreCard` and `healthSummary` from holdings), P/E against rivals (new public route `/api/stock/[ticker]/peer-pe` reads `screener_stats`; scale capped at 2.5x the median so one 800x P/E doesn't flatten the rest), earnings beats (`earningsTimeline()` now exported from `EarningsCalendar`), revenue parts (shares the Financials and Segments queries).
- `StockDeeper.tsx` (phase 4): "Go deeper". All the numbers, Financial statements, Where the money goes, Insider trades and About open in place (one at a time) under their old `nav-*` ids, so an old anchor like `#nav-financials` opens its section. Dividends, Congress trades and Fund holders are links (in the first HTML; the server's own subpage block is left out in next mode). Price alerts opens `AlertDialog`. Without a Congress subpage the Washington card still shows under the list. Theses stay below for signed-in readers.
- `stock-next.css`: the server SEO sections (`.sn-seo`) take the display face, without touching the shared components. The page no longer paints its own background over the paper grain.
- Shared change (polish): `useCalm` in `components/holdings-next/first-visit.ts` reads storage once per mount through `useSyncExternalStore` and tells the server "not played", so the server-rendered stock page no longer hydration-mismatches. Affects Holdings and Home too (no visible change there).

Left:
1. The sections that open from Go deeper are the old components as they were (some old chart colours). Remake each when its turn comes.
2. Checks not done: a real phone, Pro gating on the opened sections.
3. The `stockNext*` keys are translated into all six languages (85d7178d, 2026-12-17). A few are hand-written (Ask Bull why, marker letters, zh S&P 500 sentences): later runs keep them.
4. Not remade: the stock subpages (dividends, congress, funds). Their "as of" dates must stay. `/etf/[ticker]` was remade 2026-12-18 (see ETF page below).
5. Cost note: the page adds requests for YTD candles (ledger) and SPY candles (stage sentence), both cached server side.

### Watchlist (3 phases built and polished 2026-12-17, direction A + B's bars + C's buy-price line from https://claude.ai/artifact/JBhMTDpVAkUBXNfxen2G8N)

David picked A (Today on your list), with B's since-added bars for every account and C's buy-price line. Built in phases, each reviewed by David: phase 1 be3a0139, phase 2 0bd791a9 + 85ba121f, phase 3 df1bad22, polish c84214a8 (all on `preview`). `npm run smoke-writes` passes. It waits for his yes to swap in, with the rest of `/next`.

How it is wired:
- `app/watchlist/next/page.tsx` (client) copies the old page's data plumbing (lists, items, live prices, seed quotes, enhanced data, sparklines, since-added, alerts). `layout.tsx` adds `.paper-night`. `middleware.ts`: `REMADE_PAGES` has `/watchlist`.
- `components/watchlist-next/ListControls.tsx`: list tabs (New list goes through `useWatchlistLimits`, so the gate and the server agree) and the More menu (rename, share, start a list from a theme, delete with a failure alert). `ShareListDialog` took optional `open`/`onOpenChange` for this.
- `AddStock.tsx`: the search combobox on `useInstantSearch`. An add that fails shows an alert.
- `ListOpening.tsx`: the h1 sentence (today, pre-market or last session), Bull's note (cached Why Today first via `useInlineWhy`, then best/worst, near or under the buy price, beating the S&P), and the ledger (today, since added, S&P same days, health grades that filter the stocks).
- `StockTiles.tsx`: tiles tinted on the Holdings map's scale (`boxTint`, `hn-box-up/down`); a tap opens one row with the why, buy line, earnings, health, sparkline, plan, alert, open and remove. The table view is the shared `WatchlistTable` with a `buyBelow` prop (compact mode: Buy price column, thesis beside the ticker, added date under Since added; gain/loss colours now carry ▲/▼).
- `SinceAddedCard.tsx`: one bar per stock with a dashed S&P mark for that stock's own days, for every account; "Show it over time" opens `ListScoreChart` (Pro, gated inside; now on tokens). `ListEvents` has a `paper` look beside it. The old ListMovers card is not on the new page: Bull's note and the tiles carry Why Today.
- Also fixed on the old page: `watchlistPaywallBody` said "3 watchlist" (now "up to {{max}} watchlists").

Left:
1. Done 2026-12-17 (4a9cfd48): `wlNext*` translated into all six languages. Some keys stay English on purpose (de/es "Symbol", "Live", "Neutral", "Health"); zh S&P 500 lines and no `wlNextBullWhy` were filled by hand because the model kept failing the validator.
2. None of David's stocks has a buy price, so the buy line was only checked in code. The over-time chart was only seen as the Pro placeholder.
3. List colour presets include green and red (user-picked list dots). Left as they are: it is the list's name colour, not a gain or loss.
4. The public shared list page (`/lists/[token]`) is not remade.

### Discover (3 phases built and polished 2026-12-18, direction A "The market today" from https://claude.ai/artifact/LbrL4FZtmhqiPVhRokBM4L)

David picked A. Built in phases, each reviewed by David: phase 1 35aa5587, phase 2 f6a6d5e0, phase 3 b78126c6, polish cb4c906b (all on `preview`). It waits for his yes to swap in, with the rest of `/next`.

How it is wired:
- `app/discover/next/page.tsx` prefetches on the server through `lib/discover/prefetch.ts` (feed and Weekly Pick), shared with the old `app/discover/(home)/page.tsx`. `layout.tsx` adds `.paper-night`; `loading.tsx` is the opening's shape. `middleware.ts`: `REMADE_PAGES` has `/discover`. The preview rewrite now sets `x-bp-pathname` to `<page>/next`, and `lib/i18n/namespaces.ts` preloads `holdings` for `/discover/next` (the shared remake parts' copy), so the first HTML has no raw keys.
- `components/discover-next/Opening.tsx`: `MarketHeadline` ("The market rose ▲ 3.30% today." from SPY; live tick while open, "on Thursday" when the quote is from an earlier session), `MarketBullNote` (cached Why Today of the biggest movers via `useInlineWhy`, never generated here; then biggest gains and drops, sectors, the mood signal), `MarketLedger` (Nasdaq 100, Dow, Russell 2000, market mood). Index quotes now carry `asOf` (`lib/discover/indices.ts`, cache key v3).
- `MoneyMoved.tsx`: "Where money moved", one stage. Sectors: a squarified map sized by each sector's real share of the S&P 500 (`lib/discover/sector-weights.ts`: `index_weights` sp500 joined to `screener_stats` sectors, Redis 12h, `feed.sectorWeights`; under 90% classified it returns null and the boxes are equal with no size claim), tinted with `boxTint`, Today / Week / Month / This year; a tap opens the sector's move in words and its companies (`/api/discover/sector/[key]`, same query key as the old rows). Biggest movers: S&P 500 and Nasdaq-100 gainers and losers with the pre-market switch.
- `Below.tsx`: `PickCard` (Weekly Pick with its receipt), `Ideas` (themes, the owned cross-basket one first; the four stock lists), `BigMoney` (two cards: funds and Washington, how many of your stocks they traded, first three you follow, links). `findOwnershipHighlight` and `ICON_BY_SLUG` are now exported from the old `IdeasSection`.
- `data.ts`: the feed, movers and mood queries, on the old components' keys.

Left:
1. The detailed "your stocks" panels (`YourStocksInFunds`, `YourStocksInWashington`, with the free peek) are no longer on Discover; they stay on `/discover/institutions` and `/discover/politicians`, where the cards link. So Washington's "since your last visit" now counts visits to the politicians page.
2. Done 2026-12-18 (b77ffa2f): `discoverNext*` and Home's `homeNext*` translated into all six languages. Hand-written: the Ask Bull chip everywhere, four zh S&P 500 lines, the fr singular funds line, German Startseite and Handelstag; later runs keep them. Index names stay English on purpose.
3. Tiny sectors on a phone (Utilities, Materials) have no room for a name: the box says it on hover and in its accessible name, and a tap opens it.
4. Not remade: the Discover subpages (ideas, indexes, institutions, politicians).

### ETF page (3 phases built and polished 2026-12-18, direction A "the stock page, with what's inside" from https://claude.ai/artifact/W83qB75Peg2iFNQoUdDq1P)

David picked A. Built in phases, each reviewed by David: phase 1 58293ade, phase 2 6486c6a4, phase 3 908c4bf7, translation and polish 81c14ccf, robots 6a175255 (all on `preview`). It waits for his yes to swap in, with the rest of `/next`.

Where the data comes from (TwelveData's ETF endpoints are 403 on our plan, so none of this costs credits):
- `lib/etf/fund-inside.ts`: the fund's latest SEC N-PORT filing, holdings repriced with `daily_closes` (raw N-PORT weights are a quarter old and up to 9.5% off; repriced, about 1.4%), and the yearly fee from the 485BPOS XBRL. Only `assetCat = 'EC'` counts as stock (IWM's securities-lending cash would push it past 100%). Bond funds get a type mix (government, company, mortgage...), not sectors. SPY and DIA are trusts with no N-PORT: they come from `index_weights` (State Street), so they have no fund size, fee or countries. GLD has no holdings at all.
- Cache `etf-inside:v4` in Redis, 12h, with stale fallback. The full weight map stays server-side: `getFundInside` strips it, `compareFunds` uses it.
- A cold fund waits on SEC: QQQ took 11s, a cold compare of three bond funds 35s (`maxDuration` 60 on the compare route).

How it is wired:
- `app/etf/[ticker]/next/page.tsx` prefetches the holdings and the snapshot, and renders `EtfPageNext` plus the server section `EtfSeo` (count, top 10 share, fee, size, sectors, the 10 biggest as a list, the filing date) and the `InvestmentFund` JSON-LD. Signed out, the snapshot prefetch runs inside `runCacheOnly`, as `/api/stock` does for guests, so a crawler costs at most a quote credit a minute per fund. `layout.tsx` adds `.paper-night`. `middleware.ts`: `REMADE_PAGES` has `/etf/[ticker]`.
- `EtfPageNext.tsx` reuses the stock page's parts with fund props: `StockHeadline`, `StockBullNote` (code-built facts from the holdings: the 10 biggest, which holding did the most today), `StockLedger` with `fund` (fund size, yearly fee, this year, from the 1-year high), `StockStage` with a second view, `StockPosition`, `StockDeeper` with `fund` and `fundamentals={false}`, and `ThesesIfAny` (now exported from `StockPageNext`). `FundOverlap` says how much of this fund you already own through other ETFs you hold.
- `EtfInside.tsx` (phase 2): "What's inside", a treemap of the holdings (`lib/etf/treemap.ts`; check `npx tsx scripts/test-etf-treemap.ts`), tinted by today's move from `/api/etf/[ticker]/moves` (guests cache-only).
- `EtfUpClose.tsx` (phase 3): "QQQ, up close": the top 10, kinds of business (or the type mix for bond funds), where the companies are based (SEC funds only), and a fee card with the cost on $10,000 and, when one exists, a cheaper fund holding 90%+ of the same companies. Then "Funds like QQQ": fee on $10,000, holdings, and % the same; a table from `sm` up, one line of figures per fund on a phone. Bond funds drop the overlap column.
- Overlap = the sum of the smaller weight of each company both funds hold, over every holding, not the 120 the page loads (`compareFunds`, `/api/etf/[ticker]/compare`). Checked: SPY/VOO 98.9%, SPY/VTI 88.7%, QQQ/QQQM 98%.
- The peer lists are hand-kept groups in `lib/etf/peers.ts`. A fund in no group has no "Funds like" table. Every peer must also be in `KNOWN_ETF_TICKERS` (`lib/assets/asset-type.ts`).
- `holdingName()` and `secFundName()` in `lib/etf/fund-name.ts` clean SEC names ("Goldman Sachs Group Inc/The" to "Goldman Sachs"), for both the client and `EtfSeo`.
- `app/robots.ts` allows `/etf/<T>` for every ticker in `KNOWN_ETF_TICKERS` (216 funds); other `/etf/` paths stay disallowed. Until the swap, crawlers get the old client-only page, so the facts section reaches search engines only after it.

Left:
1. Done 2026-12-18 (81c14ccf): `etfNext*` translated into all six languages. Hand-written, later runs keep them: Norwegian fee lines say "10 000 USD" (to match Intl's "18 USD"), no/de option notes, the French countries title (reworded so it works for any country).
2. The "you also own" overlap line was only checked with a script, never seen on the page: it needs an account holding two or more ETFs.
3. Go deeper's Dividends link opens the stock subpage `/stock/<T>/dividends` (not remade, works for funds). The old `app/etf/[ticker]/page.tsx` has one pre-existing tsc error at line 95, left alone; it goes away when the old page is deleted at the swap.
4. Peers could later come from computed overlap instead of the hand-kept list (`ponytail:` note in `peers.ts`).

### Screener (3 phases built and polished 2026-12-18, direction A "Say it in a sentence" from https://claude.ai/artifact/NRrXrvxvEuPsKHopXchVdN)

David picked A. Built in phases, each reviewed by David: phase 1 968bf5c2, phase 2 3528c88b, phase 3 43e43633, polish aeb9baf9, translation a5da88d5 (all on `preview`). It waits for his yes to swap in, with the rest of `/next`.

The idea: the filters are a sentence ("Companies in [the S&P 500] that [are in good health or better] and [pay at least 2.5% a year], [highest pay first].") and the page title is its answer ("66 companies in the S&P 500 are in good health..."). No sidebar.

How it is wired:
- `app/tools/screener/next/page.tsx` is the old page's filter, scope and live-price plumbing (copied, `ponytail:` note at the top) under a new face. `layout.tsx` adds `.paper-night`; `middleware.ts`: `REMADE_PAGES` has `/tools/screener`; `lib/i18n/namespaces.ts` loads `tools` + `holdings` for it.
- The address holds everything, so a screen is a link: the filter params as before, `?sort=key.dir`, `?view=` (nasdaq100, dow30, all, holdings, watchlist, or a list's id), `?symbols=AAPL,NVDA` (companies picked by name), `?screen=<id>` (a saved screen). `readScope()` and `urlFor()` are the two directions; the address is followed by adjusting state while rendering (`seenAddress`), not in an effect.
- `lib/screener/sentence.ts`: `conditions()` turns filter values into sentence parts (named bands read as words: "are in good health or better"), `COND_VIEW` gives each condition its sort and the columns it brings forward, `headlineKind()` picks the title's shape. The title is built from `data.filters`, the filters its count was fetched for, so it never shows an old count with new words.
- `components/screener-next/Sentence.tsx` (the slots and their popovers; the range pickers are the old sidebar's `RangeFilter` / `SectorFilter`, now exported from `ScreenerFilters.tsx`), `ScopeSlot.tsx` ("Companies in": indexes, holdings, watchlist, your lists, pick by name; scopes `list:<id>` and `picked:A,B`), `parts.tsx` (shared slot pieces, split out to avoid a circular import).
- `lib/screener/insights.ts` + `Findings.tsx` (phase 2): `figures()` gives up to four figures (match, a figure per condition, health, biggest group, P/E, size) and `watchOuts()` the "Bull noticed" notes, all worked out in code from the rows, no model call. "Ask Bull about these" sends a real (paid) chat; the "Describe it" entry in the Add menu only prefills Bull.
- Phase 3: `SavedButton.tsx` puts the old `SavedScreens` (save, reopen, Pro morning alert, delete) in a header popover, signed in only. `SummaryBar.tsx` keeps the answer under the site header once the sentence scrolls away (IntersectionObserver; the app scrolls inside `.app-scroll`, which the viewport observer handles). Lists are the old custom views (`hooks/use-screener-views.ts`, no tier limit); picked companies can be kept as one.
- No match: one button per part of the sentence that alone brings companies back ("Without "score 95 or more on health": 1 company"), from the API's `relax`.
- Shared changes the old page also gets: `ScreenerResults` table has `bg-background` (in Paper the pinned columns covered the grain and read as a strip); `ScreenerSearchBar` takes an optional `placeholder`; `displayCompanyName` drops a trailing "/The".
- Checks: `npx tsx scripts/test-screener-sentence.ts` (sentence, headline, figures and notes), `npx tsx scripts/test-display-names.ts`.

Left:
1. Lists and saved screens were never tried signed in (the test browser was signed out): create, change, keep picked companies as a list, delete, save a screen, reopen it, the alert bell.
2. Not carried over from the old page: renaming a list (the old `ScreenerViewBar` pencil) and the add-a-stock row under a list's table (`ScreenerViewStockPicker`). A list is changed through "Change this list" in the scope menu.
3. When the table's top sits right under the site header, the summary bar covers its column titles. Fixing it means hiding the bar by the table's position; not done.
4. Done 2026-12-18 (a5da88d5): `scrNext*` translated into all six languages. Hand-written, later runs keep them: the Ask Bull chip everywhere, the P/E lines and the boom note in de/ja/zh (Haiku swapped P/E for local names), the zh S&P 500 scope, the Norwegian P/E lines (they said krone; the figures are dollars).

### Asset page (3 phases built and polished 2026-12-19, direction A + C's "Today, next to gold" tiles from https://claude.ai/artifact/3YgHDhV8q4c9uAc4LH2iR1)

The crypto, currency and commodity page (`/asset/[slug]`). David picked A (the stock page's shape) and added C's tiles of related assets, without C's GLD tile. Built in phases, each reviewed by David: phase 1 de41c923, phase 2 82b3925b, phase 3 6405a1dd, polish and translation b46d423d (all on `preview`). It waits for his yes to swap in, with the rest of `/next`.

Top to bottom: the headline ("Gold closed down ▼ 0.03% today.") with a line about these markets' hours, Bull noticed facts, a ledger of four figures, the stock page's chart stage, "Today, next to gold" tiles, "Gold, up close" cards, then Go deeper.

How it is wired:
- `app/asset/[slug]/next/` (`page.tsx`, `layout.tsx` adds `.paper-night` plus the stock page's `stock-next.css`); `middleware.ts`: `REMADE_PAGES` has `/asset/[slug]`. Copy is `assetNext*` in the `stock` namespace, plus `tools` for event names.
- `AssetOpening.tsx`: `useMarketStatus` (open, break, weekend), `useAssetMove` (these trade around the clock, so no pre-market: live price against the previous daily close, Friday's close over a weekend), the headline, the ledger (this year, from the 1-year high, then per gram and the gold/silver ratio for metals, today's swing otherwise) and `useAssetFacts` (Bull noticed, worked out in code from candles, no model call).
- The chart is the stock page's `StockStage` with two new optional props: `price` (a formatter, so a pair shows 1.0668 and not $1.07) and `label` (the name in the guest signup line). Commodities keep the old "ways to own it" as the stage's second view (`AssetOwn.tsx`).
- `AssetUpClose.tsx`: `AssetNextTo` tiles (commodities from the commodity route's peers, crypto and currencies from the new `app/api/asset/majors` route: `getStockQuotes` on 7 coins or 6 pairs, Redis 60s), Its year (RangeBar of the 1Y closes), the long run against the S&P 500 (commodity history, or MAX weekly candles via `returnOver`; currencies show no S&P column) and Coming up (commodities only: the old economic-events query plus the EIA report for oil).
- `AssetDeeper.tsx`: What moves it, The spot price or a fund, About (commodities, or the profile's description when there is one) are native `<details>`, so their copy is in the server HTML; Price alerts opens `AlertDialog`; one Academy lesson per kind (commodity: the macro lesson, crypto: the free intro, currencies: a Pro lesson, said in the row). Two separate column lists, so an opened row pushes only its own column.
- Names and types: `lib/assets/asset-type.ts` gained `CRYPTO_MAJORS`, `FOREX_MAJORS`, `cryptoName()` and `isCurrencyPair()` (both sides ISO codes). This page checks `isCurrencyPair` before the profile, because the app-wide guess called EUR/USD crypto; the app-wide guess is unchanged.
- Shared changes the old page also gets: `useCommodityData(slug, enabled)` and `EVENT_KINDS`, `DRIVERS` exported from `components/asset/CommodityInsights.tsx`.
- Every old feature has a place: the price panel's numbers are in the chart; ways to own is the chart's second view; the year, per gram, ratio, spread and returns are in the ledger and up close; related metals are the tiles; drivers, spot or a fund, about, events and the Academy link are in Go deeper and up close; "not found" and Bull's page context are unchanged. The old page had no "your position" block, so this one has none.
- Costs: the majors route is about 7 credits (crypto) or 6 (forex) a minute while someone views a coin or pair, shared and cached; MAX candles are about 1 credit per symbol when the cache is empty. Commodities add nothing.

Left:
1. The tab title still says "BTC/USD Price". It comes from `app/asset/[slug]/layout.tsx`, which the old page shares, so it waits for the swap: use `cryptoName()` there.
2. Signed out, a cold quote cache 429s on `/api/stock/[slug]/quote` and the page shows little more than Coming up. Same as the stock page; in production the guest cache is usually warm for these symbols.
3. Bitcoin's long-run card has no 10-year row: TwelveData's history starts in 2017.
4. Done 2026-12-19 (b46d423d): `assetNext*` translated into all six languages. Hand-written, later runs keep them: the seven zh sentences with "S&P 500" (they failed the run's check) and the "{{ratio}} oz" figure in es/fr/de/no.

### Academy (3 phases built and polished 2026-12-19, direction A + B's progress band from https://claude.ai/artifact/CNg9EfnCGNsxNDhbE1kK5e)

The Academy home, a course's page and the leaderboard. Lesson and quiz pages are not remade; they keep the old player. David picked A and added B's progress band. Built in phases, each reviewed by David: phase 1 2a54a013, phase 2 44ce4f1b, phase 3 27cc4ed2, polish 23fb9cf6, translation 04861a31, smooth part folding 80d5e02c (all on `preview`). It waits for his yes to swap in, with the rest of `/next`.

Top to bottom (home): the headline ("You're 3 lessons into Company Fundamentals."), Bull noticed (the course tied to a stock you own), the progress band (five parts sized by their lessons, filled in ink, each label jumps to its part), a ledger of four figures (streak, this week, level, today's question), Up next (the next lesson or final quiz, with the course's lessons beside it), today's question as one full-width card, then Every course. Signed out: the same headline shape, Start free and "Try What is a Stock?", and a ledger of what the Academy holds.

How it is wired:
- Routes: `app/academy/next/`, `app/academy/[courseSlug]/next/`, `app/academy/leaderboard/next/` (each `layout.tsx` adds `.paper-night`). `middleware.ts`: `REMADE_PAGES` has `/academy`, `/academy/[course]` (a regex that leaves out `leaderboard` and `next`) and `/academy/leaderboard`. `lib/i18n/namespaces.ts` loads `academy` + `holdings` for them. Copy is `academyNext*` in the `academy` namespace.
- `app/academy/layout.tsx` (the old sidebar, XP bar and sign-in wall) steps aside when the last selected segment is `next` (`useSelectedLayoutSegments`, because `usePathname` returns the browser's address under the rewrite). The step-aside comes after the sign-in checks, so the leaderboard stays signed-in only, as before.
- `components/academy-next/`:
  - `Opening.tsx`: the headline, Bull note, `ProgressBand` and both ledgers. `lib/academy/course-in-the-app.ts` is a hand-written table of 12 courses and the app page each one points at.
  - `UpNext.tsx`: `nextStepOf()` (next lesson, else the final quiz, else done) and `UpNextStage`, shared by the home and the course page.
  - `DailyQuestion.tsx`: answers are graded by the server, as before. A right answer is marked in ink, not emerald, because emerald means money.
  - `CourseNext.tsx` (signed in) and `PublicCourseNext.tsx` (signed out, a server component, so lesson titles are in the HTML).
  - `CourseList.tsx`: Every course. Each part is a native `<details>`, open on your current part. It also holds the skip-ahead dialog (the old order locks, unchanged) and the countdown line for the next course.
  - `LeaderboardNext.tsx`: the headline and your rank on top, the top 20 public profiles as a table below.
- `shared.ts` holds plain values (`lessonHref`, `quizHref`, `typeKey`, button classes), because a server component cannot import values from a `'use client'` file.
- Data: the same hooks as the old page (`useAcademyCourses` prefetched on the server, `useUserProgress`, `useAcademyStats`, `useDailyChallenge`). One change: the stats API now also returns `lessonsThisWeek`, counted from Monday, New York time. The old page ignores it.
- `app/holdings/next/paper-night.css` gained the `.an-part` / `.an-row` rules: the part slides open where the browser can animate to auto height (Chromium), and the rows fade in everywhere. `app/globals.css` adds `summary` to the new look's focus ring.

Every old feature has a place:
- the path's chapters and locks are now Every course;
- the path's Start button on your current course is Up next;
- the daily challenge is today's question;
- the XP bar from the old layout is the ledger's Level;
- the leaderboard link is in the header;
- the Pro nudge (once Foundations is finished, without Pro) sits above Up next.

Left:
1. Signed in was never seen by Claude, because the test browser was signed out. Check: Up next on the home and on a course page, answering today's question (right and wrong), skip ahead, the ledger figures, the leaderboard with you in and out of the top 20.
2. Part names and course titles come from the database and stay English in every language, as on the old page.
3. Done 2026-12-19 (04861a31): `academyNext*` translated into all six languages. Hand-written, later runs keep them: "Ask Bull about this course" everywhere (the run's check rejects it), Norwegian streak as "Dager på rad" (now in `lib/i18n/glossaries/no.json`), the de/ja "lessons into" headline, two de/ja Bull notes.

### Tools (4 phases built and polished 2026-12-21, direction A "start with a question" from https://claude.ai/artifact/5gE4rFdkSi8d7aqzR7Emxc)

The tools page and every tool under `/tools` except the Screener (remade earlier) and `tools/[tool]` (a fallback page only). David picked A: every page opens with the question it answers, and where the data allows, the headline is the answer. Built in phases, each reviewed by David: phase 1 f4052362 (tools page, Compare, pair pages), phase 2 1d0c8f50 (Calendar, Heatmap), phase 3 c81e09e5 (Deep Dive, Portfolio Builder), phase 4 47579f7a (the light pages), polish 7fd460b5, translation 90504a72 (all on `preview`). It waits for his yes to swap in, with the rest of `/next`.

Two kinds of page:
- **Remade** (phases 1-3): own components in `components/tools-next/`, sharing `parts.tsx` (`ToolFrame`, `BullBadge`, `Fold` on native `<details>`, `Figure`, `RowDelete`, `sectionTitle`). Each opens with a sentence you edit in place (`CompareSentence`'s `Bracket` is the company picker, reused by Deep Dive's `AskSentence`), then a headline that answers it.
  - Tools page (`HubNext.tsx`): "What do you want to know?" as a list of questions, some with today's answer beside them (`lib/tools/hub-answers.ts`, 30 minute cache, 1 TwelveData credit per refresh).
  - Compare (`compare/`): "Compare [Coca-Cola] with [PepsiCo]", a headline written from the numbers ("Coca-Cola keeps more profit..."), then the table as plain questions. The 212 SEO pair pages use the same view.
  - Calendar (`calendar/CalendarNext.tsx`) and Heatmap (`heatmap/HeatmapNext.tsx`): a "Show [...]" sentence for the filters and a headline from `components/tools/calendar/answer.ts` and `lib/heatmap/answer.ts`.
  - Deep Dive (`deep-dive/`): "What should I know about [company]", the list of your reports, and the report as headline, Bull's line, four figures, three things, the bottom line, then every section folded.
  - Portfolio Builder (`portfolio-builder/`): "What do you think will happen?", examples that fill the box, then the answer grouped by each stock's role.
- **Frame only** (phase 4): Economy and its six release pages, If You Bought Here, Dividends, Alerts, Ask Bull, Market Mood. No copies: each `app/tools/<x>/next/page.tsx` re-exports the live page, and its layout wraps it in `ToolLookNext` (`components/tools/ToolHeader.tsx`). Inside it, `ToolPage`, `ToolHeader` and `ToolSectionTitle` draw the new look: the title row with the theme switch, the `question` prop as the headline, display-face section titles, sans numbers. `useToolLookNext()` lets a part pick ink instead of its own colours (Market Mood, the Deep Dive paywall's section chips).

How it is wired:
- Routes: `app/tools/next`, and `app/tools/<tool>/next` for compare, `compare/[pair]`, calendar, heatmap, deep-dive, `deep-dive/[ticker]`, portfolio-builder, economy, `economy/[kind]`, buy-here, dividend, alerts, ai-chat, market-mood. Each `layout.tsx` adds `.paper-night`. `middleware.ts`: all of them are in `REMADE_PAGES`, with regexes for `compare/[pair]`, `deep-dive/[ticker]` and `economy/[kind]` that leave out `next`.
- `lib/i18n/namespaces.ts`: `/tools/**/next` loads `tools` + `holdings` (economy also loads `economy`). Copy is `hubNext*`, `cmpNext*`, `calNext*`, `heatNext*`, `ddNext*`, `pbNext*` and the `*NextQuestion` keys in `tools`, `nextQuestion_*` in `economy`.
- Old and new share the logic, so the live pages are unchanged: `components/tools/calendar/useMarketCalendar.ts`, `components/tools/heatmap/*` (`useHeatmapBoard`, `HeatmapMap` with `soft` for the Paper tints), `components/deep-dive/{useDeepDive,useSavedDives}.ts` and `DeepDiveDialogs.tsx`, `components/tools/portfolio-builder/usePortfolioBuilder.ts`.
- Fixed on both looks along the way: a failed Deep Dive or Portfolio Builder delete now says so (both DELETE routes answer 500 on a database error); Market Mood's markers have a real fill; Alerts filter buttons have a 44px tap area.

At the swap: delete the old client pages and layouts (Calendar's `DayTab` and `DayPanel` layout but keep `tabFacts`, `ExpandableList`, `GROUP_TITLES`, `SIDE_SECTIONS`; `DeepDiveHero`'s and `VerdictBar`'s layout but keep `useTimeline`, `STANCE_STYLE`, `CONFIDENCE_KEY`, `mismatchKey`, `useReportHealth`; `PortfolioResult`'s layout but keep `buildAskBullQuery`, `saveAsWatchlist`, `RiskScenarioAction`), then drop the old branches in `ToolHeader.tsx` and the `ToolLookNext` context.

Left:
1. Signed in was seen only with a made-up user and sample answers in a local browser, never a real account, and no paid AI run was made. Check: a real new Deep Dive and Portfolio Builder run, your own saved reports, a report with a portfolio-fit section, the Alerts list and composer, a real Ask Bull chat, Calendar and Heatmap with your own holdings or watchlist, the tools page's signed-in rows (latest Deep Dive, active alerts).
2. The tools page's market row needs `up`/`down` from `index-movers.ts`; lists written before the merge lack them, and the row then shows its plain line until the next refresh.
3. The Alerts and Ask Bull sign-in screens keep their old card, with the new title style since 5a1ce18a.
4. Translated 2026-12-21 (90504a72). Hand-written, later runs keep them: the four "Ask Bull ..." lines in every language (the run's check rejects them), zh S&P 500 mode and pricier-one note, es/no interest-rate question, zh If You Bought Here question and full-width question marks.

### The rest of the app (5 phases built and polished 2026-12-22, landing direction A "start with your stock" from https://claude.ai/artifact/7R3nL45WEg5MKLyZfsbzTf)

The last pages before the switch. Built in phases, each approved by David: phase 1 6de4e9b0 (landing), phase 2 ae25d8cd (about, help, changelog, legal, glossary, stock lists), phase 3 d41a5e8b (get started, trial, upgrade, login, register and the one-message pages), phase 4 25c37fda (politicians, funds, ideas, indexes, Weekly Pick, stock subpages), phase 5 5fbcf2e7 (Academy lessons and quizzes, notifications, shared lists, members, profiles, import review), polish 5a1ce18a, translation 8733a304 (all on `preview`). It waits for his yes to swap in, with the rest of `/next`.

Three kinds of page:
- **Own route copy, in `REMADE_PAGES`:** the landing (`app/next/page.tsx`, `components/landing/HeroNext.tsx`, `landing-next.css` under `.landing-next`), Upgrade (`app/upgrade/next`, with `components/billing/UpgradeContent.tsx` shared by both looks through its `next` prop) and Academy lessons and final quizzes (`[lessonSlug]/next`, `quiz/next`, with `components/academy/lesson-look.tsx`).
  - The landing's headline stock moves on every 8 seconds, pauses on hover, focus and off screen, and stops when someone picks. Its answers (`lib/landing/stock-answers.ts`) come from stored stories, closes and stats, so they cost no AI or data credits. The headline is Geist on purpose (the one big sentence of a page).
  - The headline is the only stock picker, with the timer bar and pause button on it. The Academy and Daily Brief cards read live data (`lib/landing/live-cards.ts`): the real course list, and the latest brief's free short version. At the switch, delete `AcademyDemo` (the old path), the Nov 2 example brief and their `.ademo-*` styles, but keep a fallback for a failed read.
- **CSS only, under `html.look-next`, no route copy:** marketing, legal, glossary and stock lists in `components/landing/landing-styles.css`; login, register, one-message pages and the shared sign-in screen's title (`.auth-gate-title`) in `app/globals.css`.
- **CSS only, through `sp-*` classes in `components/discover-next/subpages.css`:** everything in phase 4, and phase 5 apart from the Academy. `sp-only` marks parts that show in the new look only. `sp-hit` gives a small control a 44px tap area on phones.

**The windows (2026-12-22):** sign in and sign up, the age check, Settings, profile, delete account, Ask Bull (side panel, `/tools/ai-chat`, chart panel, Why it moved), search, the fullscreen chart's bar and menus, and the not found, error and opening billing messages. CSS only, all in `app/windows-next.css` under `html.look-next`, through class hooks: `win` (any window), `win-auth`, `win-settings`, `win-search`, `bull-*`, `chart-*`, `quota-*`, `note-*`. Every dialog has `win` from `components/ui/dialog.tsx`, so a new one is in the new look without doing anything (create list, alert, paywalls, add, sell and import holdings, dividends, insider trades, release notes and the rest, checked 2026-12-22). The phone's More menu and the heatmap's stock sheet are styled there too. The one exception is `AdvancedChart.tsx`: the canvas needs hex, so it picks the Paper pair from the `look-next` class once, when it loads.
- Fixed on both looks: the sign-up window scrolls on short screens, the fullscreen chart's close button stays on screen on phones, Esc in a chart menu closes only the menu, Ctrl+K with Caps Lock on opens search, and Sold Positions shows the sale's own currency.
- Seen with a made-up user injected from the browser, never a real account: Settings, profile, delete account, age check and Ask Bull. No real chat message was sent. The error and billing messages were seen as copied markup, not by causing the error.

Fixed on both looks along the way: `/cookies` is readable, a final quiz that fails to save says so, the table page buttons have names for screen readers, fund amounts use one number format (`fmtUsd`), and page buttons no longer push the stock table sideways on phones.

At the switch: make the `html.look-next` rules the default, delete the old landing hero and the old branch of each `next` prop, move the three route copies onto their live addresses, and drop `sp-only` parts' hiding rule. Drop the prefix in `app/windows-next.css` too, and the `PAPER` check's `.look-next` in `AdvancedChart.tsx`.

The portfolio share picture (`lib/render/share-card.tsx`, served by `/api/og/share/[id]`) is in Paper for everyone, not behind `/next`: chat apps fetch it without the preview cookie. Same look as `app/opengraph-image.tsx`. At the switch, also delete `public/screenshots/` and `scripts/capture-landing-screenshots.js`: only the old upgrade page shows them.

Left:
1. Never checked with a real account: signed-in views (phase 5 was seen with sample data on a temporary page, since deleted), a real signup, Stripe checkout, connecting a broker, and a valid invite link. `/terms` is a Termly embed that does not load locally, so check it on the preview.
2. For David: the cookie policy says there are no analytics cookies, but the cookie banner offers optional analytics. The legal text was left alone.
3. Bull's picks are never called recommendations, tips or advice in any language (changed 2026-12-22, David's decision): no "valg", de/fr "Pick", es "selección", ja "ピック", zh "选股". The word is in `lib/i18n/glossaries`. Only the "this is not advice" lines keep the old words.
4. Hand-written, later runs keep them (not `--force`): the `pick*` texts named above, `courseFinalQuizSaveFailed` in de, es and fr, and the six zh `notifOpenTitle*` / `notifRecapTitle*` lines.

## What is left (2026-12-14)

The list below is the swap. With the new plan it happens once, at the switch, when every page is done.

1. ~~**David decides:** Paper and Night for the whole app, or only for Holdings at first?~~ The whole app (2026-12-15).
2. **The swap into `/holdings`, at the switch:**
   - Replace `app/holdings/page.tsx` with the new page. Keep the two currency rules above.
   - Remove the preview banner, and send `/holdings/next` to `/holdings`.
   - Move `DESIGN.md` section 8 into the main sections (or rescope it to Holdings).
   - Check that links into the page still land: `#dividends` (payday notifications), `#portfolio-health`, `?riskAnalysisId=`.
   - Delete the old components nothing else uses. Check each with grep first: the new page still imports parts of several, for example `DividendIncomeCard`, `HoldingsTable`, `TodayInsightCard` and `PortfolioRiskAnalysis`.
3. **Not tested yet:** a real phone (dragging a finger along the chart above all), a real brokerage connection, and a Pro account clicked through from top to bottom.
4. **At the next end session:** to `main`, with a changelog entry.
5. **After that:** the stock page in the same family.

## Ground rules

- **Remove no features.** Everything on today's `/holdings` stays: it is moved, merged or folded away. Pro gating stays exactly as it is.
- **Update `DESIGN.md` first**, in its own commit. This design deliberately changes three rules: (1) headings and big numbers use a serif (Newsreader, upright, whole headings, never single accent words); (2) the map fills boxes with pale gain/loss tints; (3) the page has a short first-visit motion sequence. Write the new rules down before code depends on them.
- Use the existing pieces: `formatCurrency` / `CurrencyCode` (`lib/currency/currency-conversion.ts`) for every amount, `useTranslation('holdings')` for every string (add keys, en and nb), `Skeleton`, `TermTooltip`, `ShareSheet`, `useUserSettings`.
- Numbers: tabular figures everywhere. Up and down always carry ▲/▼ or +/−, never colour alone.
- No em or en dashes in visible text.
- Respect `prefers-reduced-motion` for every animation listed below.
- One PR per phase. Typecheck, lint and test before each.

## Phase 1: Paper and Night as the app's light and dark themes

Replace the current white `:root` and black `.dark` values in `app/globals.css` with Paper and Night. Map the board's variables onto the shadcn names we already use:

| Board variable | Our token |
|---|---|
| `--bg` | `--background` |
| `--surface` | `--card`, `--popover` |
| `--ink` | `--foreground`, `--card-foreground`, `--primary` |
| `--body` | new `--body` (secondary text) |
| `--mu` | `--muted-foreground` |
| `--line` / `--line2` | `--border` / new `--border-subtle` |
| `--chip`, `--seg`, `--segOn` | `--muted`, `--secondary`, new `--segment-on` |
| `--up` / `--dn` | new `--gain-text` / `--loss-text` (text-safe shades) |
| `--upS` / `--dnS` | `--gain` / `--loss` (strokes, bars, dots) |
| `--warn` / `--info` | `--neutral` / new `--info` |
| `--glowUp` / `--glowDn` | unused after phase 2 (the light is computed) |

- Add Newsreader with `next/font/google` (weights 400 and 500, optical size axis) as `--font-display`. Geist and Geist Mono stay for the interface and tables.
- The faint paper grain (`.bp4-paper::before`) is optional; put it behind a class so it can be turned off.
- This changes the whole app, not just Holdings. Check contrast on the busiest other pages (Discover, a stock page, Academy) before merging. Our current `--muted-foreground` comment explains why 0.52 was chosen on white; re-measure on ivory.
- Theme switching keeps using `ThemeProvider` and the existing user setting. Fade `background-color` and `color` over 0.6s on switch.

## Phase 2: the top of the page

Replace `PortfolioDashboard`'s four KPI cards and `TodayInsightCard`'s current layout with one hero. Same data, new shape:

1. **Header row:** "My Holdings", market status pill (reuse the logic behind `LiveIcon` / `OvernightBadge`: Live, Pre-market, Overnight, Closed, plus new **Delayed**), and Connect brokerage (Pro).
2. **Greeting:** "Good afternoon, {name} · Monday, December 14".
3. **Headline:** "You're up ▲ 1.12% today." in Newsreader 66px desktop / 40px phone. The percentage is a rolling counter: each digit is a column of 0 to 9 that slides to its value (`transform` 1.1s `cubic-bezier(.16,1,.3,1)`), starting from 0 on first render and rolling again on each price update. Pre-market reads "before the open", overnight "overnight". On a down day "You're down ▼ …".
4. **One line under it:** what the change is compared with and how fresh the prices are ("Since yesterday's close, using pre-market prices that update every 3 seconds.").
5. **AI insight** (from `TodayInsightCard`'s data): "Bull noticed" label, a 30px sparkle badge, the insight in the display font at 20px, then "Ask a follow-up", "Another insight", "Read today's brief" (link to the Daily Brief) and a trust line: "Based on your holdings and the last 30 days of prices. AI can get things wrong, so check before you act." Motion: the badge's ring spins once (1.3s), then the words fade from `blur(5px)` to sharp, 45ms apart, starting at 700ms; the buttons and trust line fade in after the last word. Keep the current free/Pro rules for how many insights a user sees.
6. **Locked Pro fact** (the "Where most of your money sits" teaser) becomes a small chip with a lock; clicking it shows the existing upgrade message and "See it with Pro".
7. **Numbers line** (replaces the four cards): Worth now, Today (with the share button opening `ShareSheet`), Total gain, What you paid. Display font 28px, thin dividers, no boxes, `TermTooltip` on each label. Worth now notes "shown in NOK" when the display currency is not USD.
8. **Headline light:** a radial gradient centred behind the percentage (measure the element, don't hardcode), from `sc6`:
   - `m = |pct| < 0.05 ? 0 : min(|pct| / 3, 1) ^ 0.8`
   - radius `240 + 320·m` px
   - alpha: up light `0.14 + 0.66·m`, up dark `0.14 + 0.62·m`, down light `0.10 + 0.40·m`, down dark `0.10 + 0.36·m`
   - colours: up light `oklch(0.85 0.11 152)`, up dark `oklch(0.56 0.14 163)`, down light `oklch(0.86 0.07 30)`, down dark `oklch(0.5 0.12 25)`
   - fades in over 1.4s after a 0.9s delay, as the counter lands. At 40% strength when prices are delayed, hidden while loading.

## Phase 3: the chart/map stage

Merge `PortfolioPerformanceChart` into one stage with a new map:

- Two-option toggle with a sliding thumb ("Over time" / "Today's map"). The two views crossfade (`opacity` 0.35s). Save the choice per user.
- **Chart:** the line draws in on load and when the range changes (`pathLength=1`, `stroke-dashoffset` 1 to 0 over 1.1s). Hovering or dragging shows the date and value in a readout above. The S&P 500 benchmark becomes a "Compare with S&P 500" button drawing a dashed line on the **same** y-scale. Show only the ranges the account has data for; hide 3Y, 5Y and 10Y until it is old enough.
- **Map:** a treemap of holdings plus cash, sized by value, tinted by today's move (pale, max about 36% mix into the card colour), every box with ▲/▼ and the percentage, logo top-left. Hover or tap fills the readout ("NVIDIA ▲ +3.81% · +$203.73 today, worth $5,549.73"). On switching to the map, boxes fade and scale in from 0.94, 35ms apart.
- **Fewer than 4 holdings:** hide the toggle, show the chart, and say "The map appears once you own 4 holdings".
- Logos: the existing `/api/logo/[ticker]` route, falling back to the first letter.

## Phase 4: What you own

Rework `HoldingsTable`:

- Toolbar: search, **Simple / Detailed** switch (save per user), **More** menu (Import CSV or PDF via `CSVImportModal`, Export (Pro), Add cash via `CashBalanceDialog`), and Add holding.
- Simple columns: holding (logo, ticker, name), value, today, total gain, share (thin bar + %), 30-day sparkline, ⋯ actions. Detailed adds quantity, average paid and price.
- Clicking a row opens it in place: you own, paid on average, price now, total gain since you bought, and buttons for Why did it move? (AI), Buy or sell, Set alert. The row's name is a real button; the ⋯ actions button stops the row toggle.
- Price ticks tint a row for 0.7s, at most every 3s. Cash row with Edit, then an "Add holding" row.

## Phase 5: "Your portfolio, up close"

One calm grid of cards, each opening with one plain sentence. Details open on click. Order: **This week** (`PerformanceCalendarCard` as a Mon to Fri strip plus week total, with that week's dividends, rate decisions and earnings for the user's holdings listed below), **Dividends** (`DividendIncomeCard`: next payday sentence, 3 rows with logos, Dividend Calculator link), **Portfolio health** (`PortfolioHealthCard`: the HealthBloom, "93 out of 100, grade A" and one sentence; the five bars open on click), **Your mix** (`HoldingsPieChart` as one stacked bar plus a legend), **Risk check** (Pro, full width, `PortfolioRiskAnalysis`: score, why to re-run, past checks collapsed). The card text must come from the user's holdings, never fixed examples.

## Phase 6: states

- **Delayed prices** (for example a Twelve Data 503 or credits running out): freeze the last good prices, set the pill to amber "Delayed", say how old the prices are in the line under the headline, dim the hero numbers slightly and the light to 40%.
- **Loading:** `Skeleton` shimmer in place of the headline percentage, the four numbers, the insight, the chart or map, and the table rows. Keep the layout identical so nothing jumps.
- **First visit of the day vs later:** the full sequence (counter roll, light, line draw, word reveal, map boxes) plays on the first visit of the day only. Later visits render settled. Store the date of the last full play in `localStorage`.
- **Reduced motion:** everything renders in its final state with no movement.
- **Empty account:** keep the current empty state for now (see board round 2, 2c, for a later redesign).

## Phase 7: phone

Same page in one column at 390px (board 5f): the 4 numbers become a 2×2 grid, the headline is 40px and the insight text 17px, holdings are compact rows that open in place, the cards stack in the same order, and the header is title, pill, currency, theme and +.

## Open decisions (ask David)

- Paper and Night for the whole app, or for Holdings only at first?
- Norwegian formatting: `formatCurrency` should give "145 743,35 kr" in `nb`. Confirm it does before shipping NOK.
- Keep the paper grain?
- Which insights the free tier gets each day.
