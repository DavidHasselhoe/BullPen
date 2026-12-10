/**
 * Shared screener-stats fetch/upsert pipeline.
 *
 * Used by:
 *  - the daily refresh cron (app/api/screener/refresh) to populate the
 *    actively-tracked universe,
 *  - the screener GET route (app/api/screener) to lazily fetch any ticker a
 *    user references (holdings / watchlist / custom views) that isn't cached
 *    yet, and
 *  - the "My Stocks" heatmap route (app/api/tools/heatmap?mode=my-stocks) for
 *    the same reason.
 *
 * One TwelveData /statistics batch POST = ~53 credits per symbol, reserved
 * against the shared cron credit budget (lib/twelvedata/credit-budget.ts)
 * per chunk before it fires — this covers all three callers above uniformly,
 * since only the cron used to reserve for this externally. At CHUNK_SIZE=5
 * that's 265 credits, comfortably inside the 400-credit share, so the
 * reservation is always actually grantable.
 *
 * This function NEVER fetches income / balance / cash-flow live. It reads
 * them from the shared market_data_cache and nothing else. That restriction
 * is the whole point, so it is worth stating plainly:
 *
 *   Those three endpoints cost ~101 credits each on this plan (~303 per cold
 *   symbol), measured live against TwelveData's /api_usage endpoint. A
 *   5-symbol chunk therefore needs 265 + 5x303 = 1,780 credits, against a
 *   400-credit share. That reservation can never be granted, so every attempt
 *   timed out and fired anyway — 1,780 credits inside ~45 seconds, of which
 *   the budget bucket recorded 366. This produced multi-hour spike clusters
 *   of 350-2,050 credits/min against the 610/min plan cap (the variance being
 *   simply how many of the 5 symbols happened to have cold financials), and
 *   survived three rounds of tuning batch sizes, TTLs, and concurrency
 *   because none of those addressed the unsatisfiable reservation.
 *
 * Warming financials is therefore owned solely by the dedicated, correctly
 * paced phase in app/api/cron/prefetch-market-data/route.ts (?phase=financials),
 * which fetches ONE symbol per HTTP call and reserves its full 303 credits
 * up front — a reservation that always fits, 65s apart, across the same
 * screener universe. Both write the same `financials:<sym>:*:quarterly` cache
 * keys, so the health scores computed here pick the data up automatically.
 *
 * A symbol whose financials aren't warmed yet is reported `degraded`, which
 * makes fetchAndUpsertScreenerStats keep that ticker's previously persisted
 * health score rather than overwrite it with one computed from nothing.
 */

import { createServerClient } from '@/lib/supabase/client';
import {
  batchFetch,
  isInvalidSymbolMessage,
  sanitizeDividendYield,
  plausiblePriceToBook,
  plausibleForwardPe,
  plausibleProfitMargin,
  type CompanyStatistics,
  type IncomeStatementPeriod,
  type BalanceSheetPeriod,
  type CashFlowPeriod,
} from '@/lib/twelvedata/twelvedata-client';
import { getCached, getCachedStale } from '@/lib/cache/market-data-cache';
import { computeHealthScore, crossedGradeWithBuffer, healthColumns, scoreToGrade, quartersMakeAYear, HEALTH_SCORE_METHOD } from '@/lib/finance/health-score';
import { readAnnualStatements } from '@/lib/finance/get-health-score';
import { recordHealthScoreSnapshot, findQuarterlyHealthChanges, type CurrentQuarterScore } from '@/lib/finance/health-score-history';
import { normalizeSector } from '@/lib/finance/sector-benchmarks';
import { fixForeignValuation } from '@/lib/currency/latest-rates';
import { waitForCronCreditBudget } from '@/lib/twelvedata/credit-budget';
import { MARKET_CAP_PROMOTION_FLOOR, dropDelistedTickers } from '@/lib/market-data/screener-universe';
import { getTickerOverride, NAME_FIXES } from '@/lib/market-data/ticker-overrides';
import { notifyHealthScoreChanges, notifyQuarterlyHealthChanges, type HealthScoreChange } from '@/lib/notifications/notification-creators';
import type { ScreenerRow } from '@/app/api/screener/route';
import { chunk } from '@/lib/utils';
import { payerSchedules } from '@/lib/dividends/dividend-schedule';
import type { DividendEvent } from '@/lib/dividends/dividend-income';

/** /statistics costs ~53 credits/symbol (matches app/api/screener/refresh/
 *  route.ts's CREDITS_PER_SYMBOL) — reserved against the same shared budget
 *  before each chunk's batchFetch, so every caller of this function is
 *  covered uniformly (previously only the nightly-cron caller reserved for
 *  this externally; the on-demand /api/screener and /api/tools/heatmap
 *  routes fired it completely unguarded). */
const CREDITS_PER_STATS_SYMBOL = 53;

/** Max symbols per TwelveData /batch POST. Sized so one chunk's /statistics
 *  reservation (CHUNK_SIZE * CREDITS_PER_STATS_SYMBOL = 265) fits inside the
 *  400-credit shared budget — CHUNK_SIZE=10 would need 530, which can never
 *  be reserved and would make the guard a no-op (always time out, always
 *  fire anyway). Matches BATCH_SIZE already used by screener/refresh and
 *  STATS_BATCH_SIZE in prefetch-market-data for the same reason. */
const CHUNK_SIZE = 5;

export interface TwelveDataStatisticsRaw {
  meta?: {
    symbol?: string;
    name?: string;
    currency?: string;
    exchange?: string;
    country?: string;
  };
  statistics?: {
    valuations_metrics?: {
      market_capitalization?: number | null;
      enterprise_value?: number | null;
      trailing_pe?: number | null;
      forward_pe?: number | null;
      price_to_book_mrq?: number | null;
      price_to_sales_ttm?: number | null;
      enterprise_to_ebitda?: number | null;
    };
    stock_statistics?: {
      avg_90_volume?: number | null;
      float_shares?: number | null;
      short_ratio?: number | null;
    };
    stock_price_summary?: {
      beta?: number | null;
      fifty_two_week_high?: number | null;
      fifty_two_week_low?: number | null;
      day_50_ma?: number | null;
      day_200_ma?: number | null;
    };
    dividends_and_splits?: {
      forward_annual_dividend_yield?: number | null;
      trailing_annual_dividend_yield?: number | null;
      dividend_date?: string | null;
      payout_ratio?: number | null;
    };
    financials?: {
      profit_margin?: number | null;
      income_statement?: {
        revenue_ttm?: number | null;
        net_income_to_common_ttm?: number | null;
        diluted_eps_ttm?: number | null;
        quarterly_revenue_growth?: number | null;
        quarterly_earnings_growth_yoy?: number | null;
      };
    };
  };
  status?: string;
  code?: number;
  message?: string;
}

function isAllCaps(name: string | null | undefined): boolean {
  return !!name && /[A-Z]/.test(name) && name === name.toUpperCase();
}

/** Map a raw TwelveData /statistics payload to the screener_stats column shape. `dividends` (payerSchedules) takes a special dividend out of the yield. */
export function parseStats(raw: TwelveDataStatisticsRaw, sym: string, dividends?: DividendEvent[]) {
  const s = raw.statistics ?? {};
  const v = s.valuations_metrics ?? {};
  const sp = s.stock_price_summary ?? {};
  const d = s.dividends_and_splits ?? {};
  const f = s.financials ?? {};
  const fi = f.income_statement ?? {};

  return {
    ticker: sym,
    market_cap: v.market_capitalization ? Math.round(v.market_capitalization) : null,
    pe_ratio: v.trailing_pe ?? null,
    forward_pe: plausibleForwardPe(v.forward_pe),
    pb_ratio: plausiblePriceToBook(v.price_to_book_mrq),
    ps_ratio: v.price_to_sales_ttm ?? null,
    ev_to_ebitda: v.enterprise_to_ebitda ?? null,
    beta: sp.beta ?? null,
    avg_volume: s.stock_statistics?.avg_90_volume ? Math.round(s.stock_statistics.avg_90_volume) : null,
    week52_high: sp.fifty_two_week_high ?? null,
    week52_low: sp.fifty_two_week_low ?? null,
    day50_ma: sp.day_50_ma ?? null,
    day200_ma: sp.day_200_ma ?? null,
    dividend_yield: sanitizeDividendYield(d, dividends),
    payout_ratio: d.payout_ratio ?? null,
    profit_margin: plausibleProfitMargin(f),
    revenue_ttm: fi.revenue_ttm ? Math.round(fi.revenue_ttm) : null,
    eps_ttm: fi.diluted_eps_ttm ?? null,
    revenue_growth_yoy: fi.quarterly_revenue_growth != null ? fi.quarterly_revenue_growth * 100 : null,
    earnings_growth_yoy: fi.quarterly_earnings_growth_yoy != null ? fi.quarterly_earnings_growth_yoy * 100 : null,
    updated_at: new Date().toISOString(),
  };
}

/** Build a CompanyStatistics object from the raw TwelveData batch payload. */
function rawToCompanyStats(raw: TwelveDataStatisticsRaw, sym: string, dividends?: DividendEvent[]): CompanyStatistics {
  const s = raw.statistics ?? {};
  const v = s.valuations_metrics ?? {};
  const sp = s.stock_price_summary ?? {};
  const ss = s.stock_statistics ?? {};
  const d = s.dividends_and_splits ?? {};
  const f = s.financials ?? {};
  const fi = f.income_statement ?? {};
  return {
    symbol: sym,
    marketCap: v.market_capitalization ?? null,
    enterpriseValue: v.enterprise_value ?? null,
    peRatioTTM: v.trailing_pe ?? null,
    peRatioForward: plausibleForwardPe(v.forward_pe),
    pbRatio: plausiblePriceToBook(v.price_to_book_mrq),
    evToEbitda: v.enterprise_to_ebitda ?? null,
    psRatio: v.price_to_sales_ttm ?? null,
    beta: sp.beta ?? null,
    week52High: sp.fifty_two_week_high ?? null,
    week52Low: sp.fifty_two_week_low ?? null,
    avgVolume: ss.avg_90_volume ?? null,
    sharesFloat: ss.float_shares ?? null,
    shortRatio: ss.short_ratio ?? null,
    dividendYield: sanitizeDividendYield(d, dividends),
    profitMargin: plausibleProfitMargin(f),
    revenueGrowthTTM: fi.quarterly_revenue_growth ?? null,
    epsGrowthTTM: fi.quarterly_earnings_growth_yoy ?? null,
  };
}

/**
 * Read one symbol's quarterly financials from the shared market_data_cache.
 *
 * Cache-only by design — see this file's header comment. Fresh entries are
 * preferred; an expired entry is still used rather than discarded, because a
 * quarter-old balance sheet computes a far better health score than no balance
 * sheet at all, and the alternative (fetching) is what caused the incident.
 * Nothing here costs a TwelveData credit, so no budget reservation is needed
 * and none of these reads can contribute to a rate-limit breach.
 *
 * `degraded` means we have no data at all for at least one statement, i.e.
 * ?phase=financials hasn't reached this symbol yet. The caller keeps that
 * ticker's previously persisted health score in that case.
 */
async function readCachedFinancials(sym: string): Promise<{
  income: IncomeStatementPeriod[];
  balance: BalanceSheetPeriod[];
  cashflow: CashFlowPeriod[];
  degraded: boolean;
}> {
  async function read<T>(key: string): Promise<T[] | null> {
    const fresh = await getCached<T[]>(key);
    if (fresh) return fresh;
    return await getCachedStale<T[]>(key);
  }

  const [income, balance, cashflow] = await Promise.all([
    read<IncomeStatementPeriod>(`financials:${sym}:income:quarterly`),
    read<BalanceSheetPeriod>(`financials:${sym}:balance:quarterly`),
    read<CashFlowPeriod>(`financials:${sym}:cashflow:quarterly`),
  ]);

  return {
    income: income ?? [],
    balance: balance ?? [],
    cashflow: cashflow ?? [],
    degraded: !income || !balance || !cashflow,
  };
}

/**
 * Fetch /statistics for the given symbols from TwelveData, enrich with company
 * metadata from Supabase, compute the BullPen health score from cached or freshly-
 * fetched financials, upsert everything into screener_stats, and return the rows.
 *
 * Chunks into batch POSTs of CHUNK_SIZE. Throws TwelveDataRateLimitError up to
 * the caller (which decides whether to 429 or degrade to partial results).
 */
export async function fetchAndUpsertScreenerStats(symbols: string[]): Promise<ScreenerRow[]> {
  const apiKey = process.env.TWELVE_DATA_API_KEY;
  if (!apiKey) throw new Error('TWELVE_DATA_API_KEY not configured');

  const uniqueSymbols = [...new Set(symbols.map((s) => s.toUpperCase()).filter(Boolean))];
  if (uniqueSymbols.length === 0) return [];

  const supabase = createServerClient();

  // Skip tickers whose screener_stats row was written within the last 12h —
  // the documented /statistics cache TTL (see CLAUDE.md's credit-costs table).
  // Without this, the 22:00/03:00 active-universe crons unconditionally
  // refetch every SIGNIFICANT_TICKERS symbol that cron-prefetch-market-data.yml
  // (05:00 UTC) already refreshed hours earlier — same ~530 large-cap tickers,
  // same endpoint, same table, for data that can't have meaningfully changed.
  // A ticker missing from screener_stats entirely (no row yet) has no
  // updated_at to match against, so first-time fetches are never skipped.
  const twelveHoursAgo = new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString();
  const { data: freshStatsRows } = await supabase
    .from('screener_stats')
    .select('ticker')
    .in('ticker', uniqueSymbols)
    .gt('updated_at', twelveHoursAgo);
  const freshSet = new Set((freshStatsRows ?? []).map((r) => (r as { ticker: string }).ticker));
  // A known collision (K, CTRA, X) has no US listing at TwelveData, so its
  // /statistics is always another company's. Fetching it bought nothing,
  // every night, for every caller.
  const symbolsToFetch = uniqueSymbols.filter((s) => !freshSet.has(s) && !getTickerOverride(s));
  if (symbolsToFetch.length === 0) return [];

  // Company metadata (name / sector / industry / logo) for all symbols.
  //
  // Sector precedence matches attachSectors() in lib/holdings/portfolio-positions.ts:
  // ticker_sectors (a live /profile lookup) over the row's own previous value
  // over companies. Reading only `companies`, a 39-row hand-seeded table, is
  // how 2,822 of 3,058 screener rows ended up with no sector: every refresh
  // wrote null over whatever the row had.
  const [{ data: companies }, { data: cachedSectors }, { data: priorMeta }] = await Promise.all([
    supabase.from('companies').select('ticker, name, sector, industry, logo_url').in('ticker', symbolsToFetch),
    supabase.from('ticker_sectors').select('ticker, sector').in('ticker', symbolsToFetch),
    supabase.from('screener_stats').select('ticker, sector, industry').in('ticker', symbolsToFetch),
  ]);
  const companyMap = new Map(
    (companies ?? []).map((c) => [(c as { ticker: string }).ticker, c as {
      ticker: string; name: string | null; sector: string | null; industry: string | null; logo_url: string | null;
    }])
  );
  const cachedSectorMap = new Map(
    ((cachedSectors ?? []) as { ticker: string; sector: string | null }[]).map((r) => [r.ticker, r.sector])
  );
  const priorMetaMap = new Map(
    ((priorMeta ?? []) as { ticker: string; sector: string | null; industry: string | null }[]).map((r) => [r.ticker, r])
  );

  const rows: ScreenerRow[] = [];
  const quarterScores = new Map<string, CurrentQuarterScore>();
  const degradedSymbols = new Set<string>();
  // Usually a US company that was acquired: its symbol now someone else's
  // abroad, or no longer a symbol at all. dropDelistedTickers checks each one
  // against /stocks before removing anything.
  const foreignListings: string[] = [];

  for (const group of chunk(symbolsToFetch, CHUNK_SIZE)) {
    await waitForCronCreditBudget(group.length * CREDITS_PER_STATS_SYMBOL);

    const requests: Record<string, string> = {};
    for (const sym of group) {
      requests[sym] = `/statistics?symbol=${encodeURIComponent(sym)}&apikey=${apiKey}`;
    }
    const failed: Record<string, string> = {};
    const raw = await batchFetch<TwelveDataStatisticsRaw>(requests, failed);
    // Used to vanish here: ~12 active stocks came back empty every night for
    // months and nothing said why.
    for (const [sym, why] of Object.entries(failed)) {
      console.warn(`[screener-stats] /statistics failed for ${sym}: ${why}`);
      // "Data not found" is what an acquired company's leftover IEX row returns.
      if (isInvalidSymbolMessage(why) || /data not found/i.test(why)) foreignListings.push(sym);
    }

    // Pure cache reads (see readCachedFinancials) — zero TwelveData credits,
    // so these can safely fan out. The sequential loop this replaced existed
    // only to stagger live fundamentals fetches against the credit budget;
    // with no fetching left to pace, there is nothing to stagger.
    const financialsMap = new Map<string, Awaited<ReturnType<typeof readCachedFinancials>>>(
      await Promise.all(
        group.map(async (sym) => [sym, await readCachedFinancials(sym)] as const)
      )
    );

    // 20 credits per paying symbol on a miss, reserved 4 symbols (80 credits) at a time; a payer
    // the budget turns away keeps TwelveData's yield until the next run. Cached 2 days and shared
    // with the holdings dividend hub.
    const dividends = await payerSchedules(
      Object.fromEntries(group.map((sym) => [sym, raw[sym]?.statistics?.dividends_and_splits])),
      'cron',
    );

    for (const sym of group) {
      const statsRaw = raw[sym];
      if (!statsRaw) continue;

      // The screener universe is US-only (see screener_universe seeding). TwelveData
      // resolves ambiguous/uncovered symbols to whatever global listing shares that
      // ticker string (e.g. "CTRA" → an Indonesian stock, not NYSE's Coterra Energy)
      // without erroring, so a currency mismatch means we got the wrong company's
      // financials entirely. Skip ingesting rather than persist corrupted numbers.
      if (statsRaw.meta?.currency && statsRaw.meta.currency !== 'USD') {
        console.warn(
          `[screener-stats] skipping ${sym}: TwelveData resolved it to "${statsRaw.meta.name}" ` +
          `(${statsRaw.meta.exchange}, ${statsRaw.meta.currency}) instead of a USD-listed company`
        );
        foreignListings.push(sym);
        continue;
      }

      const { income, balance, cashflow, degraded } = financialsMap.get(sym) ?? { income: [], balance: [], cashflow: [], degraded: false };
      await fixForeignValuation(sym, statsRaw.statistics?.valuations_metrics, { income, balance });
      const stats = parseStats(statsRaw, sym, dividends.get(sym));
      const company = companyMap.get(sym);

      // Compute health score from the full CompanyStatistics shape + financials
      const companyStats = rawToCompanyStats(statsRaw, sym, dividends.get(sym));
      if (degraded) degradedSymbols.add(sym);
      const sector =
        normalizeSector(cachedSectorMap.get(sym)) ??
        normalizeSector(priorMetaMap.get(sym)?.sector) ??
        normalizeSector(company?.sector);
      const annual = quartersMakeAYear(income, cashflow) ? undefined : await readAnnualStatements(sym);
      const healthScore = computeHealthScore(companyStats, income, balance, cashflow, { sector, annual });

      // Fire-and-forget: record a history snapshot only when we have complete,
      // non-degraded financials AND a real fiscal quarter identifier. This
      // overwrites the row for the current quarter (see health-score-history.ts)
      // so it stays in sync whether this cron or a user visiting the stock page
      // computed it most recently.
      if (!degraded && !healthScore.insufficientData && healthScore.fiscalDate) {
        void recordHealthScoreSnapshot(sym, healthScore, healthScore.fiscalDate);
        quarterScores.set(sym, { fiscalDate: healthScore.fiscalDate, score: healthScore.score, categories: healthScore.categories, method: healthScore.method });
      }

      rows.push({
        ...stats,
        // meta.name comes back in the same /statistics response we already paid for,
        // so it costs nothing and covers every ticker with no companies row. It
        // also wins over a `companies` name in SEC filing caps ("NVIDIA CORP"),
        // which sat beside "Apple Inc." in the screener.
        name: (NAME_FIXES[sym] || (!isAllCaps(company?.name) && company?.name) || statsRaw.meta?.name || company?.name || sym).replace(/ Common Stock$/, ''),
        sector,
        // Nothing but `companies` knows industries, so at least never erase one.
        industry: priorMetaMap.get(sym)?.industry || company?.industry || null,
        logo_url: company?.logo_url ?? null,
        exchange: null,
        ...healthColumns(healthScore),
      } as ScreenerRow);
    }
  }

  // Read prior scores for every fetched symbol — used both to restore a
  // degraded fetch's health score (below) and to detect real grade changes
  // (e.g. B → C) worth notifying holders/watchers about. A single query
  // covers both uses instead of the degraded-only lookup this replaced.
  if (rows.length > 0) {
    const { data: priorRows } = await supabase
      .from('screener_stats')
      .select('ticker, health_score, health_score_grade, health_profitability, health_financial_strength, health_cash_flow, health_valuation, health_growth, health_market_risk, health_score_version, health_alert_score')
      .in('ticker', rows.map((r) => r.ticker));
    type PriorHealthRow = {
      health_score: number | null;
      health_score_grade: string | null;
      health_profitability: number | null;
      health_financial_strength: number | null;
      health_cash_flow: number | null;
      health_valuation: number | null;
      health_growth: number | null;
      health_market_risk: number | null;
      health_score_version: number;
      health_alert_score: number | null;
    };
    const priorMap = new Map(
      (priorRows ?? []).map((r) => [(r as { ticker: string }).ticker, r as PriorHealthRow])
    );

    const gradeChanges: HealthScoreChange[] = [];
    const PILLAR_COLUMNS = ['health_profitability', 'health_financial_strength', 'health_cash_flow', 'health_growth', 'health_market_risk'] as const;

    for (const row of rows) {
      const prior = priorMap.get(row.ticker);

      // For symbols whose financials fetch was rate-limited/errored (even after
      // retry), the freshly-computed health score is unreliable — restore the
      // previously persisted score instead of overwriting a good one with a
      // falsely low one. Degraded rows never count as a real grade change.
      if (degradedSymbols.has(row.ticker)) {
        // A prior score whose Stability pillar disagrees with today's beta was
        // built on a different pillar set (often before 2026-11-17, when no
        // beta still scored Stability), so restoring it would show Stability
        // for a stock with no beta. Keep today's score instead.
        if (
          prior && prior.health_score != null && prior.health_score_version === HEALTH_SCORE_METHOD &&
          (prior.health_market_risk == null) === (row.beta == null || row.beta < 0)
        ) {
          row.health_score = prior.health_score;
          row.health_score_grade = prior.health_score_grade as ScreenerRow['health_score_grade'];
          row.health_profitability = prior.health_profitability;
          row.health_financial_strength = prior.health_financial_strength;
          row.health_cash_flow = prior.health_cash_flow;
          row.health_valuation = prior.health_valuation;
          row.health_growth = prior.health_growth;
          row.health_market_risk = prior.health_market_risk;
          row.health_score_version = prior.health_score_version;
        }
        row.health_alert_score = prior?.health_alert_score ?? prior?.health_score ?? null;
        continue;
      }

      // Measured from the score the last alert fired at, not yesterday's, so a
      // stock on a cut-off can't flip-flop (crossedGradeWithBuffer). The
      // baseline moves when an alert fires, when the grade matches it again,
      // or when the scoring method changed: a grade that moved because the
      // method did is not news about the company.
      const baseline = prior?.health_alert_score ?? prior?.health_score ?? null;
      const score = row.health_score;
      if (score == null) {
        row.health_alert_score = baseline;
      } else if (
        prior?.health_score_version !== HEALTH_SCORE_METHOD ||
        baseline == null ||
        // A pillar gaining or losing its data (a new listing's beta arriving,
        // a company's statements going stale) re-weights the total. Not news
        // about the company either.
        PILLAR_COLUMNS.some((c) => (prior[c] == null) !== (row[c] == null))
      ) {
        row.health_alert_score = score;
      } else if (crossedGradeWithBuffer(baseline, score)) {
        gradeChanges.push({
          symbol: row.ticker,
          oldGrade: scoreToGrade(baseline),
          newGrade: scoreToGrade(score),
          oldScore: baseline,
          newScore: score,
        });
        row.health_alert_score = score;
      } else {
        row.health_alert_score = scoreToGrade(score) === scoreToGrade(baseline) ? score : baseline;
      }
    }

    // Fire-and-forget: notifying holders/watchers must never fail or slow
    // down the screener refresh itself. A stock whose new quarter moved the
    // score gets the quarterly alert instead of a grade alert the same day:
    // it already says the new grade and why.
    void (async () => {
      const quarterly = await findQuarterlyHealthChanges(quarterScores);
      const quarterlySymbols = new Set(quarterly.map((q) => q.symbol));
      await notifyHealthScoreChanges(gradeChanges.filter((c) => !quarterlySymbols.has(c.symbol)));
      await notifyQuarterlyHealthChanges(quarterly);
    })().catch((err) => console.error('[screener-stats] health-score notification fan-out failed:', err));
  }

  if (rows.length > 0) {
    const { error } = await supabase
      .from('screener_stats')
      .upsert(rows, { onConflict: 'ticker' });
    if (error) {
      console.error('[screener-stats] upsert error:', error);
      throw new Error(error.message);
    }
  }

  if (foreignListings.length > 0) await dropDelistedTickers(foreignListings);

  // Promote here rather than only in the refresh cron: a big company first
  // fetched on demand (a holding, a heatmap tile) used to stay tier 0, so no
  // cron ever refreshed it again. TSM sat on a June row until 2026-10-26.
  const promote = rows.filter((r) => (r.market_cap ?? 0) >= MARKET_CAP_PROMOTION_FLOOR).map((r) => r.ticker);
  if (promote.length > 0) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any).from('screener_universe').update({ tier: 1 }).in('ticker', promote).eq('tier', 0);
    if (error) console.error('[screener-stats] tier promotion failed:', error);
  }

  return rows;
}
