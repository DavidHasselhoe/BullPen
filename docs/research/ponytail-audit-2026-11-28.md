# Ponytail audit, 2026-11-28

Whole-repo scan for over-engineering. Follows `ponytail-audit-2026-11-07.md`. Lists findings only, applies nothing.
Scope: complexity only. Bugs, security and performance go to a normal review.

How it was scanned: an import graph over all 1,384 tracked TS/TSX files (orphan files), a token index of every
exported name in `lib/`, `components/`, `hooks/`, `content/` (exports nobody else references, then the in-file use
count to separate dead from merely over-exported), an importer count per dependency, an unreferenced-route scan of
`app/api/**/route.ts` against client code, scripts, `vercel.json` and workflows, and targeted reads.

Headline: the tree is in good shape. One orphan file, every dependency is imported, and the dead code that is left
sits in a few clusters.

## Findings, biggest cut first

1. `delete:` `addSecurityHeaders()` wrapped around 560 API responses in 125 route files. `next.config.ts` `headers()` already sets the same headers on `/:path*`, API routes included, at no compute cost. The route copy also sends its own CSP with `'unsafe-eval'` on JSON, which does nothing there. Replacement: unwrap the responses and delete the function. [lib/security/api-security.ts:169, app/api/**]
2. `delete:` Four copies of the `impeccable` skill (~21 MB each, 250 tracked files between them, already drifted apart). Keep `.claude/skills/impeccable` (Claude Code) and the `.agents` copy that CLAUDE.md links to, or point CLAUDE.md at one. Drop `.cursor/` and `.github/` unless Cursor/Copilot are really used. Was D3 on 11-07. [.cursor/skills/impeccable, .github/skills/impeccable]
3. `delete:` Dead feature paths in the vendored chart kit. No `ProjectionLine` or `ReferenceArea` component exists, and `ChartLegendHoverProvider` is never mounted, so every consumer gets the noop default. Replacement: nothing. Cut `projection-config.ts`, `projection-utils.ts`, `reference-area-config.ts`, `reference-area-registration-context.tsx`, `chart-legend-hover.tsx`, plus the projection/reference-area branches in `time-series-chart-shell.tsx`, `bar-chart.tsx`, `x-axis.tsx` and the legend-dim checks in `bar.tsx`, `series-markers.tsx`, `series-hover-dim.tsx`. ~-430 lines. [components/charts/]
4. `delete:` Unused movers chain in the TwelveData client: `getTopMovers` (no callers) → `getMarketMovers` → `getTopMoversForSymbols`, `MEGA_CAP_TICKERS`, `POPULAR_STOCKS`, `MarketMover`, `TopMovers`. Movers now come from `lib/market-data/index-movers.ts`. ~-150 lines. [lib/twelvedata/twelvedata-client.ts:222-265, 734-855]
5. `delete:` Types for tables no code queries: `signals`, `filings`, `filing_sections`, `financial_metrics`, `ai_insights`. 16 exports in `database.ts` have zero importers (`Signal*`, `Insert*`/`Update*` for those tables, `FilingType`, `SectionType`, `InsightType`, `ProcessingStatus`), and the same tables sit in the hand-written `Database` type. ~-195 lines. [lib/types/database.ts, lib/supabase/types.ts:29-63]
6. `delete:` Still-open decisions from 11-07, all unreferenced today: `/api/academy/explain` (183 lines, D4), `/api/admin/refresh-fundamentals` (119, D6), `lib/discord/bot-message.ts` (66, D5, the only orphan file in the repo). Your call: delete, or say what they are kept for. ~-368 lines.
7. `yagni:` `recharts` (10 files) next to the vendored visx kit + `lightweight-charts`. Two SVG chart stacks for the same job. Replacement: the visx kit already does line, area and bar. Pie and the heatmap treemap are the real gaps. -1 dep, large effort, so last in line. Was D2. [app/tools/*, components/picks, components/stock/FinancialsTrendChart.tsx, …]
8. `shrink:` Hand-rolled `1e12 → T / 1e9 → B / 1e6 → M` ladders in 10 files (`fmtMarketCap`, `fmtCap`, …) while 8 places already use `Intl.NumberFormat(…, { notation: 'compact' })`. Replacement: one `fmtCompactUsd` in `lib/currency/format.ts` on top of Intl. ~-40 lines. [components/watchlist/WatchlistTable.tsx:56, components/screener/screener-columns.tsx:13, lib/ai/picks/ground-candidates.ts:308, lib/ai/risk-analysis-prompt.ts:133, …]
9. `yagni:` Thin wrappers in api-security. `validateTickerParam` is `if (!t) error; return validateTicker(t)`, `validateSearchQueryParam` has one caller, and `requireAuth` (one caller, heatmap) duplicates `withAuth`. Replacement: call `validateTicker` / `validateSearchQuery` directly, wrap the heatmap handler in `withAuth`. ~-30 lines. [lib/security/api-security.ts:80-128]
10. `delete:` Dead helpers, zero references anywhere, scripts included: `rateLimit()` (sync in-memory, "backward compatibility" for callers that no longer exist), `toolUxEnglishStrings()`, `planCopyEnglish()`, `isOldEnough()` (the age gate itself is `checkDateOfBirth`, unaffected). ~-35 lines. [lib/security/rate-limiter.ts:128, lib/ai/tool-ux.ts:135, lib/billing/plan-copy.ts:17, lib/auth/age-gate.ts:72]

Not worth acting on: ~470 exported types/props/constants that are only used inside their own file. Dropping the
`export` keyword changes no behaviour and saves no lines. Local `fmtPct` / `fmtPrice` / `fmtDate` copies (7, 6, 5) differ
in sign glyph, decimals and null text on purpose per surface, so merging them is churn, not a cut.

Doc drift noticed in passing: CLAUDE.md says `lib/security/rate-limit.ts`, the file is `rate-limiter.ts`.

net: -1,450 lines (plus ~42 MB of duplicated skill files), -1 dep possible.

## Applied (2026-11-28, same day)

Items 1, 3, 4, 5, 9 and 10. 152 files, +782 / -1,753 (net -971). Not committed yet. Items 2, 6, 7 and 8 are still open.

- 1: a codemod unwrapped all 560 `addSecurityHeaders(...)` calls. Multi-line calls keep their parentheses, so no
  `return` ends up on a line of its own. The function is deleted. Checked on the dev server: `X-Frame-Options` and the
  CSP still arrive on API responses, from `next.config.ts`.
- 3: deleted `projection-config.ts`, `projection-utils.ts`, `reference-area-config.ts`,
  `reference-area-registration-context.tsx`, `chart-legend-hover.tsx`, plus their branches in the shell, bar chart,
  context, x-axis, bar, series-markers, series-hover-dim, area and line. Stock page price chart, hover tooltip and
  volume bars render with no console errors.
- 4, 5: movers chain and dead table types removed. `lib/supabase/types.ts` was importing `Filing`/`FilingSection`,
  which no longer existed.
- 9: callers use `validateTicker` / `validateSearchQuery` directly. `validateSearchQuery` now treats an empty query as
  valid, which was the wrapper's behaviour. Heatmap my-stocks checks the session inline, so the S&P mode stays public
  and doesn't read the session.
- Verification: lint clean on every changed file. `tsc` on a clean HEAD checkout gave 609 errors, the working tree
  607 (no new errors; a few old ones changed wording because routes now return typed `NextResponse`).
  `npm run smoke-writes` passes. Route spot checks: `/api/stock/AAPL` 200, `/api/stock/$$$` 400,
  `/api/search?q=` 200 `[]`, heatmap my-stocks signed out 401.
- 2 (same day, later): deleted `.cursor/skills/impeccable` and `.github/skills/impeccable` (58 tracked files each,
  ~42 MB), plus the impeccable agents and hooks in both folders, which only ran those copies. Dropped the three
  `.github/*` ignores from `eslint.config.mjs`. Kept: `.claude/skills/impeccable`, `.agents/skills/impeccable`,
  `.github/workflows`, `.cursor/rules` and the other Cursor skills. Not committed yet.
