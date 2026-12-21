'use client';

import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { DeepDiveIcon } from '@/components/icons/deep-dive';
import { ErrorIcon } from '@/components/icons/error';
import { ArrowLeftIcon } from '@/components/icons/arrow';
import { cn } from '@/lib/utils';
import { useBackground } from '@/hooks/use-background';
import { HoldingsContextToggle } from '@/components/holdings/HoldingsContextToggle';
import { QuotaIndicator } from '@/components/billing/QuotaIndicator';
import { DeepDiveReport } from '@/components/deep-dive/DeepDiveReport';
import { DeepDiveDialogs } from '@/components/deep-dive/DeepDiveDialogs';
import { errorBody, errorTitle, useDeepDive } from '@/components/deep-dive/useDeepDive';
import { ProcessingScreen } from '@/components/ui/ProcessingScreen';
import { useSignupGate } from '@/components/auth/SignupGate';
import { DeepDivePaywallPreview } from '@/components/billing/DeepDivePaywallPreview';

export default function DeepDivePage() {
  const { t } = useTranslation('tools');
  const openGate = useSignupGate();
  const { hasAnimatedBackground } = useBackground();
  const dive = useDeepDive();
  const {
    symbol, rawTicker, authLoading, isAuthenticated, phase, report, createdAt, justCompleted, errorCode, progress,
    checkFit, setCheckFit, fitExcluded, setFitExcluded, generate, askRegenerate, askAI,
  } = dive;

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
            phase={progress}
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
                  <p className="text-sm text-muted-foreground leading-relaxed">{errorBody(errorCode, t)}</p>
                  <div className="mt-4">
                    <Button onClick={() => generate()} size="sm" className="rounded-full animate-ai-pill-shine">{t('tryAgainButton', 'Try again')}</Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        <DeepDiveDialogs dive={dive} />
      </main>
    </div>
  );
}
