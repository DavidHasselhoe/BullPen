/**
 * GET /api/stock/[ticker]/spotlight
 *
 * Home's "Your stock up close" section: everything worth knowing about one
 * holding that BullPen already has on file. Its health score and strongest and
 * weakest pillar, its next earnings date, the tracked members of Congress who
 * traded it and the funds whose latest 13F holds it, and its biggest
 * same-industry peers.
 *
 * Stored rows only, never a TwelveData or vendor call: screener_stats, the
 * calendar the cron warms 45 days ahead (read with allowFetch: false),
 * congress_trades and the 13F tables. The free view is the same public records
 * the stock page shows to anyone, so CDN-cached; ?view=pro adds every fund's
 * quarter-over-quarter change (the Pro 13F diff) for a Pro reader, uncached.
 */

import { NextRequest, NextResponse } from 'next/server';
import { withOptionalAuth, withRateLimit } from '@/lib/security/api-security';
import { getTier, isPro } from '@/lib/billing/tier';
import { getFundMovesForSymbols, type FundMoveStatus } from '@/lib/institutions/fund-overlap';
import { createServerClient } from '@/lib/supabase/client';
import { slugToSymbol } from '@/lib/assets/asset-type';
import { validateTicker } from '@/lib/security/input-validation';
import { getTradesForSymbols } from '@/lib/congress/insights';
import { tradeDirection, type TradeDirection } from '@/lib/congress/types';
import { getFundHolders } from '@/lib/stock/subpage-data';
import { getCalendarRange } from '@/lib/market-data/calendar-days';
import { addDays, todayET } from '@/lib/dates/calendar-format';
import { HEALTH_CATEGORIES } from '@/lib/finance/health-score';
import type { EarningsCalendarItem } from '@/lib/twelvedata/twelvedata-client';
import { displayCompanyName } from '@/lib/market-data/company-name';
import { shortFundName } from '@/lib/institutions/format';

const MAX_MEMBERS = 3;
const MAX_FUNDS = 3;
const MAX_PEERS = 4;
const EARNINGS_DAYS_AHEAD = 45;

type Pillar = (typeof HEALTH_CATEGORIES)[number]['column'];

export interface Spotlight {
  symbol: string;
  name: string;
  health: { score: number; grade: string; strongest: Pillar | null; weakest: Pillar | null } | null;
  nextEarnings: { date: string; time: string | null; estimated: boolean } | null;
  /** Latest disclosure first. `date` is the trade, `disclosed` the day the public learned of it. */
  members: { slug: string; displayName: string; direction: TradeDirection; date: string; disclosed: string | null; trades: number }[];
  /**
   * Biggest change in the latest 13F first. `change` is null when the fund held
   * it steady, has no earlier quarter on file, or the change is Pro and this
   * is the free view (every row but the first).
   */
  funds: {
    slug: string; name: string; logoUrl: string | null; portfolioPct: number | null; periodOfReport: string; filedDate: string | null;
    change: { status: FundMoveStatus; pct: number | null } | null;
  }[];
  /** Free view: how many funds besides the first row changed their stake. Pro sees them, so 0. */
  hiddenFundChanges: number;
  peers: { symbol: string; name: string }[];
}

/** A move's size for ordering: opening or closing a position outranks any resize. */
const moveWeight = (m: { status: FundMoveStatus; pct: number | null } | null) =>
  !m ? -1 : m.status === 'new' || m.status === 'sold_out' ? 1000 : Math.abs(m.pct ?? 0);

type StatsRow = {
  ticker: string; name: string | null; industry: string | null; health_score: number | null; health_score_grade: string | null;
} & Partial<Record<Pillar, number | null>>;

/**
 * Strongest and weakest pillar by share of its own maximum. A spread under 25
 * points says nothing stands out, so no pillar is named rather than the
 * difference between "Excellent" and "Excellent".
 */
function pillarExtremes(row: Partial<Record<Pillar, number | null>>): { strongest: Pillar | null; weakest: Pillar | null } {
  const scored = HEALTH_CATEGORIES
    .filter((c) => row[c.column] != null)
    .map((c) => ({ column: c.column, ratio: Number(row[c.column]) / c.max }));
  if (scored.length < 2) return { strongest: null, weakest: null };
  const sorted = [...scored].sort((a, b) => b.ratio - a.ratio);
  const top = sorted[0];
  const bottom = sorted[sorted.length - 1];
  if (top.ratio - bottom.ratio < 0.25) return { strongest: null, weakest: null };
  return { strongest: top.column, weakest: bottom.column };
}

async function nextEarnings(symbol: string): Promise<Spotlight['nextEarnings']> {
  const today = todayET();
  const { byDate } = await getCalendarRange<EarningsCalendarItem>('earnings', today, addDays(today, EARNINGS_DAYS_AHEAD), { allowFetch: false });
  const row = [...byDate.values()]
    .flat()
    .filter((r) => r.symbol?.toUpperCase() === symbol)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  return row ? { date: row.date, time: row.time ?? null, estimated: !!row.date_estimated } : null;
}

async function buildSpotlight(symbol: string, pro: boolean): Promise<Spotlight> {
  const db = createServerClient();
  const pillarColumns = HEALTH_CATEGORIES.map((c) => c.column).join(', ');
  const { data: stats, error } = await db
    .from('screener_stats')
    .select(`ticker, name, industry, health_score, health_score_grade, ${pillarColumns}`)
    .eq('ticker', symbol)
    .maybeSingle();
  if (error) throw error;
  const row = stats as StatsRow | null;

  const [trades, holders, moves, earnings, peerRows] = await Promise.all([
    getTradesForSymbols([symbol], 365, 1000),
    getFundHolders(symbol),
    getFundMovesForSymbols([symbol]),
    // A cold calendar cache is "no date on file", not a failed section.
    nextEarnings(symbol).catch(() => null),
    row?.industry
      ? db
          .from('screener_stats')
          .select('ticker, name')
          .eq('industry', row.industry)
          .neq('ticker', symbol)
          .not('market_cap', 'is', null)
          .order('market_cap', { ascending: false })
          // Extra rows: another share class of the same company is dropped below.
          .limit(MAX_PEERS + 4)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (peerRows.error) throw peerRows.error;

  // One line per member: their latest trade in it, and how many in the year.
  const byMember = new Map<string, Spotlight['members'][number]>();
  for (const t of trades) {
    const seen = byMember.get(t.slug);
    if (seen) { seen.trades++; continue; }
    byMember.set(t.slug, {
      slug: t.slug, displayName: t.displayName, direction: tradeDirection(t.tradeType),
      date: t.transactionDate, disclosed: t.disclosureDate, trades: 1,
    });
  }
  // When the public learned of it, not when it happened: a trade surfaces 30 to 45 days late.
  const members = [...byMember.values()]
    .sort((a, b) => (b.disclosed ?? b.date).localeCompare(a.disclosed ?? a.date))
    .slice(0, MAX_MEMBERS);

  type FundRow = Spotlight['funds'][number];
  const moveBySlug = new Map(moves.map((m) => [m.fund.slug, m]));
  const held: FundRow[] = holders.map((h) => {
    const m = moveBySlug.get(h.fund.slug);
    return {
      slug: h.fund.slug, name: shortFundName(h.fund.name), logoUrl: h.fund.logoUrl, portfolioPct: h.portfolioPct,
      periodOfReport: h.periodOfReport, filedDate: h.filedDate,
      change: m ? { status: m.status, pct: m.sharesChangePct } : null,
    };
  });
  // A fund that sold out no longer lists it, so it is not among the holders.
  const soldOut: FundRow[] = moves
    .filter((m) => m.status === 'sold_out')
    .map((m) => ({
      slug: m.fund.slug, name: shortFundName(m.fund.name), logoUrl: m.fund.logoUrl, portfolioPct: null,
      periodOfReport: m.period, filedDate: null, change: { status: m.status, pct: null },
    }));
  // By conviction, not dollars: 9% of Tiger's portfolio says more than 1% of Citadel's.
  const byConviction = (a: FundRow, b: FundRow) => (b.portfolioPct ?? 0) - (a.portfolioPct ?? 0);
  const byChange = [...held, ...soldOut].sort((a, b) => moveWeight(b.change) - moveWeight(a.change) || byConviction(a, b));

  let funds: FundRow[];
  let hiddenFundChanges = 0;
  if (pro) {
    funds = byChange.slice(0, MAX_FUNDS);
  } else {
    // Like the stock page's fund list: the first row's change and % are free,
    // the rest is the Pro 13F diff. The rest are holders by conviction, so a
    // row never reads "holds it" for a fund that sold out.
    const first = byChange[0];
    const rest = held.filter((f) => f.slug !== first?.slug).sort(byConviction).slice(0, MAX_FUNDS - 1);
    funds = first ? [first, ...rest.map((f) => ({ ...f, portfolioPct: null, change: null }))] : [];
    hiddenFundChanges = moves.length - (first?.change ? 1 : 0);
  }

  const name = row?.name && row.name !== symbol ? displayCompanyName(row.name, symbol) : symbol;
  return {
    symbol,
    name,
    health:
      row?.health_score != null && row.health_score_grade
        ? { score: row.health_score, grade: row.health_score_grade, ...pillarExtremes(row) }
        : null,
    nextEarnings: earnings,
    members,
    funds,
    hiddenFundChanges,
    peers: ((peerRows.data ?? []) as { ticker: string; name: string | null }[])
      .map((p) => ({ symbol: p.ticker, name: p.name ? displayCompanyName(p.name, p.ticker) : p.ticker }))
      // GOOG is not a peer of GOOGL: another share class reads as the same name.
      .filter((p) => p.name !== name)
      .slice(0, MAX_PEERS),
  };
}

async function symbolOf(context: unknown): Promise<string | null> {
  const { params } = (context ?? {}) as { params: Promise<{ ticker: string }> };
  const check = validateTicker(slugToSymbol((await params).ticker));
  return check.valid && check.normalized ? check.normalized.toUpperCase() : null;
}

async function respond(symbol: string | null, pro: boolean, cache: string): Promise<NextResponse> {
  if (!symbol) return NextResponse.json({ success: false, error: 'Invalid ticker' }, { status: 400 });
  try {
    const res = NextResponse.json({ success: true, spotlight: await buildSpotlight(symbol, pro) });
    res.headers.set('Cache-Control', cache);
    return res;
  } catch (err) {
    console.error(`[spotlight] ${symbol} failed`, err);
    return NextResponse.json({ success: false, error: 'Failed to load' }, { status: 500 });
  }
}

const RATE_LIMIT = { windowMs: 60 * 1000, maxRequests: 60 };

/** The free view: public records only, the same for everyone, so CDN-cached. */
const publicGet = withRateLimit(async (_req: NextRequest, context?: unknown) =>
  respond(await symbolOf(context), false, 'public, s-maxage=3600, stale-while-revalidate=86400'), RATE_LIMIT);

/** ?view=pro: every fund's change for a Pro reader, never cached where another reader could get it. */
const proGet = withOptionalAuth(async (_req, context, session) => {
  const pro = session ? isPro(await getTier(session.userId)) : false;
  return respond(await symbolOf(context), pro, 'private, no-store');
}, { rateLimit: RATE_LIMIT });

export function GET(request: NextRequest, context: { params: Promise<{ ticker: string }> }): Promise<NextResponse> {
  return request.nextUrl.searchParams.get('view') === 'pro' ? proGet(request, context) : publicGet(request, context);
}
