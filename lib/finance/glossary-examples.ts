import { createServerClient } from '@/lib/supabase/client';
import { SIGNIFICANT_TICKERS } from '@/lib/market-data/significant-tickers';
import { getDisplayNames } from '@/lib/market-data/display-names';

/**
 * Real values for a glossary term, from the largest companies that have one:
 * "P/E at large US companies: Apple 39.9, JPMorgan 13.3, ...". Gives a
 * beginner the term on real numbers, and gives each glossary page links to
 * stock pages, which had none.
 *
 * screener_stats only (refreshed nightly), never TwelveData. One company per
 * sector so the five aren't all tech giants, and only crawl-allowed tickers
 * (robots.ts), so every link is a page a search engine may follow.
 */
type Format = 'usdBig' | 'usd' | 'pct' | 'growth' | 'ratio' | 'beta' | 'count' | 'health';

const METRIC_BY_SLUG: Record<string, { column: string; format: Format; positiveOnly?: boolean }> = {
  'market-cap': { column: 'market_cap', format: 'usdBig' },
  'p-e': { column: 'pe_ratio', format: 'ratio', positiveOnly: true },
  'p-e-ttm': { column: 'pe_ratio', format: 'ratio', positiveOnly: true },
  'forward-p-e': { column: 'forward_pe', format: 'ratio', positiveOnly: true },
  'p-s': { column: 'ps_ratio', format: 'ratio', positiveOnly: true },
  'p-b': { column: 'pb_ratio', format: 'ratio', positiveOnly: true },
  'ev-ebitda': { column: 'ev_to_ebitda', format: 'ratio', positiveOnly: true },
  beta: { column: 'beta', format: 'beta' },
  'dividend-yield': { column: 'dividend_yield', format: 'pct', positiveOnly: true },
  payout: { column: 'payout_ratio', format: 'pct', positiveOnly: true },
  'profit-margin': { column: 'profit_margin', format: 'pct' },
  'rev-growth': { column: 'revenue_growth_yoy', format: 'growth' },
  'earn-gth': { column: 'earnings_growth_yoy', format: 'growth' },
  revenue: { column: 'revenue_ttm', format: 'usdBig', positiveOnly: true },
  eps: { column: 'eps_ttm', format: 'usd' },
  'avg-volume': { column: 'avg_volume', format: 'count' },
  '52w-high': { column: 'week52_high', format: 'usd' },
  '52w-low': { column: 'week52_low', format: 'usd' },
  'sma-50': { column: 'day50_ma', format: 'usd' },
  'sma-200': { column: 'day200_ma', format: 'usd' },
  health: { column: 'health_score', format: 'health' },
};

export interface GlossaryExample {
  ticker: string;
  name: string;
  value: string;
}

type Row = { ticker: string; sector: string | null; health_score_grade?: string | null } & Record<string, unknown>;

function format(v: number, f: Format, grade?: string | null): string {
  const n = (opts: Intl.NumberFormatOptions) => new Intl.NumberFormat('en-US', opts).format(v);
  switch (f) {
    case 'usdBig': return `$${n({ notation: 'compact', maximumFractionDigits: 1 })}`;
    case 'usd': return n({ style: 'currency', currency: 'USD' });
    case 'pct': return n({ style: 'percent', maximumFractionDigits: 1 });
    // Stored as percent points (11.7 = 11.7%).
    case 'growth': return `${v > 0 ? '+' : ''}${n({ maximumFractionDigits: 1 })}%`;
    case 'ratio': return n({ maximumFractionDigits: 1 });
    case 'beta': return n({ maximumFractionDigits: 2 });
    case 'count': return n({ notation: 'compact', maximumFractionDigits: 1 });
    case 'health': return grade ? `${n({ maximumFractionDigits: 0 })}/100, grade ${grade}` : `${n({ maximumFractionDigits: 0 })}/100`;
  }
}

/** Five examples for a glossary slug, or [] when the term has no per-stock number (or the read fails). */
export async function getGlossaryExamples(slug: string): Promise<GlossaryExample[]> {
  const metric = METRIC_BY_SLUG[slug];
  if (!metric) return [];
  let query = createServerClient()
    .from('screener_stats')
    .select(`ticker, sector, ${metric.column}${metric.format === 'health' ? ', health_score_grade' : ''}`)
    .not(metric.column, 'is', null)
    .order('market_cap', { ascending: false, nullsFirst: false })
    .limit(80);
  if (metric.positiveOnly) query = query.gt(metric.column, 0);
  const { data, error } = await query.returns<Row[]>();
  if (error || !data) return [];

  const picked: Row[] = [];
  const sectors = new Set<string | null>();
  for (const row of data) {
    if (!SIGNIFICANT_TICKERS.has(row.ticker) || sectors.has(row.sector)) continue;
    sectors.add(row.sector);
    picked.push(row);
    if (picked.length === 5) break;
  }
  const names = await getDisplayNames(picked.map((r) => r.ticker)).catch(() => new Map<string, string>());
  return picked.map((r) => ({
    ticker: r.ticker,
    name: names.get(r.ticker) ?? r.ticker,
    value: format(Number(r[metric.column]), metric.format, r.health_score_grade),
  }));
}
