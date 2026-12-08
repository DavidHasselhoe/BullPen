# US 23/5 trading: what changed and what BullPen has to adapt

_2026-12-08. From David's Notion to-do (Bugs): "US Markets now trade 23 hours a day… at which session do we determine the 'end' to trigger notifications?"_

## Short answer

- **It is live.** Nasdaq and NYSE Arca (plus Cboe EDGX, MEMX and 24X) opened their first overnight session on **Sunday 2026-12-06 at 9:00 PM ET**.
- **The end of the day stays at the 4:00 PM ET close.** The regular session and the closing auction did not change, and the official close is still the closing cross. Notifications, the daily % change, `daily_closes` and the Daily Brief should all keep using that close. Details in section 3.
- **Our data has no overnight prices.** TwelveData serves pre-market and after-hours only, so in our data 8 PM to 4 AM ET looks the same as before. Nothing breaks. The overnight move shows up as a jump at the 4:00 AM bar.
- **Changes made today:** first some copy fixes (section 5). Then, on David's go-ahead, an "Overnight" session label with a visible "no overnight prices yet" disclosure on every page that names the session (section 6).

## 1. Findings

| What | Detail | Source |
|---|---|---|
| Venues | Nasdaq Stock Market and NYSE Arca went 23/5. Cboe EDGX, MEMX and 24X moved to the same schedule. Nasdaq Texas, PSX and the options markets kept their old hours. NYSE (the main board) did not change its regular hours, but NYSE says any US-listed stock can trade in Arca's longer session. | [StockAnalysis/Reuters, 2026-12-07](https://stockanalysis.com/news/nasdaq-nyse-arca-start-23-hour-trading/), [Free Press Journal](https://www.freepressjournal.in/business/nasdaq-plans-23-hour-trading-day-from-december-2026-to-meet-growing-global-demand-for-us-stocks), [Skadden](https://www.skadden.com/insights/publications/2026/10/nyse-arca-and-nasdaq-to-launch-extended-trading) |
| Week | Sunday 9 PM ET to Friday 8 PM ET | [StockAnalysis](https://stockanalysis.com/news/nasdaq-nyse-arca-start-23-hour-trading/) |
| Sessions (ET) | Overnight 21:00 to 04:00 (Nasdaq stops at 03:55), pre-market 04:00 to 09:30, regular 09:30 to 16:00, post-market 16:00 to 20:00, then a 20:00 to 21:00 pause Monday to Thursday. Open orders are cancelled at 4 AM. | [Nasdaq 23/5](https://www.nasdaq.com/23-5-trading), [Simpson Thacher](https://www.stblaw.com/?p=204125) |
| Official close | Unchanged. The 16:00 closing auction still sets the official close. | [StockAnalysis](https://stockanalysis.com/news/nasdaq-nyse-arca-start-23-hour-trading/) |
| Trade date | Trades from 21:00 to midnight ET carry the **next** trading day's date. Trades from midnight to 20:00 carry the current day's date. | [Nasdaq Trader ETA2026-46](https://www.nasdaqtrader.com/TraderNews.aspx?id=ETA2026-46) |
| Holidays | Nasdaq opens at 21:00 on some Monday to Thursday exchange holidays, ahead of the next trading day. | [CryptoBriefing](https://cryptobriefing.com/nasdaq-23-hour-stock-trading-sec/) |
| SIP | The SEC approved the CTA/UTP plan amendments on 2026-07-01 so the consolidated tape covers the overnight session, with a one-hour pause. Target date 2026-12-06. | [SEC 34-105780](https://www.sec.gov/files/rules/sro/nms/2026/34-105780.pdf), [SEC 34-105779](https://www.sec.gov/files/rules/sro/nms/2026/34-105779.pdf), [Sidley](https://www.sidley.com/en/insights/newsupdates/2026/09/sec-roundtable-highlights-key-considerations-for-24-hour-trading) |
| Liquidity | Thin. NVDA traded about $900M in the first night. One SEC analysis puts overnight volume at about 0.9% of average daily volume. Overnight orders must be limit orders. | [Yahoo Finance](https://finance.yahoo.com/markets/stocks/articles/23-5-trading-arrives-nasdaq-233700313.html), [Le Private Banker](https://leprivatebanker.com/2026/12/07/wall-streets-23-hour-trading-day-opens-on-nasdaq-and-nyse-arca-with-tech-stocks-taking-most-of-the-overnight-flow/) |

### TwelveData

- TwelveData's docs (updated 2026-11-25) list real-time extended hours for the US as 07:00 to 20:00 ET, and historical extended hours as 04:00 to 20:00 ET. This covers `prepost=true` on `/time_series`, `/quote`, `/price` and `/eod`. The docs say nothing about an overnight session or 24/5. [Pre/post market data](https://support.twelvedata.com/en/articles/5195429-pre-post-market-data)
- **Measured on 2026-12-08** with one call costing 1 credit (`api-credits-used: 1`): `/time_series?symbol=NVDA&interval=15min&prepost=true` from 2026-12-07 15:00 to 2026-12-08 10:00. The bars stop at 19:45 and start again at 04:00. **There are no overnight bars**, although the overnight session ran that night. The 04:00 bar opened at 134.14, against 130.19 at 19:45, so the whole overnight move lands on the first pre-market bar.
- Not measured: what `/quote?prepost=true` returns while the overnight session is running (it would need a call between 21:00 and 04:00 ET). We expect `extended_price` to be the last after-hours print, but that is not confirmed. Worth one 1-credit call some evening.

## 2. Places in the app that assume the old hours

None of these break today, because our data has no overnight session. The list says what each place assumes, and whether it matters.

**Session and clock logic.** Every one of these treats 20:00 to 04:00 as "closed". That still matches our data, so leave them.
- `lib/cache/redis-cache.ts:116` `getMarketSession()`, and `:133` `candleTtlSeconds()`, which gives a 300 s TTL when closed. Still right: no new bars arrive overnight.
- `lib/twelvedata/twelvedata-client.ts:770` `isExtendedHoursET()` and `:794` `isOutsideRegularSessionET()`
- `lib/market-data/trading-day.ts:89` `marketCloseMinutesET`, `:100` `sessionDateET` (calendar ET date), `:122` `isPreMarketET`, `:137` `tradingMinutesET`, `:151` `secondsUntilNextOpenET`
- `hooks/use-trading-session.ts:12` (client: `pre-market | regular | after-hours | closed`)
- `app/api/market/heatmap/stream/route.ts:27` (heatmap SSE session)
- `lib/market/market-status.ts` (`useMarketStatus`, the "opens in" countdown on Home)
- `lib/market-data/seed-prices.ts:67,144`, `lib/market-data/last-price-cache.ts:27`, `lib/market-data/extended-hours-spikes.ts:23`, `app/api/watchlist/sparklines/route.ts:69`, `lib/holdings/today-sparkline.ts:19,122` (all classify by `HH:MM` against 04:00 / 09:30 / 16:00 / 20:00)

**Latent risk if we ever get overnight prints.** `sessionDateET()` and every `datetime.slice(11,16)` classifier put a 21:00 to 23:59 print on today's calendar date, but the exchanges assign it to **tomorrow's** trade date. They would also label it after-hours. If we add an overnight source, the first fix belongs in `sessionDateET` and the `HH:MM` classifiers, not in each caller. We do not need it today.

**Notifications and scheduled work.** All of these are anchored to the regular session. Keep them as they are (section 3).
- `check-user-alerts` (QStash `*/5 9-16` NY) runs only 09:35 to 16:05: `app/api/cron/check-user-alerts/route.ts:40`
- `check-price-moves` at 09:35 (open) and 16:05 (close recap plus 5%+ movers): `app/api/cron/check-price-moves/route.ts:5`
- `record-daily-closes` (10:15 NY, yesterday's official close), `market-movers-daily` (21:30 UTC), `generate-daily-brief` (06:30 UTC; the prompt has an "Overnight + premarket context" section at `app/api/cron/generate-daily-brief/route.ts:556`, which today means futures and overseas markets): see `docs/agent/scheduled-work.md`

**UI copy.**
- Heatmap badge "Market Closed" from 20:00 to 04:00: `app/tools/heatmap/HeatmapClientPage.tsx:196`. **Wrong since 12-06** on weeknights. Fixed (section 5).
- Home "US market opens in 9h" / "closes in": `lib/i18n/locales/en/discover.json:70`. Still true, since it means the regular session. Left as is.
- Screener "Live price unavailable until the market reopens" / "Day change % (previous trading day's when the market is closed)": `lib/i18n/locales/en/tools.json:518,539`. Slightly loose overnight, because the market is trading and only our price is missing. Left for David (section 6).
- Landing FAQ "pre-market and after-hours prices are included": `components/landing/faq-data.ts:18`. Still true. It does not say overnight is missing.
- Commodity status copy (`stock.json:660`) is for futures and does not change.

**Bull.** `lib/ai/systemPrompt.ts` says nothing about market hours. The quote tool (`lib/ai/tools.ts:1383`) labels prices `regular | pre-market | after-hours | closed`, and `get_technicals` described an off-session price as "market closed now". Fixed (section 5).

**Academy.** None of the 190 lessons, 161 daily challenges, quizzes or glossary rows in the live DB mention after-hours windows (checked by SQL). The only text that does is the generation topic for `when-price-jumps` (`lib/academy/academy-roadmap.ts:382`), and that lesson has not been generated yet. Updated (section 5).

## 3. Recommendation: when does the trading day end?

**Keep the regular-session close at 4:00 PM ET (1:00 PM on half days) as the end of the day** for notifications, the daily % change, `daily_closes`, the portfolio recap and Why Today. Reasons:

1. **The official close did not move.** The 16:00 closing auction still sets the official close. Index levels, fund prices, broker statements and every news headline ("NVDA closed up 2%") use it. If our "today" ended anywhere else, it would disagree with everything the user reads.
2. **The trade date is not a calendar day any more.** A trade at 22:00 Monday belongs to Tuesday's trade date. Ending "today" at midnight or 20:00 would be wrong one way or the other. The 16:00 close is the only boundary that every venue, the SIP and the press agree on.
3. **Overnight is thin.** At about 1% of daily volume, with limit orders only, overnight prints are noisy. Firing a "down 5%" alert on one would mislead the beginners BullPen is built for. This is the same reason `check-user-alerts` already skips the extended hours.
4. **We have no overnight data**, so we could not do anything else anyway.

What 23/5 adds is a story about the **gap**: the change from the 4 PM close to the next open now partly happens on a real tape at night, not only in futures. If we ever show overnight prices, show them the way we show pre-market today: a separate labelled line ("Overnight +1.2%") measured from the last close. Never fold them into the day's change.

## 4. Credits spent

1 TwelveData credit (the NVDA `/time_series` check above).

## 5. What changed today (on `preview`)

- **Heatmap badge**: "Market Closed" became "Not live" in en, de, es, fr, ja, no and zh (`heatmapMarketClosed`, `tools.json`). Weeknight overnight is no longer closed, but we have no live prices then. "Not live" is true at weekends and during the 8 to 9 PM pause. On weeknights it is now replaced by the Overnight pill (section 6). The qa pseudo-locale is generated, so it is left for the next `i18n:pseudo` run.
- **Bull, `get_live_quote` description** (`lib/ai/tools.ts`): it now says Nasdaq and NYSE Arca trade overnight from 9 PM to 4 AM ET on Sunday to Thursday nights, that the quote has no overnight prices, and that on those nights Bull must not say the market is closed or that a stock cannot be traded. It should say the price is the last after-hours trade.
- **Bull, `get_technicals` `priceSource`**: "market closed now" became "outside regular hours now".
- **Academy topic for `when-price-jumps`** (`lib/academy/academy-roadmap.ts`): it now mentions the overnight session, so the lesson will be right when it is generated.
- **`docs/agent/twelvedata.md`**: notes that TwelveData has no overnight session (measured), so the "closed" TTL rule still holds.

## 6. Decisions (David, 2026-12-08: "always display what the current trading session actually is", plus a visible disclosure while we have no overnight data; "perform all other decisions")

1. **Overnight label: built.** `isOvernightSessionET()` (`lib/market-data/trading-day.ts`) is the single rule: 21:00 to 04:00 New York, only leading into a trading day. That means Sunday night to Thursday night, never the night before a full-day holiday, and the 20:00 to 21:00 pause stays closed. `npm run test-overnight-session` checks 17 cases (DST, Thanksgiving, Christmas Eve, Friday night). `getSessionState()` now returns `'overnight'`. Data code treats it like `'closed'`: every data check compares against `'regular'` or `'pre-market'`. "Last session" wording goes through `isLastSession()`. Labels use `useIsOvernight()`, which is false on the server and during hydration, so the server HTML (rendered on the server's clock, or cached) never disagrees with the client's first render.
   - Where it shows, as a blue "Overnight" status pill plus the disclosure "Overnight trading is open until {time}. BullPen doesn't have overnight prices yet, so you're seeing the last after-hours prices." `{time}` is 4:00 AM New York in the reader's own clock. Home header (the market line reads "Regular trading opens in 5h"), My Holdings header, Watchlist header, Heatmap badge, Screener session indicator, and the stock page price panel (US stocks and ETFs only; crypto, commodities and forex trade around the clock). Component: `components/market/OvernightNotice.tsx`, strings `overnightBadge` / `overnightNotice` in `common.json` (7 languages).
   - Found and fixed on the way: `StockPricePanel` read the asset page's slug (`BTC-USD`) as a stock, so `allDay` was false for crypto and commodities. That affected the "last session" date check and the delayed-quote check, as well as the new notice. It now uses `slugToSymbol` first.
   - Verified in a browser with the clock faked to 22:30 New York: all six surfaces show the pill and notice, Bitcoin's page does not, and the new code causes no hydration errors.
2. **Overnight data source.** I did not sign up for a paid feed. Message for David to send to TwelveData (support@twelvedata.com or the in-app chat):

   > Subject: Overnight (23/5) US equities session: coverage plans and API behaviour
   >
   > Hi Twelve Data team,
   >
   > We run BullPen (bullpeninvest.com), an investing app for retail investors built on your API (Venture plan). We use `/quote` and `/time_series` with `prepost=true`, `/batch` for quotes, `/eod`, and the WebSocket stream for live prices.
   >
   > Since Sunday 2026-12-06, Nasdaq, NYSE Arca, Cboe EDGX, MEMX and 24X run an overnight session from 21:00 to 04:00 ET (with a 20:00 to 21:00 pause), and the SIPs disseminate it. On our side the API stops at 20:00 ET today. For example, `/time_series?symbol=NVDA&interval=15min&prepost=true` for the night of 2026-12-07 returns a 19:45 bar and then the 04:00 bar, so the whole overnight move lands on the first pre-market bar. We now label the overnight session in our app and tell users we do not have its prices yet, and we would like to know what to plan for.
   >
   > Coverage
   > 1. Do you plan to carry overnight (21:00 to 04:00 ET) prints, and if so roughly when?
   > 2. Which endpoints would include them: `/quote`, `/price`, `/time_series`, `/eod`, `/batch`, the WebSocket stream?
   > 3. Will it be on the Venture plan, and will it cost more credits per call than today?
   > 4. Will the data come from the consolidated tape (SIP) or from particular venues, such as Nasdaq, NYSE Arca or Blue Ocean?
   >
   > How it will be exposed
   > 5. Will overnight data be opt-in (a new parameter or session value) or included automatically in `prepost=true`? We would much prefer opt-in, or at least advance notice with a date, because our parsing assumes extended hours means 04:00 to 20:00 ET.
   > 6. Will bars and quotes say which session they belong to (pre, regular, post, overnight)?
   > 7. Your docs say real-time extended hours cover 07:00 to 20:00 ET and historical data 04:00 to 20:00 ET. Is 04:00 to 07:00 real-time available on Venture today?
   > 8. With `prepost=true` volume is not returned. Will overnight bars have volume?
   >
   > Dates, closes and daily bars
   > 9. The exchanges give trades from 21:00 to midnight ET the next trading day's trade date. How will `datetime` on `/quote` and on intraday bars handle those prints: calendar date or trade date?
   > 10. Will `close` on `/quote` and `/eod`, and the daily bar's close, stay the official 16:00 closing auction price? Will daily (1day) bars include overnight trading in their open, high, low and volume, or only the regular session?
   > 11. On `/quote` during the overnight session, will `extended_price`, `extended_change`, `extended_percent_change` and `extended_timestamp` reflect overnight prints? Which close is `extended_change` measured from: the session that just closed, or the previous one? What will `is_market_open` return?
   > 12. Will `/market_state` and the exchange schedule data show the overnight session, including the nights before and after market holidays?
   >
   > Data quality
   > 13. Overnight volume is thin (about 1% of the day's volume, limit orders only). Will you filter outlier or odd-lot prints in overnight bars the way you do for the other sessions?
   >
   > If any of this is already on a roadmap or changelog page, a link is plenty. Thanks a lot for your help.
   >
   > Best regards,
   > [Your name]
   > BullPen

   **TwelveData's answer (2026-12-08):** overnight data will be a **separate paid add-on**. It is still in development, with no details or date yet, and it will **not** be included in the regular plans (so not in Venture). They will tell us when it is available. Until then the overnight label and the "no overnight prices yet" disclosure stay as they are. When the add-on launches, weigh its price against the value: overnight is about 1% of daily volume, so for beginners it is mostly a gap explainer, not a trading feed. Buying it would also bring the trade-date fix from section 2 (`sessionDateET` and the `HH:MM` classifiers).

3. **Screener tooltips: reworded** in all 7 languages, so they are true at any hour: "Last known price. No live price right now" instead of "until the market reopens".
4. **Landing FAQ: added** "Overnight trading (9 p.m. to 4 a.m. New York time) is labeled in the app, but its prices are not shown yet." (`components/landing/faq-data.ts`, English only like the rest of the FAQ).
5. **Evening `/quote` check: scheduled.** `scripts/check-overnight-quote.ts` makes one 1-credit call. A one-time scheduled task (`bullpen-overnight-quote-check`, tonight 21:45 New York / 03:45 Oslo) runs it during the overnight session and appends the result to this report as section 7. It runs only if the Claude app is open and the computer is awake.
6. **No schedule changes.** Every cron and QStash job stays anchored to the 16:00 close.

### Follow-ups noticed, not done
- `useTradingSession()` seeds its state from the clock on both server and client, so the existing pre-market and Live pills on Holdings and Watchlist can cause a hydration mismatch when the server HTML is from another minute or session. It is rare in practice (it showed up only with a faked browser clock). The fix is the `useIsOvernight()` pattern, but that hook also feeds query keys (`prepost`), so changing it needs care to avoid a double fetch on load.
- The qa pseudo-locale needs `npm run i18n:pseudo` for the new keys. Another session had uncommitted qa files, so I left it alone.
