'use client';

// One company's Deep Dive: no report yet, being written, or the report itself.

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { primaryButton, secondaryButton } from '@/components/academy-next/shared';
import { useSignupGate } from '@/components/auth/SignupGate';
import { DeepDivePaywallPreview } from '@/components/billing/DeepDivePaywallPreview';
import { QuotaIndicator } from '@/components/billing/QuotaIndicator';
import { DeepDiveDialogs } from '@/components/deep-dive/DeepDiveDialogs';
import { ToolLookNext } from '@/components/tools/ToolHeader';
import { errorBody, errorTitle, useDeepDive, type DeepDive } from '@/components/deep-dive/useDeepDive';
import { HoldingsContextToggle } from '@/components/holdings/HoldingsContextToggle';
import { textLink } from '@/components/holdings-next/UpCard';
import { ToolBackLink } from '@/components/tools/ToolHeader';
import { ProcessingScreen } from '@/components/ui/ProcessingScreen';
import { Skeleton } from '@/components/ui/skeleton';
import { displayCompanyName } from '@/lib/market-data/company-name';
import { cn } from '@/lib/utils';
import { ToolFrame } from '../parts';
import { AskSentence } from './AskSentence';
import { DeepDiveReportNext, INK } from './DeepDiveReportNext';

export function DeepDivePageNext() {
  const { t } = useTranslation('tools');
  const dive = useDeepDive();
  const { symbol, authLoading, isAuthenticated, phase, report } = dive;
  const guest = !authLoading && !isAuthenticated;
  const name = report ? displayCompanyName(report.companyName, symbol) : symbol;

  return (
    <ToolFrame title={t('ddNextTitle', { name })} back={<ToolBackLink href="/tools/deep-dive" label={t('deepDiveAllDivesLink')} />}>
      <AskSentence ticker={symbol} name={name} />
      {guest ? <Guest symbol={symbol} /> : <Body dive={dive} />}
      {phase === 'done' && report && !guest && <FitToggle dive={dive} again />}
      <ToolLookNext><DeepDiveDialogs dive={dive} /></ToolLookNext>
    </ToolFrame>
  );
}

function Opening({ title, sub, children, alert }: { title: string; sub: string; children?: ReactNode; alert?: boolean }) {
  return (
    <div role={alert ? 'alert' : undefined}>
      <p className="hn-headline mt-7 max-w-[880px] text-balance sm:mt-10">{title}</p>
      <p className="mt-4 max-w-[62ch] text-pretty text-[15px] leading-[1.55] text-(--body) sm:text-base">{sub}</p>
      {children}
    </div>
  );
}

function Body({ dive }: { dive: DeepDive }) {
  const { t } = useTranslation('tools');
  const { symbol, phase, report, progress, justCompleted, errorCode, generate } = dive;

  if (phase === 'generating') {
    return (
      <ProcessingScreen
        phase={progress}
        subtext={t('ddNextWriting', { symbol })}
        complete={justCompleted}
        expectedSeconds={100} // measured median 99s (p10 89s, max 118s)
        leavePageHint
      />
    );
  }
  if (phase === 'done' && report) return <DeepDiveReportNext dive={dive} report={report} />;
  if (phase === 'error') {
    return (
      <Opening alert title={errorTitle(errorCode, t)} sub={errorBody(errorCode, t)}>
        <button type="button" onClick={() => void generate()} className={cn(secondaryButton, 'mt-5')}>{t('tryAgainButton')}</button>
      </Opening>
    );
  }
  if (phase === 'idle') {
    return (
      <Opening title={t('ddNextIdle', { symbol })} sub={t('ddNextSub')}>
        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3">
          <button type="button" onClick={() => void generate()} className={cn(primaryButton, 'hn-ai')}>{t('ddNextWrite')}</button>
          <QuotaIndicator feature="deep_dive" unit={{ singular: 'deep dive', plural: 'deep dives' }} />
        </div>
        <FitToggle dive={dive} />
      </Opening>
    );
  }
  return (
    <div aria-busy className="mt-7 sm:mt-10">
      <div className="hn-headline" aria-hidden><Skeleton className="max-w-[12em] rounded-lg">&nbsp;<br />&nbsp;</Skeleton></div>
      <Skeleton className="mt-8 h-28 w-full rounded-xl" />
      <Skeleton className="mt-6 h-[340px] w-full rounded-[20px]" />
    </div>
  );
}

/** Off unless the reader turns it on, and the positions are listed before anything is sent. */
function FitToggle({ dive, again }: { dive: DeepDive; again?: boolean }) {
  const { t } = useTranslation('tools');
  const { checkFit, setCheckFit, fitExcluded, setFitExcluded, report } = dive;
  // A reader with a report never sees the opening screen for this company again, so the switch is here too.
  if (again && report?.portfolioFit) return null;
  return (
    <div className="mt-8 max-w-xl [--font-geist-mono:var(--font-geist-sans)]">
      <HoldingsContextToggle
        enabled={checkFit}
        excluded={fitExcluded}
        onExcludedChange={setFitExcluded}
        onChange={setCheckFit}
        title={t('deepDiveFitToggleTitle')}
        description={t(again ? 'deepDiveFitToggleDescriptionRegenerate' : 'deepDiveFitToggleDescription')}
      />
    </div>
  );
}

/** A report costs real money to write, so a guest is asked before anything is sent, with a real sample to judge by. */
function Guest({ symbol }: { symbol: string }) {
  const { t } = useTranslation('tools');
  const openGate = useSignupGate();
  const redirectTo = `/tools/deep-dive/${symbol}`;
  const context = t('deepDiveSignUpDescription', { ticker: symbol });
  return (
    <Opening title={t('ddNextGuest', { symbol })} sub={context}>
      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3">
        <button type="button" onClick={() => openGate({ source: 'deep_dive', context, redirectTo })} className={primaryButton}>{t('toolGateCreateAccount')}</button>
        <p className="text-sm text-muted-foreground">
          {t('toolGateHaveAccount')}{' '}
          <button type="button" onClick={() => openGate({ source: 'deep_dive', mode: 'login', redirectTo })} className={textLink}>{t('toolGateSignIn')}</button>
        </p>
      </div>
      <div className={cn('hn-stage mt-9 max-w-3xl overflow-hidden sm:mt-11', INK)}><DeepDivePaywallPreview ticker={symbol} full /></div>
    </Opening>
  );
}
