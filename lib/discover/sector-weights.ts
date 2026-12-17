/**
 * Each sector's share of the S&P 500, for the size of its box on Discover's
 * sector map. From SPY's holdings file (index_weights, replaced by the weekly
 * index sync) and each holding's sector in screener_stats. Two small reads,
 * cached for 12 hours: the weights move a little once a week.
 */

import { createServerClient } from '@/lib/supabase/client';
import { rget, rset } from '@/lib/cache/redis-cache';

const CACHE_KEY = 'discover:sector-weights:v1';
const TTL_SECONDS = 12 * 60 * 60;

// screener_stats speaks Yahoo's sector names (as in lib/market-data/stock-directory.ts).
const KEY_BY_SECTOR: Record<string, string> = {
  Technology: 'technology',
  'Communication Services': 'communications',
  'Consumer Cyclical': 'consumer-discretionary',
  'Financial Services': 'financials',
  Healthcare: 'healthcare',
  Industrials: 'industrials',
  'Consumer Defensive': 'consumer-staples',
  Energy: 'energy',
  Utilities: 'utilities',
  'Real Estate': 'real-estate',
  'Basic Materials': 'materials',
};

export interface SectorWeights {
  /** Percent of the S&P 500 by sector key. */
  weights: Record<string, number>;
  /** Date of the holdings file the weights come from. */
  asOf: string;
}

export async function getSectorWeights(): Promise<SectorWeights | null> {
  const cached = await rget<SectorWeights>(CACHE_KEY);
  if (cached) return cached;

  const supabase = createServerClient();
  // About 503 rows, under PostgREST's 1000-row cap.
  const { data: rows, error } = await supabase.from('index_weights').select('ticker, weight_pct, as_of').eq('index_id', 'sp500');
  if (error || !rows?.length) {
    if (error) console.error('[sector-weights] index_weights:', error.message);
    return null;
  }
  const { data: stats, error: statsError } = await supabase.from('screener_stats').select('ticker, sector').in('ticker', rows.map((r) => r.ticker));
  if (statsError) {
    console.error('[sector-weights] screener_stats:', statsError.message);
    return null;
  }
  const sectorOf = new Map((stats ?? []).map((s) => [s.ticker as string, KEY_BY_SECTOR[s.sector as string]]));

  const weights: Record<string, number> = {};
  for (const r of rows) {
    const key = sectorOf.get(r.ticker);
    if (key) weights[key] = (weights[key] ?? 0) + Number(r.weight_pct);
  }
  const result = { weights, asOf: rows.reduce((m, r) => (r.as_of > m ? r.as_of : m), rows[0].as_of as string) };
  // Most of the index unclassified would size the map wrong: show it unweighted instead.
  if (Object.values(weights).reduce((s, w) => s + w, 0) < 90) return null;
  void rset(CACHE_KEY, result, TTL_SECONDS);
  return result;
}
