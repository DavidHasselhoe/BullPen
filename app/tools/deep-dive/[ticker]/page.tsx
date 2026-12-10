'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useQueryClient } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { DeepDiveIcon } from '@/components/icons/deep-dive';
import { ErrorIcon } from '@/components/icons/error';
import { ArrowLeftIcon } from '@/components/icons/arrow';
import { RefreshIcon } from '@/components/icons/refresh';
import { cn } from '@/lib/utils';
import { useBackground } from '@/hooks/use-background';
import { useAuth } from '@/hooks/use-auth';
import { useExperienceLevel } from '@/hooks/use-experience-level';
import { useHoldings } from '@/hooks/use-holdings';
import { isOpenPosition } from '@/lib/holdings/open-position';
import { HoldingsContextToggle } from '@/components/holdings/HoldingsContextToggle';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { useMarkEntityNotificationsRead } from '@/hooks/use-notifications';
import { useInvalidateQuota, useQuota } from '@/hooks/use-quota';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { QuotaIndicator } from '@/components/billing/QuotaIndicator';
import { AiPaywallDialog } from '@/components/billing/AiPaywallDialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { DeepDiveReport } from '@/components/deep-dive/DeepDiveReport';
import { fmtAbsolute, fmtRelative } from '@/components/deep-dive/DeepDiveHero';
import { ProcessingScreen } from '@/components/ui/ProcessingScreen';
import type { DeepDiveReport as Report } from '@/lib/ai/deep-dive/schema';
import { useSignupGate } from '@/components/auth/SignupGate';
import { DeepDivePaywallPreview } from '@/components/billing/DeepDivePaywallPreview';
import type { QuotaState } from '@/lib/billing/quotas';
import { trackEvent } from '@/lib/analytics/track';

type Phase = 'loading' | 'idle' | 'generating' | 'done' | 'error';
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
  errorMessage?: string | null;
}

export default function DeepDivePage() {
  const { t } = useTranslation('tools');
  const params = useParams();
  const openGate = useSignupGate();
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

  const { hasAnimatedBackground } = useBackground();
  const { level } = useExperienceLevel();
  const { data: holdings } = useHoldings();
  const { open: openAIPanel } = useAIPanel();
  const invalidateQuota = useInvalidateQuota();
  const { data: quota } = useQuota('deep_dive');
  const locale = useIntlLocale();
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

  const [phase, setPhase] = useState<Phase>('loading');
  const [report, setReport] = useState<Report | null>(null);
  const [createdAt, setCreatedAt] = useState<string | null>(null);
  const [genPhase, setGenPhase] = useState<DivePhase>('reading_data');
  const [errorCode, setErrorCode] = useState<ErrorCode>('unknown');
  const [errorMessage, setErrorMessage] = useState('');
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
          setErrorMessage(data.errorMessage ?? '');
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
    setErrorMessage('');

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
      if (!res.ok) { setErrorMessage(`Request failed: ${res.status}`); setErrorCode('unknown'); setPhase('error'); return; }

      const data = await res.json();
      if (!data.id) { setErrorMessage('Failed to start generation'); setErrorCode('unknown'); setPhase('error'); return; }
      pollStatus(data.id);
    } catch (err) {
      setErrorMessage((err as Error).message ?? '');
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

  // Deep dives are a real-money AI call (Claude with extended thinking) —
  // gated behind auth for cost/quota reasons, not just to nudge signup.
  // Gate here, before ever hitting the API, so a guest gets a clear prompt
  // instead of a raw 401 from generate()'s fetch.
  if (!authLoading && !isAuthenticated) {
    return (
      <div className={cn('min-h-screen', hasAnimatedBackground ? '' : 'bg-background')}>
        <main className="container mx-auto max-w-3xl py-8 px-4 sm:px-6 lg:px-8">
          <Link
            href="/tools/deep-dive"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors mb-5"
          >
            <ArrowLeftIcon className="h-3.5 w-3.5" /> {t('deepDiveAllDivesLink', 'All deep dives')}
          </Link>
          <Card className="overflow-hidden">
            {/* A real sample report, labelled as one: what the reader would get for this ticker. */}
            <DeepDivePaywallPreview ticker={rawTicker.toUpperCase()} full />
            <CardContent className="p-6 pt-2 sm:p-8 sm:pt-2 text-center">
              <h1 className="text-xl font-bold tracking-tight">{t('deepDiveSignInTitle', 'Sign in to run a deep dive')}</h1>
              <p className="text-sm text-muted-foreground mt-1.5 max-w-md mx-auto leading-relaxed">
                {/* Says what the account gets you; the title already asks for it. */}
                {t('deepDiveSignUpDescription', { ticker: rawTicker.toUpperCase() })}
              </p>
              {/* The copy promises an account, so the button makes one. It used
                  to be a lone Sign in that led to the login form. */}
              <div className="mt-6 flex flex-col items-center gap-3">
                <Button size="lg" onClick={() => openGate({ source: 'deep_dive', context: t('deepDiveSignUpDescription', { ticker: rawTicker.toUpperCase() }), redirectTo: `/tools/deep-dive/${rawTicker}` })}>
                  {t('toolGateCreateAccount')}
                </Button>
                <p className="text-sm text-muted-foreground">
                  {t('toolGateHaveAccount')}{' '}
                  <button type="button" onClick={() => openGate({ source: 'deep_dive', mode: 'login', redirectTo: `/tools/deep-dive/${rawTicker}` })} className="font-medium text-foreground underline-offset-4 hover:underline">
                    {t('toolGateSignIn')}
                  </button>
                </p>
              </div>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  return (
    <div className={cn('min-h-screen', hasAnimatedBackground ? '' : 'bg-background')}>
      <main className="container mx-auto max-w-3xl py-8 px-4 sm:px-6 lg:px-8">
        <Link
          href="/tools/deep-dive"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors mb-5"
        >
          <ArrowLeftIcon className="h-3.5 w-3.5" /> {t('deepDiveAllDivesLink', 'All deep dives')}
        </Link>

        {phase === 'loading' && (
          <Card><CardContent className="p-6 space-y-4">
            <Skeleton className="h-7 w-56" />
            <Skeleton className="h-4 w-full max-w-md" />
            <div className="grid grid-cols-3 gap-2.5 pt-2">
              {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-20 rounded-xl" />)}
            </div>
          </CardContent></Card>
        )}

        {phase === 'idle' && (
          <Card>
            <CardContent className="p-6 sm:p-8 text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10">
                <DeepDiveIcon className="h-6 w-6 text-primary" />
              </div>
              <h1 className="text-xl font-bold tracking-tight">{t('deepDiveTickerTitle', 'AI Deep Dive — ${{symbol}}', { symbol })}</h1>
              <p className="text-sm text-muted-foreground mt-1.5 max-w-md mx-auto leading-relaxed">
                {t(
                  'deepDiveIdleDescription',
                  'A senior-analyst-grade report: latest results, guidance, valuation, bull vs bear, catalysts and risks, synthesized from our data plus live web research.'
                )}
              </p>
              <div className="mx-auto mt-6 max-w-md text-left">
                <HoldingsContextToggle
                  enabled={checkFit}
                  excluded={fitExcluded}
                  onExcludedChange={setFitExcluded}
                  onChange={setCheckFit}
                  title={t('deepDiveFitToggleTitle')}
                  description={t('deepDiveFitToggleDescription')}
                />
              </div>
              <div className="mt-6 flex flex-col items-center gap-4">
                <Button size="lg" onClick={() => generate()} className="gap-2 rounded-full animate-ai-pill-shine">
                  <DeepDiveIcon className="h-4 w-4" /> {t('deepDiveGenerateButton', 'Generate Deep Dive')}
                </Button>
                <QuotaIndicator feature="deep_dive" unit={{ singular: 'deep dive', plural: 'deep dives' }} />
              </div>
            </CardContent>
          </Card>
        )}

        {phase === 'generating' && (
          <ProcessingScreen
            phase={{
              index: DIVE_PHASE_ORDER[genPhase],
              total: divePhaseLabels.length,
              label: divePhaseLabels[DIVE_PHASE_ORDER[genPhase]],
            }}
            subtext={t('deepDiveAnalyzingSubtext', 'Analyzing ${{symbol}}. This usually takes between 1 and 2 minutes.', { symbol })}
            complete={justCompleted}
            expectedSeconds={100} // measured median 99s (p10 89s, max 118s)
            leavePageHint
          />
        )}

        {phase === 'done' && report && (
          <div className="space-y-4 page-enter">
            <DeepDiveReport
              report={report}
              createdAt={createdAt}
              onAsk={askAI}
              onRegenerate={askRegenerate}
            />
            {/* Also here, not only on the idle screen: a reader who already has
                a report can never reach an idle screen for this ticker again,
                so without this the fit check would be unreachable for every
                stock they have looked at once. */}
            {!report.portfolioFit && (
              <div className="mx-auto max-w-md">
                <HoldingsContextToggle
                  enabled={checkFit}
                  excluded={fitExcluded}
                  onExcludedChange={setFitExcluded}
                  onChange={setCheckFit}
                  title={t('deepDiveFitToggleTitle')}
                  description={t('deepDiveFitToggleDescriptionRegenerate')}
                />
              </div>
            )}
          </div>
        )}

        {phase === 'error' && (
          <Card className="border-red-500/30 bg-red-500/[0.02]">
            <CardContent className="pt-6 pb-6">
              <div className="flex items-start gap-3">
                <ErrorIcon className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <h3 className="text-sm font-semibold text-foreground mb-1">{errorTitle(errorCode, t)}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{errorBody(errorCode, errorMessage, t)}</p>
                  <div className="mt-4">
                    <Button onClick={() => generate()} size="sm" className="rounded-full animate-ai-pill-shine">{t('tryAgainButton', 'Try again')}</Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        <AiPaywallDialog
          open={paywallQuota !== null}
          onOpenChange={(o) => !o && setPaywallQuota(null)}
          featureName={t('deepDiveFeatureName', 'Deep Dive')}
          preview="Deep Dive"
          quota={paywallQuota ?? undefined}
          previewContext={{ ticker: symbol, companyName: report?.companyName }}
        />

        <Dialog open={showExistingDialog} onOpenChange={setShowExistingDialog}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t('deepDiveExistingTitle', 'Already generated for {{symbol}}', { symbol })}</DialogTitle>
              <DialogDescription>
                {createdAt
                  ? t('deepDiveExistingDescriptionWithDate', "You generated a deep dive for {{symbol}} {{when}}. Here it is below, or regenerate for a fresh take with today's data.", { symbol, when: fmtRelative(createdAt, locale) })
                  : t('deepDiveExistingDescription', "You've already generated a deep dive for {{symbol}}. Here it is below, or regenerate for a fresh take with today's data.", { symbol })}
                {quotaLine && <> {quotaLine}</>}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowExistingDialog(false)}>
                {t('deepDiveExistingViewButton', 'View existing')}
              </Button>
              <Button
                onClick={() => { setShowExistingDialog(false); generate(); }}
                className="gap-1.5 rounded-full animate-ai-pill-shine"
              >
                <RefreshIcon className="h-3.5 w-3.5" /> {t('deepDiveExistingRegenerateButton', 'Regenerate')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <Dialog open={confirmRegenerate} onOpenChange={setConfirmRegenerate}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t('deepDiveRegenerateConfirmTitle')}</DialogTitle>
              <DialogDescription>
                {createdAt && t('deepDiveRegenerateConfirmReplace', { date: fmtAbsolute(createdAt, locale) })}
                {quotaLine && <> {quotaLine}</>}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setConfirmRegenerate(false)}>
                {t('deepDiveCancelButton')}
              </Button>
              <Button onClick={() => { setConfirmRegenerate(false); generate(); }} className="gap-1.5">
                <RefreshIcon className="h-3.5 w-3.5" aria-hidden /> {t('deepDiveRegenerateButton')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
}

function errorTitle(code: ErrorCode, t: TFunction): string {
  switch (code) {
    case 'rate_limited':     return t('deepDiveErrorTitleRateLimited', 'Slow down a moment');
    case 'payment_required': return t('deepDiveErrorTitlePaymentRequired', 'API credits required');
    case 'invalid_key':      return t('deepDiveErrorTitleInvalidKey', 'API key issue');
    case 'parse_failed':     return t('deepDiveErrorTitleParseFailed', 'Unexpected model response');
    default:                 return t('deepDiveErrorTitleUnknown', 'Something went wrong');
  }
}
function errorBody(code: ErrorCode, message: string, t: TFunction): string {
  switch (code) {
    case 'rate_limited':     return t('deepDiveErrorBodyRateLimited', 'You can run up to 3 deep dives per minute. Wait a moment and try again.');
    case 'payment_required': return t('deepDiveErrorBodyUnavailable', 'This AI feature is temporarily unavailable. Please try again shortly.');
    case 'invalid_key':      return t('deepDiveErrorBodyUnavailable', 'This AI feature is temporarily unavailable. Please try again shortly.');
    case 'parse_failed':     return t('deepDiveErrorBodyParseFailed', 'The model returned an unexpected response. This is usually transient. Try again.');
    // Never the raw message ("Request failed: 500"): it names our problem, not the reader's next step.
    default:                 return t('deepDiveErrorBodyUnknown', 'An unexpected error occurred. Please try again.');
  }
}
