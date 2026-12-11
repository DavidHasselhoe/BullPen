'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRightIcon } from '@/components/icons/arrow';
import { CheckIcon } from '@/components/icons/check';
import { ChevronDownIcon } from '@/components/icons/chevron';
import { HomeSection, homePanel } from '@/components/dashboard/HomeSection';
import { AlertDialog } from '@/components/alerts/AlertDialog';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { useCommandPalette } from '@/components/command-palette/CommandPaletteProvider';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth } from '@/hooks/use-auth';
import { useMyStocks } from '@/hooks/use-my-stock-names';
import { useUserSettings } from '@/hooks/use-user-settings';
import { useMarkPath } from '@/hooks/use-mark-path';
import { slugToAssetPath } from '@/lib/assets/asset-type';
import { trackEvent } from '@/lib/analytics/track';
import { PATH_BY_ID, PATHS, stepKeys, type PathId, type StepAction } from '@/lib/path/paths';
import { cn } from '@/lib/utils';

export const PATH_PROGRESS_KEY = 'path-progress';

interface Progress {
  path: { id: PathId; source: 'goal' | 'default' | 'changed'; started_at: string; finished_at: string | null };
  steps: { id: string; done: boolean; have?: number; need?: number }[];
  newly_done: string[];
  assigned: boolean;
  finished_now: boolean;
  next: PathId | null;
}

const NAME_KEY: Record<PathId, string> = {
  learn: 'pathNameLearn',
  keep_up: 'pathNameKeepUp',
  research: 'pathNameResearch',
  dividends: 'pathNameDividends',
};

/** Once per browser per day, so the view count reads as days seen, not renders. */
function trackViewedOncePerDay(props: Record<string, unknown>) {
  try {
    const today = new Date().toISOString().slice(0, 10);
    if (localStorage.getItem('bp.pathViewed') === today) return;
    localStorage.setItem('bp.pathViewed', today);
  } catch {
    // Storage blocked: count every view rather than none.
  }
  trackEvent('path_card_viewed', props);
}

/**
 * "Your path" on Home: a short list of real things to learn and do in
 * BullPen, picked from onboarding's goal (or the experience level's default),
 * each ticked from data the app already keeps. Replaced the first-week
 * checklist on 12-11. No time limit: a path is months, not a week. Hidden
 * like any Home section (Customize Home brings it back).
 * Plan: docs/research/learning-path-plan-2026-12-08.md.
 */
export function YourPath() {
  const { t } = useTranslation('discover');
  const { t: tAi } = useTranslation('ai');
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const reduceMotion = useReducedMotion();
  const { open: openBull } = useAIPanel();
  const { open: openSearch } = useCommandPalette();
  const { hideHomeWidget } = useUserSettings();
  const markPath = useMarkPath();
  const stocks = useMyStocks();
  const first = stocks[0];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const queryKey = [PATH_PROGRESS_KEY, user?.id];
  const { data, isPending, isError, refetch } = useQuery({
    queryKey,
    queryFn: async (): Promise<Progress> => {
      const res = await fetch('/api/path');
      if (!res.ok) throw new Error('path_load_failed');
      return res.json();
    },
    enabled: !!user,
    staleTime: 60_000,
  });

  // Steps the server stamped on this load are counted once here, and drawn in below.
  const reported = useRef<string | null>(null);
  useEffect(() => {
    if (!data) return;
    const sig = `${data.path.id}:${data.path.started_at}:${data.newly_done.join(',')}`;
    if (reported.current === sig) return;
    reported.current = sig;
    const doneCount = data.steps.filter((s) => s.done).length;
    trackViewedOncePerDay({ path: data.path.id, done: doneCount, total: data.steps.length });
    if (data.assigned) trackEvent('path_assigned', { path: data.path.id, source: data.path.source });
    data.newly_done.forEach((step) =>
      trackEvent('path_step_completed', {
        path: data.path.id,
        step,
        index: data.steps.findIndex((s) => s.id === step),
        days_since_signup: user?.created_at ? Math.floor((Date.now() - Date.parse(user.created_at)) / 86_400_000) : null,
      }),
    );
    if (data.finished_now) {
      trackEvent('path_finished', { path: data.path.id, days_since_start: Math.floor((Date.now() - Date.parse(data.path.started_at)) / 86_400_000) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  if (!user) return null;
  if (isPending) {
    // Holds the card's place so Home doesn't jump when it arrives.
    return (
      <HomeSection title={t('pathTitle')}>
        <div className={cn(homePanel, 'space-y-4 p-5')} aria-hidden>
          <div className="h-1.5 w-full animate-shimmer rounded-full" />
          {[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-5 w-full animate-shimmer rounded" />)}
        </div>
      </HomeSection>
    );
  }
  if (isError || !data) {
    return (
      <HomeSection title={t('pathTitle')}>
        <div className={cn(homePanel, 'flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5')}>
          <p role="alert" className="text-sm text-muted-foreground">{t('pathLoadFailed')}</p>
          <button type="button" onClick={() => refetch()} className="min-h-10 rounded-md px-3 text-sm font-medium text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {t('pathRetry')}
          </button>
        </div>
      </HomeSection>
    );
  }

  const pathId = data.path.id;
  const pathName = t(NAME_KEY[pathId]);
  const doneCount = data.steps.filter((s) => s.done).length;
  const total = data.steps.length;
  const nextIndex = data.steps.findIndex((s) => !s.done);
  const finished = nextIndex === -1;
  // Only steps finished since the last load animate; a brand-new card ticks quietly.
  const fresh = new Set(data.assigned ? [] : data.newly_done);

  const post = async (body: Record<string, unknown>, failKey: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/path', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error('path_save_failed');
      await queryClient.invalidateQueries({ queryKey });
    } catch {
      setError(t(failKey));
    } finally {
      setBusy(false);
    }
  };

  const change = (to: PathId) => {
    if (to === pathId) return;
    trackEvent('path_changed', { from: pathId, to });
    void post({ action: 'change', id: to }, 'pathChangeFailed');
  };

  const startNext = () => {
    if (!data.next) return;
    trackEvent('path_changed', { from: pathId, to: data.next, via: 'next' });
    void post({ action: 'next' }, 'pathChangeFailed');
  };

  const hide = async () => {
    setBusy(true);
    setError(null);
    trackEvent('path_hidden', { path: pathId, done: doneCount });
    try {
      await hideHomeWidget('your_path');
    } catch {
      setError(t('pathHideFailed'));
      setBusy(false);
    }
  };

  /** A step's button. Every target is about a stock they already follow, or a lesson or feature. */
  const target = (action: StepAction): { href: string } | { run: () => void } | { alert: true } | null => {
    const slug = first ? slugToAssetPath(first.symbol) : null;
    switch (action.kind) {
      case 'search': return { run: () => openSearch() };
      case 'href': return { href: action.href };
      case 'stock': return slug ? { href: action.hash ? `${slug}#${action.hash}` : slug } : { run: () => openSearch() };
      case 'alert': return first ? { alert: true } : { run: () => openSearch() };
      case 'deep_dive': return first ? { href: `/tools/deep-dive/${encodeURIComponent(first.symbol)}?new=1` } : { run: () => openSearch() };
      case 'compare': {
        const two = stocks.filter((s) => !s.symbol.includes('/')).slice(0, 2);
        return { href: two.length === 2 ? `/tools/compare?tickers=${two.map((s) => encodeURIComponent(s.symbol)).join(',')}` : '/tools/compare' };
      }
      case 'dividend_calc': {
        // The amount is left for them to type: a made-up figure would read as theirs.
        const seed = first ? [{ ticker: first.symbol, name: first.name, mode: 'amount', value: '' }] : null;
        return { href: seed ? `/tools/dividend?seed=${encodeURIComponent(JSON.stringify(seed))}` : '/tools/dividend' };
      }
      case 'bull': {
        const query = first ? tAi(action.promptKey, { name: first.name }) : tAi(action.fallbackKey);
        return { run: () => openBull({ query }) };
      }
      case 'none': return null;
    }
  };

  const title = data.path.source === 'default' ? t('pathDefaultTitle') : t('pathTitle');
  const def = PATH_BY_ID.get(pathId)!;

  return (
    <HomeSection
      title={title}
      description={finished ? undefined : pathName}
      aside={
        <span className="-my-2 inline-flex items-center gap-1">
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                disabled={busy}
                className="inline-flex min-h-10 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
              >
                {t('pathChange')}
                <ChevronDownIcon className="h-3.5 w-3.5" aria-hidden />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel>{t('pathChooseLabel')}</DropdownMenuLabel>
              {PATHS.map((p) => (
                <DropdownMenuItem key={p.id} onSelect={() => change(p.id)} className="justify-between gap-3">
                  <span>{t(NAME_KEY[p.id])}</span>
                  {p.id === pathId && (
                    <>
                      <CheckIcon className="h-4 w-4 text-foreground" aria-hidden />
                      <span className="sr-only">{t('pathCurrentSr')}</span>
                    </>
                  )}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <button
            type="button"
            onClick={hide}
            disabled={busy}
            aria-label={`${t('pathHide')}: ${title}`}
            className="inline-flex min-h-10 items-center rounded-md px-2 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          >
            {t('pathHide')}
          </button>
        </span>
      }
    >
      <div className={cn(homePanel, 'transition-opacity duration-200', busy && 'opacity-60')} aria-busy={busy}>
        {finished ? (
          <FinishedPanel
            pathName={pathName}
            nextName={data.next ? t(NAME_KEY[data.next]) : null}
            onStartNext={startNext}
            busy={busy}
          />
        ) : (
          <>
            <div className="flex items-center gap-3 px-4 pt-4 sm:px-5">
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={doneCount}
                aria-label={t('pathProgress', { done: doneCount, total })}
                className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full origin-left rounded-full bg-foreground/70 transition-transform duration-300 ease-out motion-reduce:transition-none"
                  style={{ transform: `scaleX(${doneCount / total})` }}
                />
              </div>
              <span aria-hidden className="shrink-0 text-xs tabular-nums text-muted-foreground">
                {doneCount === 0 ? t('pathIntro', { count: total }) : t('pathProgress', { done: doneCount, total })}
              </span>
            </div>
            <ul className="mt-2 divide-y divide-border/60">
              {data.steps.map((step, i) => {
                const def_ = def.steps.find((s) => s.id === step.id);
                if (!def_) return null;
                const keys = stepKeys(step.id);
                const isNext = i === nextIndex;
                const animate = fresh.has(step.id) && !reduceMotion;
                const hint = isNext
                  ? step.need !== undefined && def_.signal.kind === 'active_days'
                    ? t('pathActiveDays', { done: step.have ?? 0, total: step.need })
                    : t(keys.hint)
                  : null;
                const body = (
                  <>
                    <span
                      aria-hidden
                      className={cn(
                        'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors',
                        step.done ? 'border-foreground bg-foreground text-background' : isNext ? 'border-foreground/60' : 'border-border',
                      )}
                    >
                      {step.done && (
                        <motion.span
                          initial={animate ? { scale: 0.4, opacity: 0 } : false}
                          animate={{ scale: 1, opacity: 1 }}
                          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                          className="flex"
                        >
                          <CheckIcon className="h-3.5 w-3.5" />
                        </motion.span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn('block text-sm', step.done ? 'text-muted-foreground' : isNext ? 'font-medium text-foreground' : 'text-muted-foreground')}>
                        {t(keys.label)}
                        {step.done && <span className="sr-only"> {t('pathDoneSr')}</span>}
                      </span>
                      {hint && <span className="mt-0.5 block text-xs text-muted-foreground">{hint}</span>}
                    </span>
                    {!step.done && def_.action.kind !== 'none' && (
                      <ArrowRightIcon
                        className={cn('h-4 w-4 shrink-0 transition-colors group-hover:text-foreground', isNext ? 'text-muted-foreground' : 'text-muted-foreground/50')}
                        aria-hidden
                      />
                    )}
                  </>
                );
                const plainRow = 'flex items-center gap-3 px-4 py-3 sm:px-5';
                // A finished row is a record, not a control: tapping "Ask Bull" again would spend a question.
                const go = step.done ? null : target(def_.action);
                if (!go) return <li key={step.id} className={plainRow}>{body}</li>;
                const rowClass = cn(
                  'group flex w-full items-center gap-3 px-4 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5',
                  isNext ? 'py-4' : 'py-3',
                );
                const track = () => trackEvent('path_step_clicked', { path: pathId, step: step.id });
                return (
                  <li key={step.id}>
                    {'href' in go ? (
                      <Link href={go.href} onClick={track} className={rowClass}>{body}</Link>
                    ) : 'alert' in go && first ? (
                      <AlertDialog
                        symbol={first.symbol}
                        companyName={first.name}
                        trigger={<button type="button" onClick={track} className={rowClass}>{body}</button>}
                      />
                    ) : 'run' in go ? (
                      <button
                        type="button"
                        onClick={() => {
                          track();
                          go.run();
                          // ponytail: marks when Bull opens with the question, not when the answer lands;
                          // a free account out of questions still gets the tick. Mark server-side if that matters.
                          if (def_.action.kind === 'bull' && def_.signal.kind === 'mark') markPath(def_.signal.mark);
                        }}
                        className={rowClass}
                      >
                        {body}
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {error && (
          <p role="alert" className="border-t border-border/60 px-4 py-3 text-xs text-destructive sm:px-5">
            {error}
          </p>
        )}
      </div>
    </HomeSection>
  );
}

function FinishedPanel({
  pathName,
  nextName,
  onStartNext,
  busy,
}: {
  pathName: string;
  nextName: string | null;
  onStartNext: () => void;
  busy: boolean;
}) {
  const { t } = useTranslation('discover');
  return (
    <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
      <div className="flex min-w-0 items-start gap-3">
        <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
          <CheckIcon className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{t('pathFinished', { name: pathName })}</p>
          {/* After the last path: the Pro research chapter is where to keep going (David, 12-08). */}
          {!nextName && <p className="mt-0.5 text-xs text-muted-foreground">{t('pathProChapter')}</p>}
        </div>
      </div>
      {nextName ? (
        <button
          type="button"
          onClick={onStartNext}
          disabled={busy}
          className="inline-flex min-h-10 shrink-0 items-center gap-1.5 self-start rounded-md border border-border px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 sm:self-auto"
        >
          {t('pathStartNext', { name: nextName })}
          <ArrowRightIcon className="h-4 w-4" aria-hidden />
        </button>
      ) : (
        <Link
          href="/academy"
          className="inline-flex min-h-10 shrink-0 items-center gap-1.5 self-start rounded-md border border-border px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:self-auto"
        >
          {t('pathProChapterCta')}
          <ArrowRightIcon className="h-4 w-4" aria-hidden />
        </Link>
      )}
    </div>
  );
}
