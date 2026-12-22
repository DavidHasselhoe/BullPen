/**
 * The new landing hero's answers: six stocks people know, each with its last
 * move, why it moved, and four plain numbers.
 *
 * Reads only what is already stored (move stories someone asked for, daily
 * closes, screener_stats, industry medians): no AI and no market-data credits.
 * Nothing is written for the page. A stock whose last day needed no story says
 * so and names the number that stands out most.
 */

import { rget, rset } from '@/lib/cache/redis-cache';
import { createServerClient } from '@/lib/supabase/client';
import { getBenchmarks } from '@/lib/finance/sector-benchmarks';
import { HEALTH_CATEGORIES, buildSummary, healthCategoryLabel } from '@/lib/finance/health-score';
import { getDisplayNames } from '@/lib/market-data/display-names';
import { WHY_TODAY_MIN_MOVE } from '@/lib/ai/why-today-shared';

export interface LandingStock {
  ticker: string;
  name: string;
  changePct: number;
  /** YYYY-MM-DD, the session the move belongs to. */
  date: string;
  /** False when the move may have been read before the bell. */
  closed: boolean;
  text: string;
  /** True when BullPen wrote `text` from the news, false when it is worked out from the numbers. */
  story: boolean;
  health: number;
  grade: string;
  growthPct: number;
  pe: number;
  typicalPe: number | null;
  offHighPct: number;
  high: number;
  /** For the two cards further down that show one stock's numbers. */
  ev: number;
  typicalEv: number | null;
  pillars: Array<{ label: string; score: number; max: number }>;
  healthSummary: string;
  /** YYYY-MM-DD the stored numbers were last refreshed. */
  statsDate: string;
}

/** Known names, tech and everyday brands taking turns. All S&P 500, so all have daily closes. */
const ROSTER = ['AAPL', 'KO', 'NVDA', 'DIS', 'TSLA', 'COST', 'GOOGL', 'NKE', 'MSFT', 'MCD', 'AMZN', 'NFLX', 'META', 'SBUX', 'WMT'];
const COUNT = 6;
const STORY_MAX_AGE_DAYS = 21;
const KEY = 'landing:stocks:v4';
const TTL_SECONDS = 15 * 60;

type Close = { ticker: string; date: string; close: number };
type Story = { ticker: string; session_date: string; change_pct: number; text: string };
type Stats = {
  ticker: string; sector: string | null; industry: string | null; pe_ratio: number | null;
  revenue_growth_yoy: number | null; week52_high: number | null; health_score: number | null; health_score_grade: string | null;
  ev_to_ebitda: number | null; updated_at: string;
} & Record<(typeof HEALTH_CATEGORIES)[number]['column'], number | null>;
type Numbers = Pick<LandingStock, 'growthPct' | 'pe' | 'typicalPe' | 'offHighPct' | 'high'>;

/** The numbers that stand out, strongest first, each as a sentence. */
export function standouts(n: Numbers): Array<{ kind: string; weight: number; text: string }> {
  const ratio = n.typicalPe ? n.pe / n.typicalPe : 1;
  return [
    {
      kind: 'growth',
      weight: Math.abs(n.growthPct) / 20,
      text: `Its sales ${n.growthPct < 0 ? 'fell' : 'grew'} ${Math.abs(n.growthPct).toFixed(1)}% in the latest quarter compared with a year earlier.`,
    },
    {
      kind: 'price',
      weight: Math.abs(Math.log(ratio)) / Math.log(1.4),
      text: `Investors pay ${ratio > 1 ? 'more' : 'less'} for it than for a typical company like it: $${n.pe.toFixed(2)} for each $1 of yearly profit, against $${n.typicalPe?.toFixed(2)}.`,
    },
    {
      kind: 'high',
      weight: n.offHighPct / 25,
      text: n.offHighPct < 5
        ? `It is within 5% of its highest price in a year.`
        : `It is ${n.offHighPct.toFixed(1)}% below its highest price in a year, which was $${n.high.toFixed(2)}.`,
    },
  ].sort((a, b) => b.weight - a.weight);
}

async function build(): Promise<LandingStock[]> {
  const db = createServerClient();
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
  const [stories, closes, stats, names] = await Promise.all([
    db.from('stock_move_stories' as never).select('ticker, session_date, change_pct, text').eq('language', 'en')
      .in('ticker', ROSTER).gte('session_date', daysAgo(STORY_MAX_AGE_DAYS)).order('session_date', { ascending: false }),
    // 15 tickers over about 20 sessions stays under PostgREST's 1000 rows.
    db.from('daily_closes' as never).select('ticker, date, close')
      .in('ticker', ROSTER).gte('date', daysAgo(STORY_MAX_AGE_DAYS + 7)).order('date', { ascending: false }),
    db.from('screener_stats')
      .select('ticker, sector, industry, pe_ratio, revenue_growth_yoy, week52_high, health_score, health_score_grade, ev_to_ebitda, updated_at, health_profitability, health_financial_strength, health_cash_flow, health_growth, health_market_risk').in('ticker', ROSTER),
    getDisplayNames(ROSTER),
  ]);
  if (stories.error || closes.error || stats.error) throw stories.error ?? closes.error ?? stats.error;

  const all: Array<LandingStock & { quietFacts: ReturnType<typeof standouts> }> = [];
  for (const ticker of ROSTER) {
    const s = (stats.data as unknown as Stats[]).find((r) => r.ticker === ticker);
    const days = (closes.data as unknown as Close[]).filter((r) => r.ticker === ticker);
    if (!s || days.length < 2 || !(Number(s.pe_ratio) > 0) || s.revenue_growth_yoy == null || !s.week52_high || s.health_score == null || !s.health_score_grade) continue;
    if (!(Number(s.ev_to_ebitda) > 0) || HEALTH_CATEGORIES.some((c) => s[c.column] == null)) continue;
    const moveOn = (i: number) => (i >= 0 && days[i + 1] ? (days[i].close / days[i + 1].close - 1) * 100 : null);

    const story = (stories.data as unknown as Story[]).find(
      (r) => r.ticker === ticker && Math.abs(r.change_pct) >= WHY_TODAY_MIN_MOVE && !/^no (new )?company news/i.test(r.text.trim()));
    // The story keeps the move at the moment it was written. The close is the
    // truer number once stored, unless the day turned around after the story.
    const closeMove = story ? moveOn(days.findIndex((d) => d.date === story.session_date)) : moveOn(0)!;
    if (story && closeMove != null && Math.sign(closeMove) !== Math.sign(story.change_pct)) continue;

    const typical = (await getBenchmarks(s.sector, s.industry))?.benchmarks;
    const typicalPe = typical?.pe_ratio?.median ?? null;
    const pillars = HEALTH_CATEGORIES.map((c) => ({ name: c.name, label: healthCategoryLabel(c.name), score: Number(s[c.column]), max: c.max }));
    // A story newer than the last stored close carries that day's move.
    const price = days[0].close * (story && story.session_date > days[0].date ? 1 + Number(story.change_pct) / 100 : 1);
    const numbers: Numbers = {
      growthPct: Number(s.revenue_growth_yoy),
      pe: Number(s.pe_ratio),
      typicalPe,
      high: Number(s.week52_high),
      offHighPct: Math.max(0, (1 - price / Number(s.week52_high)) * 100),
    };
    all.push({
      ticker,
      name: names.get(ticker) ?? ticker,
      changePct: closeMove ?? Number(story!.change_pct),
      date: story?.session_date ?? days[0].date,
      closed: closeMove != null,
      // "Micron ($MU)" reads as code to someone new; the app links cashtags, this page can't.
      text: story ? story.text.trim().replace(/\$([A-Z]{1,5})\b/g, '$1') : '',
      story: !!story,
      health: s.health_score,
      grade: s.health_score_grade,
      ...numbers,
      ev: Number(s.ev_to_ebitda),
      typicalEv: typical?.ev_to_ebitda?.median ?? null,
      pillars,
      healthSummary: buildSummary(s.health_score, pillars),
      statsDate: s.updated_at.slice(0, 10),
      quietFacts: standouts(numbers),
    });
  }

  // Real stories lead, newest first, with a quieter stock between each.
  const told = all.filter((s) => s.story).sort((a, b) => b.date.localeCompare(a.date));
  const quiet = all.filter((s) => !s.story);
  const picked: typeof all = [];
  while (picked.length < COUNT && told.length + quiet.length > 0) {
    const from = picked.length % 2 === 0 ? (told.length ? told : quiet) : quiet.length ? quiet : told;
    picked.push(from.shift()!);
  }

  // Two quiet stocks in a row should not make the same point, unless the other points are weak.
  let lastKind = '';
  return picked.map(({ quietFacts, ...s }) => {
    if (s.story) return s;
    const fact = quietFacts.find((f) => f.kind !== lastKind && f.weight >= 0.3) ?? quietFacts[0];
    lastKind = fact.kind;
    const day = Math.abs(s.changePct) < WHY_TODAY_MIN_MOVE ? 'An ordinary day, with nothing to explain.' : 'A big day. BullPen has not written this one up yet.';
    return { ...s, text: `${day} ${fact.text}` };
  });
}

/** Never throws: an empty list leaves the hero with its headline and search. */
export async function getLandingStocks(): Promise<LandingStock[]> {
  try {
    const cached = await rget<LandingStock[]>(KEY);
    if (cached) return cached;
    const fresh = await build();
    if (fresh.length > 0) void rset(KEY, fresh, TTL_SECONDS);
    return fresh;
  } catch (err) {
    console.error('[landing-stocks] failed:', err);
    return [];
  }
}
