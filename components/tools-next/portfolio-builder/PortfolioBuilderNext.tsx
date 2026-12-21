'use client';

// The Portfolio Builder (direction A from the Tools board, 2026-12-21): the
// reader's own idea is the question, and the answer is the portfolio.

import Link from 'next/link';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SavedGeneration } from '@/app/api/ai/portfolio-builder/history/route';
import { primaryButton, secondaryButton } from '@/components/academy-next/shared';
import { useSignupGate } from '@/components/auth/SignupGate';
import { AiPaywallDialog } from '@/components/billing/AiPaywallDialog';
import { QuotaIndicator } from '@/components/billing/QuotaIndicator';
import { HoldingsContextToggle } from '@/components/holdings/HoldingsContextToggle';
import { textLink } from '@/components/holdings-next/UpCard';
import { ArrowRightIcon } from '@/components/icons/arrow';
import { HoldingLogoStack } from '@/components/tools/portfolio-builder/HoldingLogoStack';
import { errorBody, errorTitle, formatRelative, usePortfolioBuilder } from '@/components/tools/portfolio-builder/usePortfolioBuilder';
import { ProcessingScreen } from '@/components/ui/ProcessingScreen';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { cn } from '@/lib/utils';
import { RowDelete, ToolFrame, sectionTitle } from '../parts';
import { Idea, PortfolioResultNext } from './PortfolioResultNext';

const MIN = 10;
const MAX = 500;
const EXAMPLES = [1, 2, 3, 4, 5].map((n) => `portfolioBuilderExample${n}`);

type Builder = ReturnType<typeof usePortfolioBuilder>;

export function PortfolioBuilderNext() {
  const { t } = useTranslation('tools');
  const builder = usePortfolioBuilder();
  const { authLoading, isAuthenticated, phase, result, thesis, errorCode, errorMessage, justCompleted, progress, paywallQuota, setPaywallQuota, submit, reset } = builder;

  let body;
  if (!authLoading && !isAuthenticated) body = <Guest />;
  else if (phase === 'idle') {
    body = (
      <>
        <Headline title={t('pbNextHeadline')} sub={t('pbNextSub')} />
        <IdeaForm onSubmit={submit} />
        <Recent builder={builder} />
      </>
    );
  } else if (phase === 'done' && result) body = <PortfolioResultNext result={result} thesis={thesis} onReset={reset} />;
  else if (phase === 'error') {
    body = (
      <div role="alert">
        <Headline title={errorTitle(errorCode, t)} sub={errorBody(errorCode, errorMessage, t)} />
        <div className="mt-5 flex flex-wrap items-center gap-4">
          <button type="button" onClick={reset} className={secondaryButton}>{t('tryAgainButton')}</button>
          {errorCode === 'rate_limited' && <Link href="/upgrade" className={textLink}>{t('portfolioBuilderLearnAboutPro')}</Link>}
        </div>
      </div>
    );
  } else {
    body = (
      <>
        {thesis && <Idea thesis={thesis} />}
        <ProcessingScreen
          phase={progress}
          subtext={t('portfolioBuilderProcessingSubtext')}
          complete={justCompleted}
          // Same estimate as the old page: runs store no finish time.
          expectedSeconds={170}
          leavePageHint
        />
      </>
    );
  }

  return (
    <ToolFrame title={t('portfolioBuilderTitle')}>
      {body}
      <AiPaywallDialog
        open={paywallQuota !== null}
        onOpenChange={(o) => !o && setPaywallQuota(null)}
        featureName={t('portfolioBuilderTitle')}
        preview="Portfolio Builder"
        quota={paywallQuota ?? undefined}
      />
    </ToolFrame>
  );
}

function Headline({ title, sub }: { title: string; sub: string }) {
  return (
    <>
      <p className="hn-headline mt-7 max-w-[880px] text-balance sm:mt-10">{title}</p>
      <p className="mt-4 max-w-[62ch] text-pretty text-[15px] leading-[1.55] text-(--body) sm:text-base">{sub}</p>
    </>
  );
}

/** A build costs real money, so a guest is asked for an account before anything is sent. */
function Guest() {
  const { t } = useTranslation('tools');
  const openGate = useSignupGate();
  const context = t('portfolioBuilderSignUpDescription');
  return (
    <>
      <Headline title={t('pbNextHeadline')} sub={t('pbNextSub')} />
      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3">
        <button type="button" onClick={() => openGate({ source: 'portfolio_builder', context })} className={primaryButton}>{t('toolGateCreateAccount')}</button>
        <p className="text-sm text-muted-foreground">
          {t('toolGateHaveAccount')}{' '}
          <button type="button" onClick={() => openGate({ source: 'portfolio_builder', mode: 'login' })} className={textLink}>{t('toolGateSignIn')}</button>
        </p>
      </div>
      <section aria-labelledby="pb-ideas" className="mt-10 sm:mt-14">
        <h2 id="pb-ideas" className={sectionTitle}>{t('pbNextGuestIdeas')}</h2>
        <ul className="border-t border-border">
          {EXAMPLES.map((key) => <li key={key} className="border-b border-border py-4 text-base text-(--body) sm:text-[17px]">{t(key)}</li>)}
        </ul>
      </section>
    </>
  );
}

function IdeaForm({ onSubmit }: { onSubmit: Builder['submit'] }) {
  const { t } = useTranslation('tools');
  const [thesis, setThesis] = useState('');
  const [useMine, setUseMine] = useState(false);
  const [excluded, setExcluded] = useState<string[]>([]);
  const length = thesis.trim().length;
  const tooShort = length > 0 && length < MIN;

  return (
    <>
      <form
        className="mt-7 max-w-3xl sm:mt-9"
        onSubmit={(e) => { e.preventDefault(); if (length >= MIN) void onSubmit(thesis.trim(), useMine, useMine ? excluded : []); }}
      >
        <div className="hn-stage px-5 pb-4 pt-5 transition-colors focus-within:border-muted-foreground sm:px-6 sm:pt-6">
          <label htmlFor="pb-idea" className="text-[13px] font-medium text-muted-foreground">{t('pbNextLabel')}</label>
          {/* 16px and up, or iPhones zoom the page when the field takes focus. */}
          <textarea
            id="pb-idea"
            value={thesis}
            onChange={(e) => setThesis(e.target.value.slice(0, MAX))}
            placeholder={t('portfolioBuilderPlaceholder')}
            rows={4}
            aria-describedby="pb-count"
            className="mt-2 block w-full resize-none bg-transparent text-[17px] leading-[1.5] text-foreground outline-none placeholder:text-muted-foreground sm:text-lg"
          />
          <div className="mt-3 flex items-center justify-between gap-4 border-t border-border pt-4">
            <span id="pb-count" className="text-[13px] tabular-nums text-muted-foreground">
              {tooShort ? t('portfolioBuilderTooShort') : t('portfolioBuilderCharCount', { count: thesis.length })}
            </span>
            <button type="submit" disabled={length < MIN} className={cn(primaryButton, 'hn-ai shrink-0')}>{t('pbNextBuild')}</button>
          </div>
        </div>
        <div className="mt-4 [--font-geist-mono:var(--font-geist-sans)]">
          <HoldingsContextToggle
            enabled={useMine}
            onChange={setUseMine}
            title={t('portfolioBuilderUseHoldingsTitle')}
            description={t('portfolioBuilderUseHoldingsDescription')}
            excluded={excluded}
            onExcludedChange={setExcluded}
          />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <QuotaIndicator feature="portfolio_builder" unit={{ singular: t('portfolioBuilderUnitSingular'), plural: t('portfolioBuilderUnitPlural') }} />
          <span className="text-[13px] text-muted-foreground">{t('portfolioBuilderNotAdvice')}</span>
        </div>
      </form>

      <section aria-labelledby="pb-ideas" className="mt-10 sm:mt-14">
        <h2 id="pb-ideas" className={sectionTitle}>{t('pbNextIdeas')}</h2>
        <ul className="border-t border-border">
          {EXAMPLES.map((key) => (
            <li key={key} className="border-b border-border">
              {/* Fills the box, so the reader can change it before anything is built. */}
              <button
                type="button"
                onClick={() => { setThesis(t(key)); document.getElementById('pb-idea')?.focus(); }}
                className="group flex min-h-14 w-full items-center gap-4 py-3.5 text-left"
              >
                <span className="min-w-0 flex-1 text-pretty text-base font-medium sm:text-[17px]">{t(key)}</span>
                <ArrowRightIcon className="h-4 w-4 shrink-0 text-muted-foreground transition-[transform,color] duration-200 group-hover:translate-x-0.5 group-hover:text-foreground motion-reduce:transition-none" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Recent({ builder }: { builder: Builder }) {
  const { t } = useTranslation('tools');
  const { history, historyTotal, historyExpanded, setHistoryExpanded, historyQuery, setHistoryQuery, debouncedQuery, restoreGeneration, deleteMutation } = builder;
  const searching = historyQuery.trim().length > 0;
  if (historyTotal === 0 && !debouncedQuery) return null;
  const failedId = deleteMutation.isError ? deleteMutation.variables : undefined;

  return (
    <section aria-labelledby="pb-recent" className="mt-10 sm:mt-14">
      <h2 id="pb-recent" className={sectionTitle}>{t(searching ? 'portfolioBuilderMatchingPortfolios' : 'pbNextRecent')}</h2>
      {(historyExpanded || searching) && (
        <input
          type="search"
          autoFocus
          value={historyQuery}
          onChange={(e) => setHistoryQuery(e.target.value)}
          placeholder={t('portfolioBuilderSearchPlaceholder')}
          aria-label={t('portfolioBuilderSearchPlaceholder')}
          className="mb-4 h-11 w-full max-w-sm rounded-xl border border-border bg-card px-4 text-base outline-none placeholder:text-muted-foreground focus:border-muted-foreground sm:text-sm"
        />
      )}
      <ul className="border-t border-border">
        {history.map((gen) => (
          <RecentRow
            key={gen.id}
            gen={gen}
            failed={failedId === gen.id}
            onOpen={() => { restoreGeneration(gen); window.scrollTo(0, 0); }}
            onDelete={() => deleteMutation.mutate(gen.id)}
          />
        ))}
      </ul>
      {history.length === 0 && searching && <p className="pt-4 text-[15px] text-(--body)" role="status">{t('portfolioBuilderNoMatchQuery', { query: historyQuery })}</p>}
      {!searching && (historyExpanded || historyTotal > history.length) && (
        <button type="button" onClick={() => setHistoryExpanded((v) => !v)} className={cn(textLink, 'mt-4')}>
          {historyExpanded ? t('portfolioBuilderShowLess') : t('portfolioBuilderViewAll', { total: historyTotal })}
        </button>
      )}
    </section>
  );
}

function RecentRow({ gen, failed, onOpen, onDelete }: { gen: SavedGeneration; failed: boolean; onOpen: () => void; onDelete: () => void }) {
  const { t } = useTranslation('tools');
  const locale = useIntlLocale();
  return (
    // The title's button covers the whole row; the bin sits above it.
    <li className="group relative flex items-start gap-4 border-b border-border py-4">
      <div className="min-w-0 flex-1">
        <button type="button" onClick={onOpen} className="text-pretty text-left text-base font-medium leading-snug underline-offset-4 after:absolute after:inset-0 group-hover:underline sm:text-[17px]">
          {gen.portfolio.theme_summary}
        </button>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-muted-foreground">
          <HoldingLogoStack gen={gen} />
          <span>{t('portfolioBuilderHoldingsCount', { count: gen.portfolio.holdings.length })}</span>
          <span>{t('portfolioBuilderConfidenceScore', { score: gen.portfolio.confidence_score })}</span>
          <time dateTime={gen.createdAt}>{formatRelative(new Date(gen.createdAt), t, locale)}</time>
        </div>
        {failed && <p role="alert" className="mt-1.5 text-[13px] text-destructive">{t('portfolioBuilderDeleteFailed')}</p>}
      </div>
      <div className="relative z-10 shrink-0"><RowDelete label={t('pbNextDelete', { name: gen.portfolio.theme_summary })} onDelete={onDelete} /></div>
    </li>
  );
}
