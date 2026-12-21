'use client';

// The Portfolio Builder's working parts: starting a build, following it while
// it is made, opening an earlier one, and the list of them. Everything on the
// page that isn't looks, so the old page and the new one can't drift apart.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import type { SavedGeneration } from '@/app/api/ai/portfolio-builder/history/route';
import { useAuth } from '@/hooks/use-auth';
import { useMarkEntityNotificationsRead } from '@/hooks/use-notifications';
import { useInvalidateQuota } from '@/hooks/use-quota';
import type { Portfolio } from '@/lib/ai/portfolio-builder/schema';
import type { QuotaState } from '@/lib/billing/quotas';

type BuilderState = 'idle' | 'streaming' | 'composing' | 'validating' | 'done' | 'error';
type ErrorCode = 'invalid_key' | 'payment_required' | 'rate_limited' | 'parse_failed' | 'too_few_valid_tickers' | 'quota_exceeded' | 'unknown';
type BuilderPhase = 'streaming' | 'composing' | 'validating';

const BUILDER_PHASE_ORDER: Record<BuilderPhase, number> = { streaming: 0, composing: 1, validating: 2 };

function getBuilderPhaseLabels(t: TFunction): string[] {
  return [t('portfolioBuilderPhaseAnalyzing'), t('portfolioBuilderPhaseComposing'), t('portfolioBuilderPhaseValidating')];
}

interface DoneEvent {
  type: 'done';
  /** The generation's own id, for actions that refer back to it. */
  id?: string;
  portfolio: Portfolio;
  logoMap: Record<string, string | null>;
  replacedTickers: string[];
  createdAt?: string | null;
}

interface StatusResponse {
  success: boolean;
  status?: 'pending' | 'done' | 'error';
  phase?: BuilderPhase | null;
  thesis?: string;
  portfolio?: Portfolio | null;
  logoMap?: Record<string, string | null>;
  replacedTickers?: string[];
  errorCode?: ErrorCode | null;
  errorMessage?: string | null;
  createdAt?: string | null;
}

const HISTORY_KEY = ['portfolio-builder-history'];
const POLL_INTERVAL_MS = 2500;

export function usePortfolioBuilder() {
  const { t } = useTranslation('tools');
  const searchParams = useSearchParams();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [phase, setPhase] = useState<BuilderState>('idle');
  const [result, setResult] = useState<DoneEvent | null>(null);
  const [errorCode, setErrorCode] = useState<ErrorCode>('unknown');
  const [errorMessage, setErrorMessage] = useState('');
  const [thesis, setThesis] = useState('');
  const [paywallQuota, setPaywallQuota] = useState<QuotaState | null>(null);
  // True for a brief hold after the real portfolio lands, before swapping
  // the loading screen out for the result — otherwise the bar hits 100%
  // and the whole screen changes in the same instant.
  const [justCompleted, setJustCompleted] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const queryClient = useQueryClient();
  const invalidateQuota = useInvalidateQuota();
  const markEntityRead = useMarkEntityNotificationsRead();

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => () => stopPolling(), [stopPolling]);

  // History state — expand/collapse + search
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [historyQuery, setHistoryQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(historyQuery.trim()), 250);
    return () => clearTimeout(t);
  }, [historyQuery]);

  // Fetch generations — preview by default, full list when expanded or searching
  const historyFetchKey = [...HISTORY_KEY, historyExpanded || debouncedQuery ? 'all' : 'preview', debouncedQuery];
  const { data: historyData } = useQuery<{ generations: SavedGeneration[]; total?: number }>({
    queryKey: historyFetchKey,
    queryFn: () => {
      const params = new URLSearchParams();
      if (debouncedQuery) params.set('q', debouncedQuery);
      else if (historyExpanded) params.set('all', 'true');
      const qs = params.toString();
      return fetch(`/api/ai/portfolio-builder/history${qs ? `?${qs}` : ''}`).then((r) => r.json());
    },
    staleTime: 30_000,
    enabled: isAuthenticated,
  });
  const history = historyData?.generations ?? [];
  const historyTotal = historyData?.total ?? history.length;

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      fetch('/api/ai/portfolio-builder/history', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      }).then((res) => { if (!res.ok) throw new Error(String(res.status)); }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: HISTORY_KEY, exact: false }),
  });

  const reset = useCallback(() => {
    stopPolling();
    setPhase('idle');
    setResult(null);
    setErrorMessage('');
    setThesis('');
  }, [stopPolling]);

  const restoreGeneration = useCallback((gen: SavedGeneration) => {
    setResult({ type: 'done', id: gen.id, portfolio: gen.portfolio, logoMap: gen.logoMap, replacedTickers: gen.replacedTickers, createdAt: gen.createdAt });
    setThesis(gen.thesis);
    setPhase('done');
  }, []);

  const pollStatus = useCallback((id: string) => {
    stopPolling();
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/ai/portfolio-builder?id=${id}`);
        const data: StatusResponse = await res.json();
        if (!data.success) return;

        if (data.phase) setPhase(data.phase);

        if (data.status === 'done' && data.portfolio) {
          stopPolling();
          setResult({ type: 'done', id, portfolio: data.portfolio, logoMap: data.logoMap ?? {}, replacedTickers: data.replacedTickers ?? [], createdAt: data.createdAt });
          invalidateQuota('portfolio_builder');
          queryClient.invalidateQueries({ queryKey: HISTORY_KEY, exact: false });
          // Generated while the user was watching — clear its notification
          // now instead of leaving it unread until the bell is opened.
          markEntityRead.mutate(`portfolio_builder:${id}`);
          setJustCompleted(true);
          setTimeout(() => {
            setJustCompleted(false);
            setPhase('done');
          }, 1650);
        } else if (data.status === 'error') {
          stopPolling();
          setErrorCode(data.errorCode ?? 'unknown');
          setErrorMessage(data.errorMessage ?? '');
          setPhase('error');
        }
      } catch {
        // Transient network hiccup — keep polling, the next tick will retry.
      }
    }, POLL_INTERVAL_MS);
  }, [stopPolling, invalidateQuota, queryClient, markEntityRead]);

  // On mount: load a specific generation from a notification deep link
  // (?id=...), or resume polling if the user left mid-build and came back.
  // Skipped for guests — the render guard below shows a sign-in prompt
  // instead, and this would otherwise 401 silently on every guest page view.
  useEffect(() => {
    if (authLoading || !isAuthenticated) return;
    let cancelled = false;
    const linkedId = searchParams.get('id');

    (async () => {
      if (linkedId) {
        try {
          const res = await fetch(`/api/ai/portfolio-builder?id=${linkedId}`);
          const data: StatusResponse = await res.json();
          if (cancelled || !data.success) return;
          setThesis(data.thesis ?? '');
          if (data.status === 'done' && data.portfolio) {
            setResult({ type: 'done', id: linkedId, portfolio: data.portfolio, logoMap: data.logoMap ?? {}, replacedTickers: data.replacedTickers ?? [], createdAt: data.createdAt });
            setPhase('done');
            // Landed here from a notification — the result is already on
            // screen, so clear its unread notification.
            markEntityRead.mutate(`portfolio_builder:${linkedId}`);
          } else if (data.status === 'pending') {
            setPhase(data.phase ?? 'streaming');
            pollStatus(linkedId);
          } else if (data.status === 'error') {
            setErrorCode(data.errorCode ?? 'unknown');
            setErrorMessage(data.errorMessage ?? '');
            setPhase('error');
          }
        } catch { /* fall through to idle */ }
        return;
      }

      try {
        const res = await fetch('/api/ai/portfolio-builder');
        const data = await res.json();
        if (cancelled || !data?.success || !data.pendingId) return;
        setThesis(data.pendingThesis ?? '');
        setPhase((data.pendingPhase as BuilderPhase) ?? 'streaming');
        pollStatus(data.pendingId);
      } catch { /* stay idle */ }
    })();

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, isAuthenticated]);

  const submit = async (submittedThesis: string, useHoldings = false, excludeTickers: string[] = []) => {
    stopPolling();
    setPhase('streaming');
    setJustCompleted(false);
    setResult(null);
    setErrorMessage('');
    setThesis(submittedThesis);

    try {
      const res = await fetch('/api/ai/portfolio-builder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ thesis: submittedThesis, useHoldings, excludeTickers }),
      });

      if (res.status === 429) { setErrorCode('rate_limited'); setPhase('error'); return; }
      if (res.status === 402) {
        const data = await res.json().catch(() => ({}));
        setPaywallQuota((data?.quota as QuotaState | undefined) ?? null);
        setPhase('idle');
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErrorMessage(data.error || t('portfolioBuilderRequestFailed', { status: res.status }));
        setErrorCode('unknown');
        setPhase('error');
        return;
      }

      const data = await res.json();
      if (!data.id) { setErrorMessage(t('portfolioBuilderFailedToStart')); setErrorCode('unknown'); setPhase('error'); return; }
      pollStatus(data.id);
    } catch (err) {
      setErrorMessage((err as Error).message ?? '');
      setErrorCode('unknown');
      setPhase('error');
    }
  };

  const labels = getBuilderPhaseLabels(t);
  const step = BUILDER_PHASE_ORDER[phase as BuilderPhase] ?? 0;
  return {
    authLoading, isAuthenticated, phase, result, thesis, errorCode, errorMessage, justCompleted,
    /** What the wait says and how far it is, ready for ProcessingScreen. */
    progress: { index: step, total: labels.length, label: labels[step] },
    paywallQuota, setPaywallQuota, submit, reset, restoreGeneration, deleteMutation,
    history, historyTotal, historyExpanded, setHistoryExpanded, historyQuery, setHistoryQuery, debouncedQuery,
  };
}

export function formatRelative(date: Date, t: TFunction, locale: string): string {
  const now = Date.now();
  const diff = now - date.getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return t('portfolioBuilderJustNow');
  if (mins < 60) return t('portfolioBuilderMinsAgo', { count: mins });
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return t('portfolioBuilderHrsAgo', { count: hrs });
  const days = Math.floor(hrs / 24);
  if (days < 7) return t('portfolioBuilderDaysAgo', { count: days });
  return date.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
}

export function errorTitle(code: ErrorCode, t: TFunction): string {
  switch (code) {
    case 'rate_limited':         return t('portfolioBuilderErrorTitleRateLimited');
    case 'payment_required':     return t('deepDiveErrorTitlePaymentRequired');
    case 'invalid_key':          return t('deepDiveErrorTitleInvalidKey');
    case 'parse_failed':         return t('deepDiveErrorTitleParseFailed');
    case 'too_few_valid_tickers': return t('portfolioBuilderErrorTitleTooFewTickers');
    default:                     return t('deepDiveErrorTitleUnknown');
  }
}

export function errorBody(code: ErrorCode, message: string, t: TFunction): string {
  switch (code) {
    case 'rate_limited':         return t('portfolioBuilderErrorBodyRateLimited');
    case 'payment_required':     return t('deepDiveErrorBodyUnavailable');
    case 'invalid_key':          return t('deepDiveErrorBodyUnavailable');
    case 'parse_failed':         return t('deepDiveErrorBodyParseFailed');
    case 'too_few_valid_tickers': return t('portfolioBuilderErrorBodyTooFewTickers');
    default:                     return message || t('deepDiveErrorBodyUnknown');
  }
}
