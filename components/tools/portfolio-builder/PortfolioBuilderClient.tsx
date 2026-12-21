'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import Link from 'next/link';
import { HoldingLogoStack } from './HoldingLogoStack';
import { ThesisInput } from './ThesisInput';
import { ProcessingScreen } from '@/components/ui/ProcessingScreen';
import { PortfolioResult } from './PortfolioResult';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { BuilderIcon } from '@/components/icons/builder';
import { ErrorIcon } from '@/components/icons/error';
import { ClockIcon } from '@/components/icons/clock';
import { ChevronRightIcon } from '@/components/icons/chevron';
import { TrashIcon } from '@/components/icons/trash';
import { SearchIcon } from '@/components/icons/search';
import { CloseIcon } from '@/components/icons/close';
import type { SavedGeneration } from '@/app/api/ai/portfolio-builder/history/route';
import { cn } from '@/lib/utils';
import { QuotaIndicator } from '@/components/billing/QuotaIndicator';
import { AiPaywallDialog } from '@/components/billing/AiPaywallDialog';
import { useSignupGate } from '@/components/auth/SignupGate';
import { errorBody, errorTitle, formatRelative, usePortfolioBuilder } from './usePortfolioBuilder';

export function PortfolioBuilderClient() {
  const { t } = useTranslation('tools');
  const openGate = useSignupGate();
  const {
    authLoading, isAuthenticated, phase, result, thesis, errorCode, errorMessage, justCompleted, progress,
    paywallQuota, setPaywallQuota, submit, reset, restoreGeneration, deleteMutation,
    history, historyTotal, historyExpanded, setHistoryExpanded, historyQuery, setHistoryQuery, debouncedQuery,
  } = usePortfolioBuilder();

  // Portfolio Builder is a real-money AI call, gated behind auth for
  // cost/quota reasons — gate here, before ever hitting the API, so a guest
  // gets a clear prompt instead of a raw 401 from submit()'s fetch.
  if (!authLoading && !isAuthenticated) {
    return (
      <Card>
        <CardContent className="p-6 sm:p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10">
            <BuilderIcon className="h-6 w-6 text-primary" />
          </div>
          {/* Same shape as Deep Dive's gate. The title asked for an account
              while the only button was Sign in. */}
          <h2 className="text-xl font-bold tracking-tight">{t('portfolioBuilderSignUpTitle')}</h2>
          <p className="text-sm text-muted-foreground mt-1.5 max-w-md mx-auto leading-relaxed">
            {t('portfolioBuilderSignUpDescription')}
          </p>
          <div className="mt-6 flex flex-col items-center gap-3">
            <Button size="lg" onClick={() => openGate({ source: 'portfolio_builder', context: t('portfolioBuilderSignUpDescription') })}>
              {t('toolGateCreateAccount')}
            </Button>
            <p className="text-sm text-muted-foreground">
              {t('toolGateHaveAccount')}{' '}
              <button type="button" onClick={() => openGate({ source: 'portfolio_builder', mode: 'login' })} className="font-medium text-foreground underline-offset-4 hover:underline">
                {t('toolGateSignIn')}
              </button>
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (phase === 'idle') {
    return (
      <div className="space-y-10">
        <ThesisInput onSubmit={submit} />
        <div className="-mt-6 flex justify-center">
          <QuotaIndicator feature="portfolio_builder" unit={{ singular: t('portfolioBuilderUnitSingular'), plural: t('portfolioBuilderUnitPlural') }} />
        </div>
        {(historyTotal > 0 || debouncedQuery) && (
          <RecentPortfolios
            items={history}
            total={historyTotal}
            expanded={historyExpanded}
            onToggleExpanded={() => setHistoryExpanded((v) => !v)}
            query={historyQuery}
            onQueryChange={setHistoryQuery}
            onRestore={restoreGeneration}
            onDelete={(id) => deleteMutation.mutate(id)}
            deleteFailedId={deleteMutation.isError ? deleteMutation.variables : undefined}
          />
        )}
        <AiPaywallDialog
          open={paywallQuota !== null}
          onOpenChange={(o) => !o && setPaywallQuota(null)}
          featureName={t('portfolioBuilderTitle')}
          preview="Portfolio Builder"
          quota={paywallQuota ?? undefined}
        />
      </div>
    );
  }

  if (phase === 'done' && result) {
    return (
      <div className="page-enter">
        <PortfolioResult
          generationId={result.id}
          portfolio={result.portfolio}
          logoMap={result.logoMap}
          replacedTickers={result.replacedTickers}
          thesis={thesis}
          createdAt={result.createdAt}
          onReset={reset}
        />
      </div>
    );
  }

  if (phase === 'error') {
    return (
      <Card className="border-red-500/30 bg-red-500/[0.02]">
        <CardContent className="pt-6 pb-6">
          <div className="flex items-start gap-3">
            <ErrorIcon className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
            <div className="flex-1">
              <h3 className="text-sm font-semibold text-foreground mb-1">{errorTitle(errorCode, t)}</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">{errorBody(errorCode, errorMessage, t)}</p>
              <div className="mt-4 flex gap-2">
                <Button onClick={reset} size="sm" variant="outline">{t('tryAgainButton')}</Button>
                {errorCode === 'rate_limited' && (
                  <Link href="/upgrade" className="inline-flex items-center justify-center text-xs font-medium text-muted-foreground hover:text-foreground transition-colors px-3 py-2">
                    {t('portfolioBuilderLearnAboutPro')}
                  </Link>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <ProcessingScreen
      phase={progress}
      subtext={t('portfolioBuilderProcessingSubtext')}
      complete={justCompleted}
      // Estimated, runs store no finish time: ~8.7k median output tokens at Deep Dive's measured ~19s per 1k.
      expectedSeconds={170}
      leavePageHint
    />
  );
}

// ── Recent portfolios list ────────────────────────────────────────────────────

function RecentPortfolios({
  items,
  total,
  expanded,
  query,
  onToggleExpanded,
  onQueryChange,
  onRestore,
  onDelete,
  deleteFailedId,
}: {
  items: SavedGeneration[];
  total: number;
  expanded: boolean;
  query: string;
  onToggleExpanded: () => void;
  onQueryChange: (q: string) => void;
  onRestore: (gen: SavedGeneration) => void;
  onDelete: (id: string) => void;
  deleteFailedId?: string;
}) {
  const { t } = useTranslation('tools');
  const isSearching = query.trim().length > 0;
  const showSearch = expanded || isSearching;
  const hasMore = total > items.length && !isSearching;

  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <ClockIcon className="h-3.5 w-3.5 text-muted-foreground" />
        <h2 className="text-sm font-semibold text-foreground">
          {isSearching ? t('portfolioBuilderMatchingPortfolios') : t('portfolioBuilderRecentPortfolios')}
        </h2>
        {total > 0 && (
          <span className="text-[11px] text-muted-foreground tabular-nums">
            ({total})
          </span>
        )}
      </div>

      {showSearch && (
        <div className="relative mb-3">
          <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={t('portfolioBuilderSearchPlaceholder')}
            className="w-full rounded-lg border border-border/50 bg-card/50 pl-9 pr-9 py-2 text-sm text-foreground placeholder:text-muted-foreground/80 focus:outline-none focus:border-border focus:bg-card transition-colors"
            autoFocus
          />
          {query && (
            <button
              onClick={() => onQueryChange('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-muted-foreground p-1"
              aria-label={t('heatmapClearSearch')}
            >
              <CloseIcon className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      <div className="space-y-2">
        {items.map((gen) => (
          <RecentPortfolioRow
            key={gen.id}
            gen={gen}
            onRestore={onRestore}
            onDelete={onDelete}
            deleteFailed={deleteFailedId === gen.id}
          />
        ))}
        {items.length === 0 && isSearching && (
          <p className="text-xs text-muted-foreground italic px-1 py-3">
            {t('portfolioBuilderNoMatchQuery', { query })}
          </p>
        )}
      </div>

      {(hasMore || (expanded && !isSearching)) && (
        <button
          onClick={onToggleExpanded}
          className="mt-3 w-full text-center text-xs text-muted-foreground hover:text-foreground transition-colors py-2 rounded-lg border border-dashed border-border/40 hover:border-border/70"
        >
          {expanded
            ? t('portfolioBuilderShowLess')
            : t('portfolioBuilderViewAll', { total })}
        </button>
      )}
    </div>
  );
}

function RecentPortfolioRow({
  gen,
  onRestore,
  onDelete,
  deleteFailed,
}: {
  gen: SavedGeneration;
  onRestore: (gen: SavedGeneration) => void;
  onDelete: (id: string) => void;
  deleteFailed: boolean;
}) {
  const { t } = useTranslation('tools');
  const locale = useIntlLocale();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const score = gen.portfolio.confidence_score;
  const scoreColor =
    score >= 70 ? 'text-emerald-400' :
    score >= 50 ? 'text-amber-400' :
                  'text-red-400';

  const date = new Date(gen.createdAt);
  const label = formatRelative(date, t, locale);

  return (
    <div className={cn(
      'group flex items-center gap-3 rounded-xl border border-border/50 bg-card px-4 py-3',
      'hover:border-border/80 transition-colors',
    )}>
      <button
        className="flex-1 min-w-0 text-left"
        onClick={() => onRestore(gen)}
      >
        <div className="flex items-center gap-2 mb-0.5">
          <span className="text-sm font-medium text-foreground">
            {gen.portfolio.theme_summary}
          </span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
          <HoldingLogoStack gen={gen} />
          {/* One unit, so on a narrow card it drops below the logos whole rather than breaking "71 confidence" in two. */}
          <span className="flex items-center gap-3 whitespace-nowrap">
            <span className={cn('font-semibold tabular-nums', scoreColor)}>
              {t('portfolioBuilderConfidenceScore', { score })}
            </span>
            <span>·</span>
            <span>{t('portfolioBuilderHoldingsCount', { count: gen.portfolio.holdings.length })}</span>
            <span>·</span>
            <span>{label}</span>
          </span>
        </div>
        {deleteFailed && <p role="alert" className="mt-1.5 text-xs text-destructive">{t('portfolioBuilderDeleteFailed')}</p>}
      </button>

      <div className="flex items-center gap-1 shrink-0">
        {confirmDelete ? (
          <>
            <button
              onClick={() => onDelete(gen.id)}
              className="text-xs text-red-400 hover:text-red-300 px-2 py-1 transition-colors"
            >
              {t('deepDiveDeleteButton')}
            </button>
            <button
              onClick={() => setConfirmDelete(false)}
              className="text-xs text-muted-foreground hover:text-muted-foreground px-2 py-1 transition-colors"
            >
              {t('deepDiveCancelButton')}
            </button>
          </>
        ) : (
          <>
            <button
              onClick={() => setConfirmDelete(true)}
              className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-muted-foreground/80 p-1.5 transition-all"
              aria-label={t('deepDiveDeleteButton')}
            >
              <TrashIcon className="h-3.5 w-3.5" />
            </button>
            <ChevronRightIcon className="h-4 w-4 text-muted-foreground group-hover:text-muted-foreground/80 transition-colors" />
          </>
        )}
      </div>
    </div>
  );
}
