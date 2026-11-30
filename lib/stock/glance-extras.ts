import { cache } from 'react';
import { createServerClient } from '@/lib/supabase/client';
import { getCached } from '@/lib/cache/market-data-cache';
import { getDisplayNames } from '@/lib/market-data/display-names';
import { HEALTH_CATEGORIES, healthCategoryLabel } from '@/lib/finance/health-score';

/**
 * The parts of the stock page that search engines could not see, read for the
 * server-rendered glance: what the company does, and its Health Score.
 *
 * The cards that show these render in the browser and get their data from
 * /api/stock/..., which robots.txt disallows, so even Google's renderer got
 * nothing from them (docs/research/ssr-seo-2026-11-26.md). Cache and database
 * reads only, never TwelveData: a crawl costs no credits. A miss leaves the
 * section out.
 */
export interface GlanceHealth {
  score: number;
  grade: string | null;
  pillars: Array<{ label: string; score: number; max: number }>;
}

export interface GlanceExtras {
  description: string | null;
  health: GlanceHealth | null;
  /** Trailing 12 months, USD only (screener_stats); null for other reporting currencies. */
  revenueTtm: number | null;
  /** The Competitors card's list (30-day cache); empty when nobody has opened it yet. */
  competitors: Array<{ ticker: string; name: string }>;
}

type HealthRow = { health_score: number | null; health_score_grade: string | null; revenue_ttm: number | null; currency: string | null } & Partial<Record<(typeof HEALTH_CATEGORIES)[number]['column'], number | null>>;

/**
 * The ticker's Health Score row, once per request (React cache): the stock
 * page's generateMetadata puts the grade in the title, and the glance below
 * reads the same row.
 */
export const readHealthRow = cache(async (ticker: string): Promise<HealthRow | null> =>
  createServerClient()
    .from('screener_stats')
    .select(`health_score, health_score_grade, revenue_ttm, currency, ${HEALTH_CATEGORIES.map((c) => c.column).join(', ')}`)
    .eq('ticker', ticker)
    .maybeSingle<HealthRow>()
    .then(({ data }) => data, () => null),
);

export async function getGlanceExtras(ticker: string, locale: string): Promise<GlanceExtras> {
  const [healthRow, description, competitors] = await Promise.all([
    readHealthRow(ticker),
    // The profile text is English. Other languages get the translated copy in
    // the Profile card above; translating here would put an AI call in front of
    // the first byte.
    locale === 'en' ? readDescription(ticker) : Promise.resolve(null),
    // Cache only: the route that fills it calls the model, and only for signed-in
    // readers. Its names are raw ("MICROSOFT CORP", or just "PEP"), so the
    // page's own display names replace them.
    getCached<Array<{ ticker: string }>>(`competitors:${ticker}`)
      .then(async (list) => {
        const tickers = (list ?? []).map((c) => c.ticker);
        const names = tickers.length > 0 ? await getDisplayNames(tickers) : new Map<string, string>();
        return tickers.map((t) => ({ ticker: t, name: names.get(t) ?? t }));
      })
      .catch(() => []),
  ]);

  const health: GlanceHealth | null =
    healthRow?.health_score != null
      ? {
          score: healthRow.health_score,
          grade: healthRow.health_score_grade,
          pillars: HEALTH_CATEGORIES.flatMap((c) => {
            const score = healthRow[c.column];
            return score == null ? [] : [{ label: healthCategoryLabel(c.name), score, max: c.max }];
          }),
        }
      : null;

  const revenueTtm = healthRow?.revenue_ttm != null && healthRow.revenue_ttm > 0 && (healthRow.currency ?? 'USD') === 'USD' ? Number(healthRow.revenue_ttm) : null;
  return { description, health, revenueTtm, competitors };
}

/** The TwelveData /profile text the Profile card shows (7-day cache), else the copy kept in company_descriptions. */
async function readDescription(ticker: string): Promise<string | null> {
  const usable = (s: string | null | undefined) => (s && s.trim().length >= 40 ? s.trim() : null);
  const cached = await getCached<{ profile?: { description?: string | null } }>(`profile:${ticker}`);
  const fromProfile = usable(cached?.profile?.description);
  if (fromProfile) return fromProfile;
  const { data } = await createServerClient()
    .from('company_descriptions')
    .select('description')
    .eq('ticker', ticker)
    .maybeSingle<{ description: string | null }>();
  return usable(data?.description);
}
