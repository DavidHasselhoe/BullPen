/**
 * Financial Health Score, method 2 (2026-09-30).
 *
 * Answers one question: is this a financially sound business? It is a
 * quality-and-safety score, not a "should I buy it" score, so the share price
 * plays no part. Pure function, no API calls.
 *
 *   Profitability       30  profitable over the year, net margin, return on assets
 *   Financial Strength  25  interest coverage, net debt / EBITDA, liquidity
 *                           (banks: equity / assets, since deposits read as debt)
 *   Cash Flow           20  operating and free cash flow, cash backing earnings,
 *                           free cash flow margin
 *   Growth              15  revenue and EPS growth
 *   Market Risk         10  high volatility, earnings consistency (shown as
 *                           "Stability"; higher = calmer; no beta = no data)
 *
 * Why method 1 was replaced (measured across 2,801 stocks, 2026-09-30):
 * - 53% of stocks graded F; Visa, Walmart, P&G and Coca-Cola scored C/D while
 *   gold miners on a price windfall topped the market at 94-98.
 * - Valuation was 20% of "health", so quality (which usually trades at a
 *   premium) was marked down for its price. Piotroski's F-Score, MSCI's
 *   quality factor and Simply Wall St's health checks all leave price out.
 * - Revenue growth was counted twice (Profitability and Growth).
 * - Low beta lost points, so stable defensives were scored as risky.
 * - A current ratio above 2 was required for full marks, and negative equity
 *   from buybacks (McDonald's, Lowe's) read as a red flag; banks, whose
 *   deposits look like debt, scored 3-5 of 25 on strength.
 * - Single-quarter figures stood in for the year, and missing statements
 *   scored zero, so data coverage moved the score.
 *
 * Data: the latest four quarterly statements (trailing twelve months where a
 * metric needs a year) plus TwelveData /statistics. A pillar with no usable
 * inputs is left out and the total re-weighted over the pillars that have
 * data, rather than counting missing data as a failure.
 *
 * Method 3 (2026-12-02): re-weighting has a floor. A stock is rated only with
 * a recent income statement and at least MIN_COVERAGE% of the inputs
 * measured; 129 stocks lost scores built mostly from /statistics (AVX 100,
 * Unilever D 44 from 2010 statements). A negative beta no longer reads as calm.
 * Annual and half-year filers whose quarters can't make a trailing year are
 * scored on their latest fiscal year (under 550 days old) instead: 46 of 61
 * such stocks rated again, Unilever B 70, Rio Tinto A 88, BHP A 85.
 */

import type {
  CompanyStatistics,
  IncomeStatementPeriod,
  BalanceSheetPeriod,
  CashFlowPeriod,
} from '@/lib/twelvedata/twelvedata-client';

/** Stored alongside every score and history snapshot. Bump when the method changes. */
export const HEALTH_SCORE_METHOD = 3;

/** The five pillars in display order, with their screener_stats column. */
export const HEALTH_CATEGORIES = [
  { name: 'Profitability', max: 30, column: 'health_profitability' },
  { name: 'Financial Strength', max: 25, column: 'health_financial_strength' },
  { name: 'Cash Flow', max: 20, column: 'health_cash_flow' },
  { name: 'Growth', max: 15, column: 'health_growth' },
  { name: 'Market Risk', max: 10, column: 'health_market_risk' },
] as const;

/**
 * What a pillar is called on screen. "Market Risk 10/10" read as maximum
 * risk when it means the calmest, so users see "Stability" (as the screener
 * and Home already did). The stored name stays: history snapshots and
 * notifications match pillars by it.
 */
export function healthCategoryLabel(name: string): string {
  return name === 'Market Risk' ? 'Stability' : name;
}

// ─────────────────────────────────────────────────────────────────────────────
// Public types
// ─────────────────────────────────────────────────────────────────────────────

export type SignalValue = 'positive' | 'neutral' | 'negative';

export interface CategoryScore {
  name: string;
  score: number;
  max: number;
  /** Plain-English label for this category's performance */
  label: string;
  /** False when the underlying data was unavailable: the pillar is left out of the total. */
  dataAvailable?: boolean;
  /**
   * The figures this pillar was scored from (ratios as decimals, money in the
   * statement currency). Kept in history snapshots so a change between
   * quarters can be explained; snapshots before 2026-11-04 have none.
   */
  inputs?: Record<string, number | null>;
}

export type HealthGrade = 'A' | 'B' | 'C' | 'D' | 'F';

export interface HealthScore {
  /** Aggregate score 0–100 */
  score: number;
  /** Letter grade */
  grade: HealthGrade;
  /** One-word summary */
  label: string;
  /** One-sentence plain-English summary for beginners */
  summary: string;
  /** Breakdown by category */
  categories: CategoryScore[];
  /**
   * Per-metric signals keyed by CompanyStatistics field name, only for metrics
   * the score actually uses (the Key Numbers chips say "counts in the Health
   * Score", so a metric that does not count must not get one).
   */
  metricSignals: Record<string, SignalValue>;
  /**
   * How cheap the stock looks, 0-20. NOT part of the score: kept for the
   * theme "Value" sort (screener_stats.health_valuation).
   */
  valuation: number;
  method: number;
  /**
   * Share of the method's inputs that had data, 0-100 (a bank's Cash Flow
   * pillar does not apply, so it is left out of the base, not counted missing).
   */
  coverage: number;
  /**
   * Too little was measured to rate the company (coverage under
   * MIN_COVERAGE, or no income statement). Re-weighting then turns a handful
   * of /statistics fields into a confident 100: AVX scored A 100 from a
   * profit margin, one current ratio, two growth rates off a tiny base and a
   * negative beta. Writers store no score rather than a guess.
   */
  insufficientData: boolean;
  /**
   * End of the newest income period the score was built from: the latest
   * quarter, or the fiscal year for an annual filer. History snapshots are
   * keyed by it (Unilever's newest quarterly row is from 2010).
   */
  fiscalDate: string | null;
}

/** Below this share of inputs measured, a stock is not rated. */
export const MIN_COVERAGE = 70;

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

export function catLabel(score: number, max: number): string {
  const ratio = max > 0 ? score / max : 0;
  if (ratio >= 0.8) return 'Excellent';
  if (ratio >= 0.6) return 'Good';
  if (ratio >= 0.4) return 'Fair';
  return 'Weak';
}

/** Same thresholds computeHealthScore uses for a full report's grade — the
 *  one place to convert a bare 0-100 score (e.g. a theme basket's average)
 *  into the letter grade HealthRing needs to color itself correctly. */
export function scoreToGrade(score: number): HealthGrade {
  return GRADE_CUTOFFS.find((c) => score >= c.min)?.grade ?? 'F';
}

/** How far past a cut-off a score must land before a grade-change alert fires. */
export const GRADE_ALERT_BUFFER = 2;

/**
 * Whether moving from `baseline` to `score` is a grade change worth an alert:
 * a different grade that would still hold if the score slid
 * GRADE_ALERT_BUFFER points back toward the old one. 85 -> 84 (A to B) is a
 * wobble on the line; 85 -> 82 is a real B.
 */
export function crossedGradeWithBuffer(baseline: number, score: number): boolean {
  if (scoreToGrade(score) === scoreToGrade(baseline)) return false;
  const back = score < baseline ? score + GRADE_ALERT_BUFFER : score - GRADE_ALERT_BUFFER;
  return scoreToGrade(back) !== scoreToGrade(baseline);
}

/**
 * Lowest score for each grade, best first. The one copy: the portfolio card's
 * grade explainer derives its ranges from this, so a future method that moves
 * a cut-off cannot leave the explainer describing the old ones.
 */
export const GRADE_CUTOFFS: readonly { grade: HealthGrade; min: number }[] = [
  { grade: 'A', min: 85 },
  { grade: 'B', min: 70 },
  { grade: 'C', min: 55 },
  { grade: 'D', min: 40 },
  { grade: 'F', min: 0 },
];

/**
 * A year of a quarterly figure: the latest four quarters summed or, when one
 * of them lacks the field, the other three annualised. TwelveData often
 * leaves one quarter's line blank (Amazon's latest quarter had no operating
 * income), and requiring all four dropped whole metrics.
 */
function ttm<T>(rows: T[], get: (r: T) => number | null | undefined): number | null {
  const vals = rows
    .slice(0, 4)
    .map(get)
    .filter((v): v is number => v != null && Number.isFinite(v));
  if (vals.length < 3) return null;
  const sum = vals.reduce((a, b) => a + b, 0);
  return vals.length === 4 ? sum : (sum / vals.length) * 4;
}

/** Points earned out of points that had data, per pillar. */
class Tally {
  points = 0;
  possible = 0;
  add(max: number, earned: number) {
    this.possible += max;
    this.points += Math.max(0, Math.min(max, earned));
  }
  scaled(max: number): number {
    return this.possible > 0 ? Math.round((this.points / this.possible) * max) : 0;
  }
  get available() {
    return this.possible > 0;
  }
}

function tier(value: number, steps: [number, number][], otherwise = 0): number {
  for (const [atLeast, pts] of steps) if (value >= atLeast) return pts;
  return otherwise;
}

// ─────────────────────────────────────────────────────────────────────────────
// Derived fundamentals
// ─────────────────────────────────────────────────────────────────────────────

interface Fundamentals {
  /** End of the newest income period scored (a quarter, or a fiscal year for annual filers). */
  fiscalDate: string | null;
  revenue: number | null;
  netIncome: number | null;
  operatingIncome: number | null;
  ebitda: number | null;
  interest: number | null;
  ocf: number | null;
  fcf: number | null;
  /** Share of the last four quarters (3+ reported) that were profitable, 0-1. */
  profitableQuarters: number | null;
  /** Operating income, or pre-tax profit plus interest when TD has no operating line (insurers, Berkshire). */
  ebit: number | null;
  b: BalanceSheetPeriod | undefined;
  /**
   * Mostly liabilities, with no current/non-current split or a financial
   * sector: banks and brokers. Deposits read as debt and interest expense is
   * their cost of goods, so leverage and coverage need their own measures.
   */
  bankLike: boolean;
  /** Regulated, asset-heavy sectors where high leverage is the normal, financed-by-design state. */
  heavyAssets: boolean;
}

const HEAVY_ASSET_SECTORS = new Set(['Utilities', 'Real Estate']);

const DAY_MS = 86_400_000;
/** Newer than this, a statement still describes the company today (a quarter plus filing lag, with room). */
const STALE_AFTER_DAYS = 400;

/** A fiscal year plus up to six months of filing and TwelveData lag. */
const ANNUAL_STALE_AFTER_DAYS = 550;

const isRecent = (r: { fiscal_date: string }, now: number) => now - Date.parse(r.fiscal_date) < STALE_AFTER_DAYS * DAY_MS;
const finite = (v: number | null | undefined) => (v != null && Number.isFinite(v) ? v : null);

/** Annual statements, newest first, as cached under financials:<T>:<kind>:annual. */
export interface AnnualStatements {
  income: IncomeStatementPeriod[];
  balance: BalanceSheetPeriod[];
  cashflow: CashFlowPeriod[];
}
/**
 * The periods that make up the trailing year: the newest one, if it is recent,
 * and those ending within 11 months before it. TwelveData gives some foreign
 * filers "quarterly" rows from 2015-2018 (Gold Fields scored 20/20 on Cash
 * Flow from 2015's quarters), and a twice-a-year filer's last four halves are
 * two years, which ttm() would have summed as one.
 * Half-year filers end up with under 3 rows here and are scored on their
 * latest fiscal year instead (see quartersMakeAYear).
 * ponytail: a fresh H1 still waits for the annual; summing the last two halves is the upgrade.
 */
function trailingYear<T extends { fiscal_date: string }>(rows: T[], now: number): T[] {
  const newest = Math.max(...rows.map((r) => Date.parse(r.fiscal_date)).filter(Number.isFinite));
  if (!(now - newest < STALE_AFTER_DAYS * DAY_MS)) return [];
  return rows.filter((r) => newest - Date.parse(r.fiscal_date) < 335 * DAY_MS);
}

/**
 * Whether the quarterly income and cash flow each make a recent trailing year.
 * When either can't, the latest fiscal year stands in for both: annual filers
 * (Unilever's quarterly rows on TwelveData are from 2010, Rio Tinto's 2019)
 * and half-year filers (Ferrovial and Stellantis file quarterly income but
 * half-year cash flow). The nightly prefetch fetches annual statements for
 * these instead of quarterly ones.
 */
export function quartersMakeAYear(income: IncomeStatementPeriod[], cashflow: CashFlowPeriod[], now = Date.now()): boolean {
  return trailingYear(income, now).length >= 3 && trailingYear(cashflow, now).length >= 3;
}

function fundamentals(
  allIncome: IncomeStatementPeriod[],
  allBalance: BalanceSheetPeriod[],
  allCashflow: CashFlowPeriod[],
  sector: string | null,
  now: number,
  annual: AnnualStatements | undefined,
): Fundamentals {
  const a = annual?.income[0];
  const useAnnual =
    !quartersMakeAYear(allIncome, allCashflow, now) && a != null && now - Date.parse(a.fiscal_date) < ANNUAL_STALE_AFTER_DAYS * DAY_MS;
  // Cash flow and balance sheet from the same fiscal year as the income, so
  // cash is checked against that year's earnings and ROA and debt/EBITDA
  // compare like with like. Unilever's newest quarterly balance sheet had no
  // debt line, which cost it the debt check.
  const ac = useAnnual ? annual!.cashflow.find((r) => r.fiscal_date === a!.fiscal_date) : undefined;
  const ab = useAnnual
    ? annual!.balance.find((r) => r.fiscal_date === a!.fiscal_date) ??
      annual!.balance.find((r) => now - Date.parse(r.fiscal_date) < ANNUAL_STALE_AFTER_DAYS * DAY_MS)
    : undefined;
  const income = useAnnual ? [a!] : trailingYear(allIncome, now);
  const cashflow = useAnnual ? (ac ? [ac] : []) : trailingYear(allCashflow, now);
  const balance = ab ? [ab] : allBalance.filter((r) => isRecent(r, now));
  /** A year of a figure: the fiscal year's own value, or the quarters' ttm(). */
  const yearI = (get: (r: IncomeStatementPeriod) => number | null | undefined) => (useAnnual ? finite(get(a!)) : ttm(income, get));
  const yearC = (get: (r: CashFlowPeriod) => number | null | undefined) => (useAnnual ? (ac ? finite(get(ac)) : null) : ttm(cashflow, get));
  const b = balance.find((r) => r.total_assets != null) ?? balance[0];
  const liabilitiesShare =
    b?.total_assets != null && b.total_liabilities != null && b.total_assets > 0
      ? b.total_liabilities / b.total_assets
      : null;
  const bankLike =
    liabilitiesShare != null &&
    liabilitiesShare > 0.85 &&
    ((b!.total_current_assets == null && b!.total_current_liabilities == null) || sector === 'Financial Services');

  const fcfDirect = yearC((c) => c.free_cash_flow);
  const ocf = yearC((c) => c.operating_cash_flow);
  const capex = yearC((c) => c.capital_expenditures);

  const netIncome = yearI((q) => q.net_income);
  const operatingIncome = yearI((q) => q.operating_income);
  // Missing interest expense usually means none was reported.
  const interest = useAnnual || income.length >= 3 ? yearI((q) => q.interest_expense ?? 0) : null;
  const tax = yearI((q) => q.income_tax_expense);
  // Earnings consistency: the last four quarters, or for an annual filer the last four years.
  const quarters = (useAnnual ? annual!.income : income).slice(0, 4).filter((q) => q.net_income != null);
  return {
    fiscalDate: income[0]?.fiscal_date ?? null,
    revenue: yearI((q) => q.revenue),
    netIncome,
    operatingIncome,
    ebitda: yearI((q) => q.ebitda),
    interest,
    ebit: operatingIncome ?? (netIncome != null && interest != null ? netIncome + (tax ?? 0) + Math.abs(interest) : null),
    ocf,
    // capex is reported negative; FCF = OCF + capex when TD omits the FCF line.
    fcf: fcfDirect ?? (ocf != null && capex != null ? ocf + capex : null),
    profitableQuarters: quarters.length >= 3 ? quarters.filter((q) => q.net_income! > 0).length / quarters.length : null,
    b,
    bankLike,
    heavyAssets: sector != null && HEAVY_ASSET_SECTORS.has(sector),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Pillars
// ─────────────────────────────────────────────────────────────────────────────

type Signals = Record<string, SignalValue>;

function scoreProfitability(stats: CompanyStatistics, f: Fundamentals, signals: Signals): Tally {
  const t = new Tally();

  // Profitable over the last year (8)
  const annualProfit = f.netIncome ?? (stats.profitMargin != null ? stats.profitMargin : null);
  if (annualProfit != null) t.add(8, annualProfit > 0 ? 8 : 0);

  // Net margin (10): statements first, TwelveData's TTM figure otherwise
  const margin =
    f.netIncome != null && f.revenue != null && f.revenue > 0 ? f.netIncome / f.revenue : stats.profitMargin;
  if (margin != null) {
    const pts = tier(margin, [[0.25, 10], [0.15, 8], [0.08, 5], [0.03, 3], [0.0001, 1]]);
    t.add(10, pts);
    signals.profitMargin = pts >= 8 ? 'positive' : pts >= 3 ? 'neutral' : 'negative';
  }

  // Return on assets (12). Banks run on thin assets returns, so their bar is lower.
  if (f.netIncome != null && f.b?.total_assets != null && f.b.total_assets > 0) {
    const roa = f.netIncome / f.b.total_assets;
    t.add(12, f.bankLike
      ? tier(roa, [[0.015, 12], [0.011, 10], [0.008, 7], [0.004, 4], [0.0001, 2]])
      : tier(roa, [[0.12, 12], [0.08, 10], [0.05, 7], [0.02, 4], [0.0001, 2]]));
  }
  return t;
}

function scoreFinancialStrength(f: Fundamentals, signals: Signals): Tally {
  const t = new Tally();
  const b = f.b;
  if (!b) return t;

  if (f.bankLike) {
    // Capital cushion: equity as a share of assets. Large US banks run 6-10%.
    if (b.total_stockholders_equity != null && b.total_assets != null && b.total_assets > 0) {
      const ratio = b.total_stockholders_equity / b.total_assets;
      t.add(25, tier(ratio, [[0.1, 25], [0.08, 21], [0.06, 16], [0.045, 10], [0.03, 4]]));
    }
    return t;
  }

  // Interest coverage (10): operating profit over interest expense. Utilities
  // and real estate borrow by design against regulated or contracted income.
  if (f.ebit != null && f.interest != null) {
    const interest = Math.abs(f.interest);
    const steps: [number, number][] = f.heavyAssets
      ? [[6, 10], [4, 8], [2.8, 6], [2, 3], [1.2, 1]]
      : [[15, 10], [8, 8], [4, 6], [2, 3], [1, 1]];
    t.add(10, f.ebit <= 0 ? 0 : interest < 1 ? 10 : tier(f.ebit / interest, steps));
  }

  // Debt load (10): net debt over a year of EBITDA. Measured against earnings,
  // not equity, so buyback-driven negative equity is not mistaken for distress.
  // With no EBITDA line (insurers, Berkshire) debt against equity stands in.
  if (b.long_term_debt != null) {
    const netDebt = b.long_term_debt - (b.cash_and_equivalents ?? 0);
    let pts: number | null = null;
    if (netDebt <= 0) pts = 10;
    else if (f.ebitda != null) {
      const steps: [number, number][] = f.heavyAssets
        ? [[-4, 9], [-5, 7], [-6, 5], [-7, 2]]
        : [[-1, 9], [-2, 7], [-3, 5], [-4, 2]];
      pts = f.ebitda <= 0 ? 0 : tier(-(netDebt / f.ebitda), steps);
    } else if (b.total_stockholders_equity != null && b.total_stockholders_equity > 0) {
      pts = tier(-(b.long_term_debt / b.total_stockholders_equity), [[-0.3, 10], [-0.6, 8], [-1, 6], [-2, 3]]);
    }
    if (pts != null) {
      t.add(10, pts);
      signals.debtToEquity = pts >= 7 ? 'positive' : pts >= 2 ? 'neutral' : 'negative';
    }
  }

  // Liquidity (5): can it cover the next year's bills? A ratio near 1 is normal
  // for efficient businesses (Visa, Coca-Cola), so the bar is 1, not 2.
  if (b.total_current_assets != null && b.total_current_liabilities != null && b.total_current_liabilities > 0) {
    const cr = b.total_current_assets / b.total_current_liabilities;
    const pts = tier(cr, f.heavyAssets ? [[0.9, 5], [0.7, 4], [0.5, 2]] : [[1.2, 5], [1, 4], [0.8, 2]]);
    t.add(5, pts);
    signals.currentRatio = pts >= 4 ? 'positive' : pts >= 2 ? 'neutral' : 'negative';
  }
  return t;
}

function scoreCashFlow(f: Fundamentals, signals: Signals): Tally {
  const t = new Tally();
  // Deposit flows swamp a bank's operating cash flow; the measure means nothing there.
  if (f.bankLike) return t;

  if (f.ocf != null) t.add(6, f.ocf > 0 ? 6 : 0);
  if (f.fcf != null) {
    t.add(5, f.fcf > 0 ? 5 : 0);
    signals.freeCashFlow = f.fcf > 0 ? 'positive' : 'negative';
  }
  // Cash backs up earnings (4): Piotroski's accruals test.
  if (f.ocf != null && f.netIncome != null) t.add(4, f.ocf >= f.netIncome && f.ocf > 0 ? 4 : 0);
  // Free cash flow margin (5)
  if (f.fcf != null && f.revenue != null && f.revenue > 0) {
    t.add(5, tier(f.fcf / f.revenue, [[0.2, 5], [0.1, 3], [0.03, 2], [0.0001, 1]]));
  }
  return t;
}

function scoreGrowth(stats: CompanyStatistics, signals: Signals): Tally {
  const t = new Tally();
  // Latest quarter, year over year (TwelveData's quarterly_revenue_growth).
  if (stats.revenueGrowthTTM != null) {
    const pts = tier(stats.revenueGrowthTTM, [[0.2, 9], [0.1, 7], [0.05, 5], [0.0001, 3], [-0.05, 1]]);
    t.add(9, pts);
    signals.revenueGrowthTTM = pts >= 7 ? 'positive' : pts >= 3 ? 'neutral' : 'negative';
  }
  if (stats.epsGrowthTTM != null) {
    const pts = tier(stats.epsGrowthTTM, [[0.2, 6], [0.08, 4], [0.0001, 2]]);
    t.add(6, pts);
    signals.epsGrowthTTM = pts >= 4 ? 'positive' : pts >= 2 ? 'neutral' : 'negative';
  }
  return t;
}

function scoreMarketRisk(stats: CompanyStatistics, f: Fundamentals, signals: Signals): Tally {
  const t = new Tally();
  // No beta (recent listings and spin-offs, e.g. SNDK) leaves the pillar
  // out. Scoring it on earnings consistency alone scaled 4/4 up to 10/10 and
  // showed a beta-2 memory stock as the calmest on the market.
  // A negative beta means the price ignores the market, not that it is calm:
  // AVX (beta -0.26) traded between $0.40 and $7.55 in a year and scored 10/10.
  if (stats.beta == null || stats.beta < 0) return t;
  // Only high volatility costs points; a calm, low-beta stock is not a risk.
  const pts = stats.beta <= 1 ? 6 : stats.beta <= 1.3 ? 5 : stats.beta <= 1.6 ? 3 : stats.beta <= 2 ? 1 : 0;
  t.add(6, pts);
  signals.beta = pts >= 5 ? 'positive' : pts >= 3 ? 'neutral' : 'negative';
  // Earnings consistency (4): every reported quarter of the last four in profit, or all but one.
  if (f.profitableQuarters != null) t.add(4, f.profitableQuarters === 1 ? 4 : f.profitableQuarters >= 0.66 ? 2 : 0);
  return t;
}

/** The figures behind each pillar, mirroring the scoring functions above. */
function pillarInputs(stats: CompanyStatistics, f: Fundamentals): Record<string, Record<string, number | null>> {
  const b = f.b;
  const ratio = (a: number | null | undefined, d: number | null | undefined) =>
    a != null && d != null && d !== 0 ? Math.round((a / d) * 10_000) / 10_000 : null;
  return {
    Profitability: {
      netIncomeTTM: f.netIncome,
      netMargin: f.revenue != null && f.revenue > 0 ? ratio(f.netIncome, f.revenue) : stats.profitMargin ?? null,
      returnOnAssets: ratio(f.netIncome, b?.total_assets),
    },
    'Financial Strength': f.bankLike
      ? { equityToAssets: ratio(b?.total_stockholders_equity, b?.total_assets) }
      : {
          interestCoverage: f.interest != null ? ratio(f.ebit, Math.abs(f.interest)) : null,
          netDebtToEbitda: b?.long_term_debt != null ? ratio(b.long_term_debt - (b.cash_and_equivalents ?? 0), f.ebitda) : null,
          currentRatio: ratio(b?.total_current_assets, b?.total_current_liabilities),
        },
    'Cash Flow': {
      operatingCashFlowTTM: f.ocf,
      freeCashFlowTTM: f.fcf,
      netIncomeTTM: f.netIncome,
      freeCashFlowMargin: ratio(f.fcf, f.revenue),
    },
    Growth: {
      revenueGrowthYoY: stats.revenueGrowthTTM ?? null,
      epsGrowthYoY: stats.epsGrowthTTM ?? null,
    },
    'Market Risk': {
      beta: stats.beta ?? null,
      profitableQuarterShare: f.profitableQuarters,
    },
  };
}

/** How cheap the stock looks, 0-20. Informational only, never part of the score. */
function valuationScore(stats: CompanyStatistics): number {
  let score = 0;
  const pe = stats.peRatioTTM;
  score += pe == null ? 4 : pe > 0 && pe <= 20 ? 8 : pe > 0 && pe <= 35 ? 5 : 2;
  const pb = stats.pbRatio;
  if (pb != null) score += pb < 1 ? 7 : pb < 3 ? 5 : pb < 6 ? 3 : 1;
  const ev = stats.evToEbitda;
  if (ev != null && ev > 0) score += ev < 10 ? 5 : ev < 20 ? 3 : 1;
  return Math.min(score, 20);
}

// ─────────────────────────────────────────────────────────────────────────────
// Summary
// ─────────────────────────────────────────────────────────────────────────────

export function buildSummary(score: number, cats: CategoryScore[]): string {
  const ratio = (name: string) => {
    const c = cats.find((x) => x.name === name);
    return c && c.dataAvailable !== false ? c.score / c.max : null;
  };
  const prof = ratio('Profitability');
  const strength = ratio('Financial Strength');
  const cash = ratio('Cash Flow');
  const growth = ratio('Growth');

  // Banks and stale filers have no Cash Flow pillar: don't call them cash generative.
  if (score >= 85) return cash == null ? 'Highly profitable and financially secure.' : 'Highly profitable, cash generative and financially secure.';
  if (score >= 70) {
    if (growth != null && growth < 0.4) return 'A sound, profitable business. Growth has slowed, which is the main thing to watch.';
    if (strength != null && strength < 0.6) return cash == null ? 'Profitable, with more debt than the strongest companies carry.' : 'Profitable and cash generative, with more debt than the strongest companies carry.';
    return cash == null ? 'Healthy fundamentals: profitable and on solid footing.' : 'Healthy fundamentals: profitable, cash generative and on solid footing.';
  }
  if (score >= 55) {
    if (prof != null && prof < 0.5 && growth != null && growth >= 0.6) return 'Growing quickly, but profits have not caught up yet.';
    if (cash != null && cash < 0.5) return 'Profitable on paper, but not yet turning that into much cash.';
    if (strength != null && strength < 0.5) return 'A decent business carrying a heavy debt load, which deserves a closer look.';
    return 'Mixed: real strengths, with some areas that need watching.';
  }
  if (score >= 40) {
    if (prof != null && prof < 0.3) return 'Not reliably profitable right now. Cash runway and a path to profit are what matter.';
    return 'Below-average fundamentals. This carries more risk and needs careful research.';
  }
  return 'Weak across several areas: losses, strained finances or both. High risk.';
}

// ─────────────────────────────────────────────────────────────────────────────
// screener_stats column mapping
// ─────────────────────────────────────────────────────────────────────────────

export interface CategoryColumns {
  health_profitability: number | null;
  health_financial_strength: number | null;
  health_cash_flow: number | null;
  health_growth: number | null;
  health_market_risk: number | null;
  health_valuation: number | null;
  health_score_version: number;
}

/** Maps by category name. A pillar with no data stores null, not 0. */
export function categoriesToColumns(categories: CategoryScore[], valuation: number | null = null): CategoryColumns {
  const col = (name: string) => {
    const c = categories.find((x) => x.name === name);
    return c && c.dataAvailable !== false ? c.score : null;
  };
  return {
    health_profitability: col('Profitability'),
    health_financial_strength: col('Financial Strength'),
    health_cash_flow: col('Cash Flow'),
    health_growth: col('Growth'),
    health_market_risk: col('Market Risk'),
    health_valuation: valuation,
    health_score_version: HEALTH_SCORE_METHOD,
  };
}

/** Every screener_stats health column for a computed score. Insufficient data stores no score. */
export function healthColumns(hs: HealthScore) {
  return {
    health_score: hs.insufficientData ? null : hs.score,
    health_score_grade: hs.insufficientData ? null : hs.grade,
    ...categoriesToColumns(hs.categories, hs.valuation),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Main export
// ─────────────────────────────────────────────────────────────────────────────

export function computeHealthScore(
  stats: CompanyStatistics,
  income: IncomeStatementPeriod[],
  balance: BalanceSheetPeriod[],
  cashflow: CashFlowPeriod[],
  opts: { sector?: string | null; now?: number; annual?: AnnualStatements } = {},
): HealthScore {
  const f = fundamentals(income, balance, cashflow, opts.sector ?? null, opts.now ?? Date.now(), opts.annual);
  const signals: Signals = {};

  const pillars: [string, number, Tally][] = [
    ['Profitability', 30, scoreProfitability(stats, f, signals)],
    ['Financial Strength', 25, scoreFinancialStrength(f, signals)],
    ['Cash Flow', 20, scoreCashFlow(f, signals)],
    ['Growth', 15, scoreGrowth(stats, signals)],
    ['Market Risk', 10, scoreMarketRisk(stats, f, signals)],
  ];

  // Every pillar's sub-checks add up to its max, so points with data, summed,
  // is the share of the method that was measured.
  const measured = pillars.reduce((s, [, , t]) => s + t.possible, 0);
  const coverage = Math.round((measured / (f.bankLike ? 80 : 100)) * 100);

  const inputs = pillarInputs(stats, f);
  const categories: CategoryScore[] = pillars.map(([name, max, t]) => {
    const score = t.scaled(max);
    return { name, score, max, label: t.available ? catLabel(score, max) : 'No data', dataAvailable: t.available, inputs: inputs[name] };
  });

  // Re-weight over the pillars that had data.
  const availableMax = categories.filter((c) => c.dataAvailable).reduce((s, c) => s + c.max, 0);
  const earned = categories.filter((c) => c.dataAvailable).reduce((s, c) => s + c.score, 0);
  const total = availableMax > 0 ? Math.round((earned / availableMax) * 100) : 0;

  const grade = scoreToGrade(total);
  const label =
    total >= 85 ? 'Strong' :
    total >= 70 ? 'Good' :
    total >= 55 ? 'Fair' :
    total >= 40 ? 'Weak' : 'At Risk';

  return {
    score: total,
    grade,
    label,
    summary: buildSummary(total, categories),
    categories,
    metricSignals: signals,
    valuation: valuationScore(stats),
    method: HEALTH_SCORE_METHOD,
    coverage,
    // No income statement: profit and profitability would come from one
    // /statistics margin, which is how AVX showed 30/30 on a -544% margin.
    insufficientData: coverage < MIN_COVERAGE || f.netIncome == null,
    fiscalDate: f.fiscalDate,
  };
}
