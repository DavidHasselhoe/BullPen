'use client';

// One ticker's Deep Dive: finding the saved report, starting a new one,
// following it while it is written, and what a regenerate costs. Everything on
// the page that isn't looks, so the old page and the new one can't drift apart.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useQueryClient } from '@tanstack/react-query';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { useAuth } from '@/hooks/use-auth';
import { useExperienceLevel } from '@/hooks/use-experience-level';
import { useHoldings } from '@/hooks/use-holdings';
import { useMarkEntityNotificationsRead } from '@/hooks/use-notifications';
import { useInvalidateQuota, useQuota } from '@/hooks/use-quota';
import type { DeepDiveReport as Report } from '@/lib/ai/deep-dive/schema';
import { trackEvent } from '@/lib/analytics/track';
import type { QuotaState } from '@/lib/billing/quotas';
import { isOpenPosition } from '@/lib/holdings/open-position';

export type DeepDivePhase = 'loading' | 'idle' | 'generating' | 'done' | 'error';
type ErrorCode = 'parse_failed' | 'rate_limited' | 'payment_required' | 'invalid_key' | 'unknown';
export type DivePhase = 'reading_data' | 'searching' | 'reasoning' | 'composing';

const DIVE_PHASE_ORDER: Record<DivePhase, number> = { reading_data: 0, searching: 1, reasoning: 2, composing: 3 };

const POLL_INTERVAL_MS = 2500;

interface StatusResponse {
  success: boolean;
  status?: 'pending' | 'done' | 'error';
  phase?: DivePhase | null;
  report?: Report | null;
  errorCode?: ErrorCode | null;
}

export function useDeepDive() {
  const { t } = useTranslation('tools');
  const params = useParams();
  const searchParams = useSearchParams();
  const rawTicker = (params.ticker as string) ?? '';
  const symbol = rawTicker.toUpperCase();
  const { isAuthenticated, isLoading: authLoading } = useAuth();

  const divePhaseLabels = [
    t('deepDivePhaseReadingData', 'Reading fundamentals…'),
    t('deepDivePhaseSearching', 'Researching the web…'),
    t('deepDivePhaseReasoning', 'Reasoning through the analysis…'),
    t('deepDivePhaseComposing', 'Composing the report…'),
  ];

  const { level } = useExperienceLevel();
  const { data: holdings } = useHoldings();
  const { open: openAIPanel } = useAIPanel();
  const invalidateQuota = useInvalidateQuota();
  const { data: quota } = useQuota('deep_dive');
  const queryClient = useQueryClient();
  const markEntityRead = useMarkEntityNotificationsRead();

  const holds = !!holdings?.some((h) => h.symbol.toUpperCase() === symbol && isOpenPosition(h));
  // Off by default and decided per report, same consent shape as the portfolio
  // builder: the positions are listed on screen before anything is sent.
  const [checkFit, setCheckFit] = useState(false);
  const [fitExcluded, setFitExcluded] = useState<string[]>([]);

  // Set only by entry points that mean "generate a new one" (the stock page's
  // Deep Dive button, command palette, the tool's own search) -- not by a
  // notification link or the list page's card, which already know a report
  // exists and mean to view it. Read once, on arrival.
  const cameToGenerate = useRef(searchParams.get('new') === '1');

  const [phase, setPhase] = useState<DeepDivePhase>('loading');
  const [report, setReport] = useState<Report | null>(null);
  const [createdAt, setCreatedAt] = useState<string | null>(null);
  const [genPhase, setGenPhase] = useState<DivePhase>('reading_data');
  const [errorCode, setErrorCode] = useState<ErrorCode>('unknown');
  const [paywallQuota, setPaywallQuota] = useState<QuotaState | null>(null);
  const [showExistingDialog, setShowExistingDialog] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  // True for a brief hold after the real report lands, before swapping the
  // loading screen out for the result — otherwise the bar hits 100% and the
  // whole screen changes in the same instant.
  const [justCompleted, setJustCompleted] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => () => stopPolling(), [stopPolling]);

  const pollStatus = useCallback((id: string) => {
    stopPolling();
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/ai/deep-dive/${rawTicker}?id=${id}`);
        const data: StatusResponse = await res.json();
        if (!data.success) return;

        if (data.phase) setGenPhase(data.phase);

        if (data.status === 'done' && data.report) {
          stopPolling();
          trackEvent('deep_dive_viewed', { ticker: symbol, source: 'generated' });
          setReport(data.report);
          setCreatedAt(data.report.generatedAt ?? null);
          invalidateQuota('deep_dive');
          queryClient.invalidateQueries({ queryKey: ['deep-dive-list'] });
          // Generated while the user was watching — clear its notification
          // now instead of leaving it unread until the bell is opened.
          markEntityRead.mutate(`${symbol}:deep_dive`);
          setJustCompleted(true);
          setTimeout(() => {
            setJustCompleted(false);
            setPhase('done');
          }, 1650);
        } else if (data.status === 'error') {
          stopPolling();
          trackEvent('deep_dive_failed', { ticker: symbol, code: data.errorCode ?? 'unknown' });
          setErrorCode(data.errorCode ?? 'unknown');
          setPhase('error');
        }
      } catch {
        // Transient network hiccup — keep polling, the next tick will retry.
      }
    }, POLL_INTERVAL_MS);
  }, [rawTicker, symbol, stopPolling, invalidateQuota, queryClient, markEntityRead]);

  // On mount: show the latest saved dive, or resume polling if one is still
  // generating (e.g. the user started it, left, and came back). Skipped for
  // guests entirely — the render guard below shows a sign-in prompt instead,
  // and this would otherwise 401 silently on every guest page view.
  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) { setPhase('idle'); return; }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/ai/deep-dive/${rawTicker}`);
        const data = await res.json();
        if (cancelled) return;
        if (data?.success && data.report) {
          setReport(data.report as Report);
          setCreatedAt(data.createdAt ?? null);
          setPhase('done');
          trackEvent('deep_dive_viewed', { ticker: symbol, source: 'saved' });
          // Landed here from a notification (or just revisiting) — the
          // report is already on screen, so clear its unread notification.
          markEntityRead.mutate(`${symbol}:deep_dive`);
          // Landed here via a "generate" entry point (stock page button,
          // command palette, the tool's own search) but a report already
          // exists — surface that instead of silently swapping in the old
          // one, which read as a bug when it happened for a stock the user
          // hadn't looked at in months.
          if (cameToGenerate.current) setShowExistingDialog(true);
        } else if (data?.success && data.pendingId) {
          setGenPhase((data.pendingPhase as DivePhase) ?? 'reading_data');
          setPhase('generating');
          pollStatus(data.pendingId);
        } else {
          setPhase('idle');
        }
      } catch {
        if (!cancelled) setPhase('idle');
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawTicker, authLoading, isAuthenticated]);

  const generate = useCallback(async () => {
    stopPolling();
    setPhase('generating');
    setJustCompleted(false);
    setGenPhase('reading_data');

    try {
      const res = await fetch(`/api/ai/deep-dive/${rawTicker}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ experienceLevel: level, holds, checkFit, excludeTickers: checkFit ? fitExcluded : [] }),
      });

      // What the Generate click led to; a started one ends in deep_dive_viewed or deep_dive_failed.
      trackEvent('deep_dive_requested', {
        ticker: symbol,
        outcome: res.status === 429 ? 'rate_limited' : res.status === 402 ? 'paywall' : res.ok ? 'started' : 'error',
      });
      if (res.status === 429) { setErrorCode('rate_limited'); setPhase('error'); return; }
      if (res.status === 402) {
        const data = await res.json().catch(() => ({}));
        setPaywallQuota((data?.quota as QuotaState | undefined) ?? null);
        setPhase(report ? 'done' : 'idle');
        return;
      }
      if (!res.ok) { setErrorCode('unknown'); setPhase('error'); return; }

      const data = await res.json();
      if (!data.id) { setErrorCode('unknown'); setPhase('error'); return; }
      pollStatus(data.id);
    } catch {
      setErrorCode('unknown');
      setPhase('error');
    }
  }, [rawTicker, symbol, level, holds, checkFit, fitExcluded, report, stopPolling, pollStatus]);

  const askAI = useCallback(() => {
    openAIPanel({
      context: { tickers: [symbol], label: report?.companyName ?? symbol, deepDive: true },
      query: `I just read the AI deep dive on $${symbol}. What's the single most important thing to watch from here, and what would change the thesis?`,
    });
  }, [openAIPanel, symbol, report]);

  // null for Pro (unlimited) or before the quota has loaded: no count to state.
  const remaining = quota && quota.limit !== 'unlimited' ? Math.max(0, quota.limit - quota.used) : null;
  const quotaLine = remaining == null || remaining === 0 ? null
    : remaining === 1 ? t('deepDiveRegenerateConfirmQuotaLast')
    : t('deepDiveRegenerateConfirmQuota', { remaining });

  // A regenerate spends a deep dive and replaces the report on screen, so it
  // confirms first. With none left there is nothing to spend: go straight to
  // generate(), whose 402 opens the paywall.
  const askRegenerate = () => (remaining === 0 ? generate() : setConfirmRegenerate(true));

  return {
    symbol, rawTicker, authLoading, isAuthenticated,
    phase, report, createdAt, holds, justCompleted, errorCode,
    /** What the wait says and how far it is, ready for ProcessingScreen. */
    progress: { index: DIVE_PHASE_ORDER[genPhase], total: divePhaseLabels.length, label: divePhaseLabels[DIVE_PHASE_ORDER[genPhase]] },
    checkFit, setCheckFit, fitExcluded, setFitExcluded,
    paywallQuota, setPaywallQuota, showExistingDialog, setShowExistingDialog, confirmRegenerate, setConfirmRegenerate,
    quotaLine, generate, askRegenerate, askAI,
  };
}

/** Everything the two pages and their dialogs read. */
export type DeepDive = ReturnType<typeof useDeepDive>;

export function errorTitle(code: ErrorCode, t: TFunction): string {
  switch (code) {
    case 'rate_limited':     return t('deepDiveErrorTitleRateLimited', 'Slow down a moment');
    case 'payment_required': return t('deepDiveErrorTitlePaymentRequired', 'API credits required');
    case 'invalid_key':      return t('deepDiveErrorTitleInvalidKey', 'API key issue');
    case 'parse_failed':     return t('deepDiveErrorTitleParseFailed', 'Unexpected model response');
    default:                 return t('deepDiveErrorTitleUnknown', 'Something went wrong');
  }
}
export function errorBody(code: ErrorCode, t: TFunction): string {
  switch (code) {
    case 'rate_limited':     return t('deepDiveErrorBodyRateLimited', 'You can run up to 3 deep dives per minute. Wait a moment and try again.');
    case 'payment_required': return t('deepDiveErrorBodyUnavailable', 'This AI feature is temporarily unavailable. Please try again shortly.');
    case 'invalid_key':      return t('deepDiveErrorBodyUnavailable', 'This AI feature is temporarily unavailable. Please try again shortly.');
    case 'parse_failed':     return t('deepDiveErrorBodyParseFailed', 'The model returned an unexpected response. This is usually transient. Try again.');
    // Never the raw message ("Request failed: 500"): it names our problem, not the reader's next step.
    default:                 return t('deepDiveErrorBodyUnknown', 'An unexpected error occurred. Please try again.');
  }
}
