'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/use-auth';
import { isPro, tierFromUser } from '@/lib/billing/tier';
import { todayET } from '@/lib/dates/calendar-format';
import { canSeeAnother } from '@/lib/holdings/insights/gate';
import type { InsightResponse } from '@/lib/holdings/insights/types';

async function call(method: 'GET' | 'POST'): Promise<InsightResponse> {
  const res = await fetch('/api/holdings/insight', { method });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.success) throw new Error(body?.error ?? 'insight_unavailable');
  return body as InsightResponse;
}

/**
 * "Today on your stocks". `enabled` waits for the page's quotes: the server
 * reads the same shared price cache those quotes warm, and the first answer of
 * the day is the one stored for the day.
 */
export function useHoldingInsight(enabled: boolean) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const queryKey = ['holding-insight', user?.id, todayET()];
  const query = useQuery({
    queryKey,
    queryFn: () => call('GET'),
    enabled: enabled && !!user,
    staleTime: 30 * 60 * 1000,
  });
  const another = useMutation({
    mutationFn: () => call('POST'),
    onSuccess: (data) => qc.setQueryData(queryKey, data),
  });
  const pro = isPro(tierFromUser(user?.account_tier ?? null, user?.role ?? null, user?.pro_bonus_until ?? null));
  // The POST route's own gate, so the button never offers what the server refuses.
  const canAnother = canSeeAnother(pro, query.data?.shownToday ?? 0) && !query.data?.exhausted && (query.data?.shownToday ?? 0) > 0;
  return { query, another, canAnother };
}
