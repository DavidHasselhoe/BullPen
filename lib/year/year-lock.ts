import 'server-only';
import { createServerClient } from '@/lib/supabase/client';
import { YEAR } from '@/lib/year/year-story';

/** What someone owned and followed when the year ended (migration 208, refreshed by /api/cron/lock-year). */
export interface YearLock {
  holdings: { symbol: string; quantity: number | null; avg_price: number | null; trading_currency: string | null }[];
  ever_owned: string[];
  watchlist: { symbol: string; added_at: string }[];
  /** Questions to Bull. */
  bull: number;
}

/**
 * From January 1, the copy their recap is told from. Null before that, and for
 * someone who had no stocks yet: their recap follows what they have now.
 */
export async function getYearLock(userId: string, now = new Date()): Promise<YearLock | null> {
  if (now.getUTCFullYear() <= YEAR) return null;
  const { data, error } = await createServerClient()
    .from('year_locks')
    .select('holdings, ever_owned, watchlist, bull')
    .eq('user_id', userId)
    .returns<YearLock[]>();
  // Never fall back to today's stocks here: that is the wrong recap, silently.
  if (error) throw new Error(`year_locks read failed: ${error.message}`);
  const lock = data?.[0];
  return lock && (lock.holdings.length > 0 || lock.watchlist.length > 0) ? lock : null;
}
