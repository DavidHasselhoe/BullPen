'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSignupGate, useResumeAction } from '@/components/auth/SignupGate';
import { basisLabel } from '@/components/tools/compare/CompareTables';
import { useAuth } from '@/hooks/use-auth';
import { useEntitlements } from '@/hooks/use-entitlements';
import { trackEvent } from '@/lib/analytics/track';
import type { QuotaState } from '@/lib/billing/quotas';
import type { CompareCompany } from '@/lib/compare/fetch-compare-company';

/** The AI explanation of a comparison: who gets it unasked, the free quota, the guest gate. Shared by both looks of Compare. */
export function useCompareExplain(companies: CompareCompany[]) {
  const { t } = useTranslation('tools');
  const tickersKey = companies.map((c) => c.ticker).join(',');
  // Pro gets the explanation as soon as the comparison is on screen: they are
  // paying for it, and making them wait for the compare and then again for
  // the words was two waits. Free and guests ask for it with the button.
  const { isPro } = useEntitlements();
  const { isAuthenticated } = useAuth();
  const openGate = useSignupGate();
  // The pair the button was pressed for: a click on one pair must not generate (and spend quota) for the next.
  const [requestedFor, setRequestedFor] = useState<string | null>(null);
  const [paywallQuota, setPaywallQuota] = useState<QuotaState | null>(null);

  // Everyone signed in asks for a saved explanation on load, so a refresh keeps
  // it; only Pro, or a click, generates one.
  const generate = isPro || requestedFor === tickersKey;
  const explain = useQuery<string | null, Error>({
    queryKey: ['compare-explain', tickersKey, generate],
    queryFn: async () => {
      const context = JSON.stringify({
        companies: companies.map((c) => ({
          ticker: c.ticker,
          name: c.name,
          metricsPeriod: basisLabel(c, t),
          revenueGrowthFiscalYear: c.growthYear,
          metrics: c.metrics,
          today: c.market,
          historySummary: c.history.slice(0, 4).map((h) => ({ year: h.fiscalYear, revenue: h.revenue, epsDiluted: h.epsDiluted })),
        })),
      });
      const res = await fetch('/api/ai/compare-explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ context, tickers: companies.map((c) => c.ticker), cachedOnly: !generate }),
      });
      const json = await res.json().catch(() => ({}));
      // Today's free explanations are used up: the paywall says so, not an error line.
      if (res.status === 402 && json.quota) {
        setPaywallQuota(json.quota as QuotaState);
        throw new Error('quota_exceeded');
      }
      if (!json.success) throw new Error(json.error || t('compareExplainFailed'));
      if (!generate) return (json.explanation as string | null) ?? null;
      if (!json.explanation) throw new Error(t('compareExplainFailed'));
      return json.explanation as string;
    },
    // The server keeps it for a week; this just saves the round trip within a visit.
    staleTime: 60 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: false,
    enabled: isAuthenticated && companies.length >= 2,
  });
  // Only a real generation shows progress; the quick saved-copy check on load stays silent.
  const generating = generate && explain.isFetching;
  const explainText = explain.data ?? null;
  // A failed saved-copy check on load is silent: the button is still there.
  const explainError = generate && explain.error && explain.error.message !== 'quota_exceeded' ? explain.error.message : null;

  function runExplain() {
    if (!isAuthenticated) {
      openGate({ source: 'compare_explain', context: t('compareExplainGuestContext'), resume: `compare-explain:${tickersKey}` });
      return;
    }
    trackEvent('compare_explain_clicked', { tickers: tickersKey, pro: isPro });
    if (generate) void explain.refetch();
    else setRequestedFor(tickersKey);
  }

  // Back from signing up: finish the explanation they asked for.
  useResumeAction('compare-explain', (value) => {
    if (value !== tickersKey) return false;
    setRequestedFor(tickersKey);
    return true;
  });

  return {
    text: explainText,
    error: explainError,
    generating,
    run: runExplain,
    /** Pro never sees the button: their explanation is already on its way. */
    showButton: !(isPro && isAuthenticated) && !explainText,
    paywallQuota,
    closePaywall: () => setPaywallQuota(null),
  };
}
