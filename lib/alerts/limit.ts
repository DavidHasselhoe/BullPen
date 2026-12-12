import { createServerClient } from '@/lib/supabase/client';
import { getTier, isPro } from '@/lib/billing/tier';
import { FREE_ACTIVE_ALERT_LIMIT } from '@/types/alerts';

export const ALERT_LIMIT_ERROR = {
  success: false,
  code: 'free_limit_reached',
  error: `Free accounts can have alerts on ${FREE_ACTIVE_ALERT_LIMIT} stocks. Pause alerts on a stock to free up a slot, or upgrade to Pro for unlimited.`,
} as const;

/**
 * May this user have an active alert on `symbol`? The one gate for creating and
 * resuming, from the app or from Bull. The free cap counts stocks, not alerts:
 * a second condition on a stock that already has an active one is always fine.
 */
export async function canActivateAlert(userId: string, symbol: string): Promise<boolean> {
  if (isPro(await getTier(userId))) return true;
  const { data } = await createServerClient()
    .from('user_alerts')
    .select('symbol')
    .eq('user_id', userId)
    .eq('is_active', true);
  const active = new Set((data ?? []).map((r) => r.symbol as string));
  return active.has(symbol) || active.size < FREE_ACTIVE_ALERT_LIMIT;
}
