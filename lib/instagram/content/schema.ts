import { z } from 'zod';

/**
 * Claude only ever writes the two fields below — every factual detail
 * (tickers, company names, dates, times) is assembled from real data before
 * the model is called (see earnings-calendar.ts) and never re-derived from
 * its output. This schema exists purely to validate the creative copy.
 */
export const HookAndCaptionSchema = z.object({
  headline: z.string().min(1).max(120),
  caption: z.string().min(1).max(2200), // Instagram's own caption length cap
});

export type HookAndCaption = z.infer<typeof HookAndCaptionSchema>;

/** Strip markdown fences the model sometimes adds despite instructions. */
export function stripFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '');
}

/** Find the first {...} JSON object in a blob — last-resort recovery if the model adds prose. */
export function extractJsonObject(raw: string): string {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end === -1 || end < start) return raw;
  return raw.slice(start, end + 1);
}

/** Parse + validate the model's hook/caption output. Throws a descriptive error on failure. */
export function parseHookAndCaption(raw: string): HookAndCaption {
  if (!raw || raw.trim().length === 0) {
    throw new Error('Model returned empty response');
  }

  const stripped = stripFences(raw);
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripped);
  } catch {
    const extracted = extractJsonObject(stripped);
    try {
      parsed = JSON.parse(extracted);
    } catch (innerErr) {
      throw new Error(
        `JSON parse failed. Raw (first 300 chars): ${stripped.slice(0, 300)}. Error: ${innerErr}`
      );
    }
  }

  const result = HookAndCaptionSchema.safeParse(parsed);
  if (!result.success) {
    throw new Error(`Schema validation failed: ${result.error.message}`);
  }
  return result.data;
}

/**
 * One earnings-calendar slide row — real data only, never LLM-derived.
 * Shape stored verbatim in instagram_posts.slides for the 'earnings_calendar'
 * content type.
 */
export interface EarningsSlideCompany {
  symbol: string;
  name: string;
  date: string; // YYYY-MM-DD
  time: 'BMO' | 'AMC' | null;
  /** Consensus/analyst EPS estimate for this report, sourced the same way
   *  as date/time (Claude web search, grounded in real analyst estimates —
   *  see earnings-web-search.ts) — never the model's own guess. Null when
   *  no estimate could be confirmed. */
  epsEstimate: number | null;
  marketCap: number | null;
  /** Resolved once at generation time via /api/logo/[ticker] (the same
   *  self-healing proxy CompanyLogo uses elsewhere in the app) — null when
   *  no logo could be resolved. Pre-resolving here means the render route
   *  only ever sees a known-good URL or null, never has to follow a
   *  redirect or handle a 404 itself. */
  logoUrl: string | null;
}

export interface EarningsCalendarSlides {
  contentType: 'earnings_calendar';
  headline: string;
  weekLabel: string; // e.g. "Aug 10-14, 2026"
  companies: EarningsSlideCompany[];
  overflowCount: number; // companies beyond what fits on the list slides
  caption: string;
}

/**
 * One earnings-results slide row — the Saturday "how did the week go"
 * recap's companion to EarningsSlideCompany above. Only ever built from a
 * company with BOTH a confirmed estimate and a confirmed actual (see
 * earnings-results.ts) — unlike the forward-looking calendar, there's no
 * "N/A, check back later" state here, so epsEstimate/epsActual are
 * non-nullable.
 */
export interface EarningsResultCompany {
  symbol: string;
  name: string;
  date: string; // YYYY-MM-DD, the report date
  time: 'BMO' | 'AMC' | null;
  epsEstimate: number;
  epsActual: number;
  /** eps_actual vs eps_estimate surprise, as a percent. Null on the rare
   *  case where a fallback source confirmed actual/estimate but not the
   *  precomputed surprise — the badge status below never depends on it. */
  surprisePercent: number | null;
  /** actual >= estimate, the same rule components/stock/EarningsCalendar.tsx
   *  already uses in-app for its beat/miss streak — a company that met the
   *  number exactly counts as a beat there, so it does here too. */
  status: 'beat' | 'missed';
  marketCap: number | null;
  logoUrl: string | null;
}

export interface EarningsResultsSlides {
  contentType: 'earnings_results';
  headline: string;
  weekLabel: string; // e.g. "Aug 17-21, 2026"
  companies: EarningsResultCompany[];
  beatCount: number;
  missedCount: number;
  overflowCount: number; // companies beyond what fits on the list slides
  caption: string;
}

/**
 * One Market Movers row — real TwelveData quote data only, never
 * LLM-derived. Shape stored verbatim in instagram_posts.slides for the
 * 'market_movers' content type.
 */
export interface MarketMoverEntry {
  symbol: string;
  name: string;
  changePercent: number; // signed: +13.70 or -8.60
  price: number;
  logoUrl: string | null;
}

export interface MarketMoversSlides {
  contentType: 'market_movers';
  dateLabel: string; // e.g. "Aug 24, 2026", "Sep 7-11, 2026", "September 2026"
  /** 'week' or 'month' for those editions (content types market_movers_weekly
   *  and market_movers_monthly); undefined for the daily post. */
  period?: 'week' | 'month';
  /** Set for an off-schedule special edition (e.g. "Pre-Market") — undefined
   *  for the regular post-close 3x/week post, which reads as "Daily". */
  sessionLabel?: string;
  winners: MarketMoverEntry[]; // exactly 10, sorted descending by changePercent
  losers: MarketMoverEntry[]; // exactly 10, sorted ascending by changePercent (most negative first)
  caption: string;
}

/**
 * Single-company earnings deep-dive carousel — unlike the multi-company
 * calendar/results posts above, this is triggered on demand for one ticker
 * the moment its report actually drops (see lib/edgar/edgar-watch.ts), not
 * on a weekly cron. A 'draft' row is staged ahead of the report with only
 * the *_estimate fields populated (from earnings-deep-dive-estimates.ts);
 * the EDGAR watcher fills in every *_actual field and flips status to
 * 'ready' once the real press release is parsed. Every *_estimate/*_actual
 * pair is nullable independently since either half can legitimately be
 * unconfirmed (no analyst consensus for a given line item; a metric the
 * company doesn't break out that quarter).
 */
export interface EarningsDeepDiveData {
  contentType: 'earnings_deep_dive';
  ticker: string;
  companyName: string;
  logoUrl: string | null;
  reportDate: string; // YYYY-MM-DD
  reportTiming: 'BMO' | 'AMC' | null;
  /** e.g. "Q2 FY2026", or "FY2026" for a full-year-only report (see IREN) —
   *  the company's own stated fiscal period, extracted from the release
   *  itself (earnings-deep-dive-extract.ts), never computed from reportDate.
   *  null until the real filing lands; the pre-report draft doesn't know it. */
  fiscalPeriodLabel: string | null;

  // Hero / EPS
  epsEstimate: number | null;
  epsActual: number | null;
  epsStatus: 'beat' | 'missed' | 'inline' | null;
  epsSurprisePercent: number | null;
  /** Set when epsActual excludes a one-time item the release itself names
   *  (META Q3 2026: a $9.89B legal charge). Feeds the caption, so the post
   *  says why its EPS differs from the GAAP headline figure. */
  epsAdjustmentNote?: string | null;

  // Revenue
  revenueEstimate: number | null; // dollars
  revenueActual: number | null;
  revenueStatus: 'beat' | 'missed' | 'inline' | null;
  revenueYoyGrowthPercent: number | null;
  segmentLabel: string | null; // e.g. "Data Center"
  /** Consensus for segmentLabel's revenue; the scoreboard's third row needs both halves. */
  segmentRevenueEstimate?: number | null;
  segmentRevenueActual: number | null;
  segmentYoyGrowthPercent: number | null;

  // Profitability
  grossMarginActualPercent: number | null;
  grossMarginPriorQuarterPercent: number | null;
  secondaryMetricLabel: string | null; // e.g. "Free Cash Flow", "Operating Margin"
  secondaryMetricValue: number | null;
  secondaryMetricIsCurrency: boolean;

  // Guidance (next quarter)
  guidanceRevenueLow: number | null;
  guidanceRevenueHigh: number | null;
  guidanceConsensus: number | null;
  whyThisMatters: string | null; // one-liner, Claude-written, grounded in the resolved fields

  // Market reaction: the first minutes of trading after the release, read at
  // publish time (price-reaction.ts). Both null when there weren't enough prints yet.
  afterHoursChangePercent: number | null;
  priceReaction?: PriceReaction | null;

  // The story slide: what tends to move the stock more than the beat itself
  // (2026-10-29 review: 9 of 14 "beat" posts fell the next day, META on
  // capex, MRVL on its margin outlook). All optional so posts staged before
  // this existed keep rendering as 2 slides.
  /** Full-year outlook versus the company's own previous one, only as the release states it. */
  outlookDirection?: 'raised' | 'maintained' | 'lowered' | 'initiated' | 'mixed' | null;
  /** The outlook change in the release's own figures, e.g. "2026 revenue $91-92B, was $85-87B". */
  outlookNote?: string | null;
  grossMarginGuidancePercent?: number | null; // next quarter, midpoint, same basis as grossMarginActualPercent
  capexActual?: number | null; // dollars, this quarter
  capexPriorYear?: number | null; // dollars, same quarter a year earlier
  /** The one operating figure the release leads with (AWS revenue, payments volume). */
  keyMetricLabel?: string | null;
  keyMetricValueText?: string | null; // as the release states it, e.g. "$33.0B"
  keyMetricYoyPercent?: number | null;
  /** Revenue growth vs a year earlier for the quarters BEFORE this one, oldest first (SEC XBRL). */
  revenueGrowthHistory?: { periodEnd: string; yoyPercent: number }[] | null;
  /** EPS surprise %, the company's previous reported quarters, newest first (Nasdaq). */
  epsSurpriseHistory?: number[] | null;
  /** Nasdaq's consensus EPS for this report, so this quarter's bar sits on the same basis as epsSurpriseHistory. */
  epsEstimateNasdaq?: number | null;
  /** Deterministic, most market-moving first. Feeds the headline/caption so they don't lead with "beat". */
  storyPoints?: string[] | null;

  headline: string | null;
  caption: string | null;
}

/** 1-minute prices around an earnings release, for the deep dive's reaction slide. Times are unix seconds. */
export interface PriceReaction {
  /** The last regular-session close before the release, what the move is measured from. */
  baseline: number;
  closeAt: number;
  /** When the 8-K was accepted by the SEC. */
  releasedAt: number;
  asOf: number;
  session: 'pre' | 'post';
  /** The last hour of the session before, then everything since the close, oldest first. */
  points: { t: number; c: number }[];
  changePercent: number;
}

export interface EarningsDeepDiveSlides {
  contentType: 'earnings_deep_dive';
  data: EarningsDeepDiveData;
}

/** Every shape instagram_posts.slides can hold, keyed by contentType. */
/** One Weekly Pick in the scoreboard post, measured the /picks page's way. */
export interface ScoreboardPick {
  symbol: string;
  name: string;
  logoUrl: string | null;
  pickDate: string; // YYYY-MM-DD
  /** % from the first open on/after pickDate (lib/picks/performance.ts). */
  returnPct: number;
  /** SPY over the same window, same entry day. */
  benchmarkReturnPct: number;
}

export interface ScoreboardCallout extends ScoreboardPick {
  /** Why it was picked: the pick's own one-liner, from ai_stock_picks. */
  pickedFor: string;
  /** What moved it since, from a news search. Null when the search found
   *  nothing usable; the slide then shows only pickedFor. */
  movedBy: string | null;
}

/**
 * Weekly Pick track record vs the S&P 500 (content_type 'picks_scoreboard').
 * Every number comes from computePerformance(), the same maths as /picks:
 * $100 into each pick at its first open, and $100 into SPY on the same days.
 * Claude writes only the caption and the two movedBy lines.
 */
export interface PicksScoreboardSlides {
  contentType: 'picks_scoreboard';
  asOfLabel: string;   // "Oct 9, 2026"
  sinceLabel: string;  // "Jul 27"
  pickCount: number;
  totalReturnPct: number;
  benchmarkReturnPct: number;
  /** Change in the lead (points) since the previous scoreboard post. Null on the first. */
  weekChangePts: number | null;
  /** Picks ahead of SPY over their own window. */
  beatCount: number;
  /** The list slide's picks, newest first: the latest quarter's (it fits one
   *  slide, the whole record ran onto a second). Posts before 2026-11-30 list
   *  every pick and have no quarterLabel. */
  picks: ScoreboardPick[];
  /** "Q4 2026": the quarter `picks` covers. */
  quarterLabel?: string;
  /** That quarter's combined return and SPY's. Null below MIN_PICKS_FOR_HEADLINE
   *  tracked picks, the same rule the /picks page uses for its headline. */
  quarterReturnPct?: number | null;
  quarterBenchmarkPct?: number | null;
  best: ScoreboardCallout;
  worst: ScoreboardCallout;
  caption: string;
}

export type InstagramPostSlides = EarningsCalendarSlides | EarningsResultsSlides | MarketMoversSlides | EarningsDeepDiveSlides | PicksScoreboardSlides;
