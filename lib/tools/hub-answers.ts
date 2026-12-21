import { getCached, setCached } from '@/lib/cache/market-data-cache';
import { fetchCompareCompany } from '@/lib/compare/fetch-compare-company';
import { addDays, todayET } from '@/lib/dates/calendar-format';
import { getStockCandlesLongRange } from '@/lib/market-data';
import { attachCalendarMeta } from '@/lib/market-data/calendar-market-cap';
import { getCalendarRange } from '@/lib/market-data/calendar-days';
import { onePerCompany } from '@/lib/market-data/calendar-share-classes';
import { displayCompanyName } from '@/lib/market-data/company-name';
import { getEconomyPage } from '@/lib/market-data/economic-results';
import { getActiveUniverse } from '@/lib/market-data/screener-universe';
import { tryReserveOrganicCredits } from '@/lib/twelvedata/credit-budget';
import type { EarningsCalendarItem } from '@/lib/twelvedata/twelvedata-client';
import { logger } from '@/lib/utils/logger';

/**
 * The answers beside the questions on the tools page. Everything is read from
 * what the crons already stored, except Coca-Cola's price five years ago: one
 * TwelveData credit per refresh, 48 a day at most. Anything that can't be read
 * is null and its row says what the tool does instead.
 */
export interface HubAnswers {
  /** The biggest companies reporting in the next seven days, soonest first. At most two. */
  reports: Array<{ name: string; date: string }>;
  /** Consumer prices against a year before, in percent. */
  inflation: number | null;
  /** Coca-Cola and PepsiCo's Health Scores, the higher one first. */
  health: Array<{ name: string; score: number }> | null;
  /** What $10,000 in Coca-Cola five years ago is worth now. */
  bought: number | null;
  /** A year of dividends on $10,000 in PepsiCo, to the nearest $10. */
  dividend: number | null;
}

const TTL_SECONDS = 30 * 60;

async function nextReports(today: string): Promise<HubAnswers['reports']> {
  const [{ byDate }, universe] = await Promise.all([
    getCalendarRange<EarningsCalendarItem>('earnings', today, addDays(today, 6), { allowFetch: false }),
    getActiveUniverse(),
  ]);
  const known = new Set(universe);
  // Not the dates Nasdaq only projects, and not a company that has already reported.
  const rows = [...byDate.values()].flat().filter((r) => known.has(r.symbol) && !r.date_estimated && r.eps_actual == null);
  const big = onePerCompany((await attachCalendarMeta(rows)).filter((r) => r.market_cap), (r) => r.date)
    .sort((a, b) => b.market_cap! - a.market_cap!)
    .slice(0, 2);
  return big.sort((a, b) => a.date.localeCompare(b.date)).map((r) => ({ name: displayCompanyName(r.name ?? r.symbol, r.symbol), date: r.date }));
}

async function boughtFiveYearsAgo(): Promise<number | null> {
  if (!(await tryReserveOrganicCredits(1))) return null;
  const from = new Date();
  from.setFullYear(from.getFullYear() - 5);
  const { c } = await getStockCandlesLongRange('KO', from, new Date());
  return c.length > 1 && c[0] > 0 ? (10_000 / c[0]) * c[c.length - 1] : null;
}

export async function getHubAnswers(): Promise<HubAnswers> {
  const today = todayET();
  const key = `tools-hub:v1:${today}`;
  const cached = await getCached<HubAnswers>(key);
  if (cached) return cached;

  const soft = <T,>(what: string, p: Promise<T>, fallback: T) => p.catch((err) => { logger.error(`[tools-hub] ${what}`, err); return fallback; });
  const [reports, cpi, ko, pep, bought] = await Promise.all([
    soft('reports', nextReports(today), []),
    soft('inflation', getEconomyPage('cpi', today), null),
    soft('KO', fetchCompareCompany('KO', { cacheOnly: true }), null),
    soft('PEP', fetchCompareCompany('PEP', { cacheOnly: true }), null),
    soft('bought', boughtFiveYearsAgo(), null),
  ]);
  const scores = [ko, pep].flatMap((c) => (c?.market?.healthScore != null ? [{ name: c.name, score: Math.round(c.market.healthScore) }] : []));
  const pays = pep?.market?.dividendYield;
  const answers: HubAnswers = {
    reports,
    inflation: cpi?.latest?.metrics.find((m) => m.key === 'cpi_yoy')?.actual ?? null,
    health: scores.length === 2 ? scores.sort((a, b) => b.score - a.score) : null,
    bought,
    dividend: pays ? Math.round((pays * 10_000) / 10) * 10 : null,
  };
  void setCached(key, 'MARKET', 'tools_hub', answers, TTL_SECONDS);
  return answers;
}
