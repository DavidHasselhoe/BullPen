'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { useExperienceLevel } from '@/hooks/use-experience-level';
import { PriceUpIcon } from '@/components/icons/price-up';
import { PriceDownIcon } from '@/components/icons/price-down';
import { WhyTodayIcon } from '@/components/icons/why-today';
import { HelpIcon } from '@/components/icons/help';
import { CloseIcon } from '@/components/icons/close';
import { ClockIcon } from '@/components/icons/clock';
import { useTranslation } from 'react-i18next';
import { useMarkWhenSeen } from '@/hooks/use-mark-path';
import type { TFunction } from 'i18next';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { HealthRing } from '@/components/finance/HealthRing';
import { TermTooltip } from '@/components/ui/TermTooltip';
import type { HealthScoreHistoryPoint } from '@/components/stock/HealthScoreHistoryModal';
import { healthCategoryLabel, type HealthScore, type CategoryScore } from '@/lib/finance/health-score';

// recharts only downloads once someone opens the history.
const HealthScoreHistoryModal = dynamic(
  () => import('@/components/stock/HealthScoreHistoryModal').then((m) => m.HealthScoreHistoryModal),
  { ssr: false },
);

// ─── API response shape ───────────────────────────────────────────────────────

interface HealthScoreResponse {
  success: boolean;
  data?: HealthScore;
  error?: string;
}

interface HealthScoreHistoryResponse {
  success: boolean;
  data?: HealthScoreHistoryPoint[];
  error?: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function gradeBadgeClass(grade: HealthScore['grade']): string {
  if (grade === 'A' || grade === 'B')
    return 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20';
  if (grade === 'C')
    return 'bg-amber-400/10 text-amber-400 border-amber-400/20';
  return 'bg-red-500/10 text-red-500 border-red-500/20';
}

function scoreBarColor(ratio: number): string {
  if (ratio >= 0.7) return 'bg-emerald-500';
  if (ratio >= 0.45) return 'bg-amber-400';
  return 'bg-red-500';
}

// ─── How-it-works popover ─────────────────────────────────────────────────────

export function getMethodology(t: TFunction) {
  return [
    { name: 'Profitability', max: 30, desc: t('healthMethodologyProfitability') },
    { name: 'Financial Strength', max: 25, desc: t('healthMethodologyFinancialStrength') },
    { name: 'Cash Flow', max: 20, desc: t('healthMethodologyCashFlow') },
    { name: 'Growth', max: 15, desc: t('healthMethodologyGrowth') },
    { name: 'Stability', max: 10, desc: t('healthMethodologyMarketRisk') },
  ];
}

export function getGradeThresholds(t: TFunction) {
  return [
    { grade: 'A', range: '85–100', label: t('healthGradeStrong') },
    { grade: 'B', range: '70–84', label: t('healthGradeGood') },
    { grade: 'C', range: '55–69', label: t('healthGradeFair') },
    { grade: 'D', range: '40–54', label: t('healthGradeWeak') },
    { grade: 'F', range: '0–39', label: t('healthGradeAtRisk') },
  ];
}

function MethodologyPopover({ onClose, anchorRect }: { onClose: () => void; anchorRect: DOMRect | null }) {
  const { t } = useTranslation('stock');
  if (!anchorRect || typeof document === 'undefined') return null;

  // Align right edge of popover with right edge of the ? button, drop below it
  const top = anchorRect.bottom + 8;
  const left = Math.max(8, anchorRect.right - 272);
  const methodology = getMethodology(t);
  const gradeThresholds = getGradeThresholds(t);

  return createPortal(
    <div
      style={{ position: 'fixed', top, left, width: 272, zIndex: 99999 }}
      className="rounded-xl border border-border bg-card shadow-2xl p-4 space-y-3"
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-foreground">{t('healthMethodologyHeading')}</span>
        <button onClick={onClose} className="text-muted-foreground hover:text-foreground transition-colors">
          <CloseIcon className="h-3.5 w-3.5" />
        </button>
      </div>
      <p className="text-xs text-muted-foreground leading-relaxed">
        {t('healthMethodologyIntro')}
      </p>
      <div className="space-y-2">
        {methodology.map((m) => (
          <div key={m.name} className="flex items-start gap-2">
            <span className="text-xs font-medium text-foreground w-28 shrink-0">{m.name}</span>
            <span className="text-xs text-muted-foreground leading-relaxed">
              {m.desc} <span className="text-muted-foreground">{t('healthMethodologyPoints', { count: m.max })}</span>
            </span>
          </div>
        ))}
      </div>
      <div className="border-t border-border/40 pt-2 space-y-1">
        <p className="text-[11px] text-muted-foreground font-medium uppercase tracking-wide">{t('healthGradeThresholdsHeading')}</p>
        {gradeThresholds.map(({ grade, range, label }) => (
          <div key={grade} className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="w-4 font-semibold text-foreground">{grade}</span>
            <span>{range}</span>
            <span className="text-muted-foreground">·</span>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-muted-foreground leading-relaxed">
        {t('healthMethodologyDisclaimer')}
      </p>
    </div>,
    document.body
  );
}

// ─── Category bar ─────────────────────────────────────────────────────────────

export function CategoryBar({ cat }: { cat: CategoryScore }) {
  const { t } = useTranslation('stock');
  const unavailable = cat.dataAvailable === false;
  const ratio = cat.max > 0 ? cat.score / cat.max : 0;
  const pct = Math.round(ratio * 100);

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="flex items-center gap-1.5 font-medium text-foreground">
          {/* Colour-key the label to its arc band so ring ↔ list is decodable */}
          <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', unavailable ? 'bg-muted-foreground/30' : scoreBarColor(ratio))} />
          <TermTooltip term={healthCategoryLabel(cat.name)} />
        </span>
        {unavailable ? (
          <span className="text-[11px] font-medium text-muted-foreground">{t('healthNotAvailable')}</span>
        ) : (
          <span className="tabular-nums text-[11px] font-semibold text-muted-foreground">
            {cat.score}<span className="font-medium text-muted-foreground">/{cat.max}</span>
          </span>
        )}
      </div>
      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
        {!unavailable && (
          <div
            className={cn('h-full rounded-full transition-all duration-700', scoreBarColor(ratio))}
            style={{ width: `${pct}%` }}
          />
        )}
      </div>
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

interface HealthScoreCardProps {
  ticker: string;
  onSignalsReady?: (signals: HealthScore['metricSignals']) => void;
}

export function buildExplainQuery(ticker: string, hs: HealthScore): string {
  const catLines = hs.categories
    .map((c) => `  ${healthCategoryLabel(c.name)}: ${c.score}/${c.max}`)
    .join('\n');

  // [display:...] is stripped in BullpenChat before rendering — the full prompt still reaches the AI
  return `[display:Explain ${ticker} Financial Health Score]\nYou are a financial analyst inside Bullpen. Generate a structured Financial Health explanation using the framework below.

## Input Data
Company: ${ticker}
Overall Score: ${hs.score}/100
Grade: ${hs.grade} (${hs.label})
Category Scores:
${catLines}

## Output Format (follow exactly)

**${ticker} — Financial Health: ${hs.score}/100 (${hs.grade})**

**Bottom Line**
2 sentences max. First: overall quality. Second: key tension (e.g. very profitable but carrying heavy debt). The score leaves the share price out, so do not call it cheap or expensive.

**What's Driving the Score**

Strengths (score ≥80% of max only):
- [Category] — [score/max]: one sharp sentence on why

Weaknesses (score ≤40% of max only):
- [Category] — [score/max]: one sharp sentence on why

Risk Profile:
- Stability interpretation (always include). Higher Stability means a calmer stock: low beta and profits every quarter. It is about how bumpy the share price is, separate from how sound the finances are.

**How to Interpret This**
2–4 bullets. Focus on interactions between metrics. Highlight tensions, not definitions.

**Investor Takeaway**
- Best suited for: [investor type]
- Watch: [key variable]
- Key risk: [one risk]

## Rules
- Max ~220 words total
- No filler, no definitions, no repeated sentence structure
- Every sentence must add new information
- Adapt tone: profits not turning into cash → question earnings quality; strong balance sheet → resilience; weak profitability → question business quality
- Do NOT explain what metrics measure — assume the reader is smart`;
}

export function HealthScoreCard({ ticker, onSignalsReady }: HealthScoreCardProps) {
  const { t } = useTranslation('stock');
  const { isSimplified } = useExperienceLevel();
  const { open: openAIPanel } = useAIPanel();
  const [showMethodology, setShowMethodology] = useState(false);
  // The Home path's "Open the Health Score of a stock you follow" step.
  const seenRef = useMarkWhenSeen('health_score');
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);
  const helpButtonRef = useRef<HTMLButtonElement>(null);

  const { data, isLoading } = useQuery<HealthScoreResponse>({
    queryKey: ['health-score', ticker],
    queryFn: async () => {
      const res = await fetch(`/api/stock/${ticker}/health-score`);
      return res.json();
    },
    enabled: !!ticker,
    staleTime: 60 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
  });

  const { data: historyData } = useQuery<HealthScoreHistoryResponse>({
    queryKey: ['health-score-history', ticker],
    queryFn: async () => {
      const res = await fetch(`/api/stock/${ticker}/health-score/history`);
      return res.json();
    },
    enabled: !!ticker,
    staleTime: 60 * 60 * 1000,
    gcTime: 120 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const history = historyData?.success ? historyData.data ?? [] : [];
  const trend = history.length >= 2
    ? history[history.length - 1].score - history[history.length - 2].score
    : null;

  const [historyOpen, setHistoryOpen] = useState(false);
  // Mounted from the first open on, so the dialog still animates closed.
  const [historyMounted, setHistoryMounted] = useState(false);

  // Emit signals to parent after render — avoids "setState during render" warning
  useEffect(() => {
    if (data?.success && data.data?.metricSignals) {
      onSignalsReady?.(data.data.metricSignals);
    }
  }, [data, onSignalsReady]);

  // Close popover on outside click
  useEffect(() => {
    if (!showMethodology) return;
    const handler = (e: MouseEvent) => {
      if (helpButtonRef.current?.contains(e.target as Node)) return;
      setShowMethodology(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showMethodology]);

  if (isLoading) {
    return (
      <Card className="mb-8">
        <CardHeader className="pb-3">
          <Skeleton className="h-4 w-36" />
        </CardHeader>
        <CardContent>
          <div className="flex gap-6">
            <Skeleton className="h-[88px] w-[88px] rounded-full shrink-0" />
            <div className="flex-1 space-y-3 pt-1">
              {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-4 w-full" />)}
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!data?.success || !data.data) return null;

  // Too little of the company's financials to grade. Said out loud, so a
  // missing card is not read as a missing feature, and no number pretends.
  if (data.data.insufficientData) {
    return (
      <Card className="mb-8">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle role="heading" aria-level={2} className="whitespace-nowrap text-base font-semibold">{t('healthCardTitle')}</CardTitle>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full border bg-muted text-muted-foreground border-border">
              {t('healthNotRated')}
            </span>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          <p className="text-sm text-muted-foreground">{t('healthNotRatedBody')}</p>
        </CardContent>
      </Card>
    );
  }

  const hs = data.data;

  return (
    <Card className="mb-8" ref={seenRef}>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CardTitle role="heading" aria-level={2} className="whitespace-nowrap text-base font-semibold">{t('healthCardTitle')}</CardTitle>
            {/* ? button — explains methodology */}
            <button
              ref={helpButtonRef}
              onClick={() => {
                const rect = helpButtonRef.current?.getBoundingClientRect() ?? null;
                setAnchorRect(rect);
                setShowMethodology((v) => !v);
              }}
              className="text-muted-foreground hover:text-muted-foreground transition-colors"
              aria-label={t('healthMethodologyHeading')}
            >
              <HelpIcon className="h-3.5 w-3.5" />
            </button>
          </div>
          {/* Rendered outside card via fixed positioning so it's never clipped */}
          {showMethodology && (
            <MethodologyPopover
              onClose={() => setShowMethodology(false)}
              anchorRect={anchorRect}
            />
          )}
          <div className="flex items-center gap-2">
            {trend !== null && (
              <button
                onClick={() => { setHistoryMounted(true); setHistoryOpen(true); }}
                className={cn(
                  'flex items-center gap-1 whitespace-nowrap text-xs font-semibold tabular-nums px-2 py-0.5 rounded-full border transition-colors',
                  trend > 0
                    ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20 hover:bg-emerald-500/20'
                    : trend < 0
                    ? 'bg-red-500/10 text-red-500 border-red-500/20 hover:bg-red-500/20'
                    : 'bg-muted text-muted-foreground border-border hover:bg-muted/70'
                )}
                aria-label={t('healthHistoryAriaLabel')}
                title={t('healthHistoryTitleTooltip')}
              >
                <ClockIcon className="h-3 w-3" aria-hidden />
                {/* Was "− 0" for no change, which read as a minus sign. */}
                {trend === 0 ? (
                  t('healthNoChange')
                ) : (
                  <>
                    {trend > 0 ? <PriceUpIcon className="h-3 w-3" aria-hidden /> : <PriceDownIcon className="h-3 w-3" aria-hidden />}
                    {trend > 0 ? '+' : '−'}{Math.abs(trend)}
                  </>
                )}
              </button>
            )}
            <span className={cn(
              'text-xs font-semibold px-2.5 py-0.5 rounded-full border',
              gradeBadgeClass(hs.grade)
            )}>
              {hs.label}
            </span>
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-0 space-y-4">
        {/* Score gauge + category breakdown */}
        <div className="flex gap-5 items-start">
          {/* Circular gauge */}
          <div className="shrink-0 flex flex-col items-center gap-1">
            <HealthRing
              score={hs.score}
              grade={hs.grade}
              pillars={hs.categories}
              size={96}
              showLabel={false}
              className="text-foreground"
            />
            <span className="text-[11px] text-muted-foreground tracking-wide uppercase">{t('healthOutOf100')}</span>
          </div>

          {/* Pro mode: category progress bars */}
          {!isSimplified && (
            <div className="flex-1 space-y-2.5 pt-1 min-w-0">
              {hs.categories.map((cat) => (
                <CategoryBar key={cat.name} cat={cat} />
              ))}
            </div>
          )}

          {/* Simplified mode: mini category cards with signal label + bar */}
          {isSimplified && (
            <div className="flex-1 pt-1 grid grid-cols-1 gap-2 min-w-0">
              {hs.categories.map((cat) => {
                const unavailable = cat.dataAvailable === false;
                const ratio = cat.score / cat.max;
                const pct = Math.round(ratio * 100);
                const sig = ratio >= 0.7 ? 'positive' : ratio >= 0.45 ? 'neutral' : 'negative';
                const sigLabel = sig === 'positive' ? t('healthGradeStrong') : sig === 'neutral' ? t('healthGradeFair') : t('healthGradeWeak');
                const barColor = sig === 'positive' ? 'bg-emerald-500' : sig === 'neutral' ? 'bg-amber-400' : 'bg-red-500';
                const textColor = sig === 'positive' ? 'text-emerald-500' : sig === 'neutral' ? 'text-amber-400' : 'text-red-500';
                return (
                  <div key={cat.name} className="space-y-1">
                    {/* Wraps rather than truncates: Simple mode's plain-language names
                        ("How Well It Makes Money") were cut mid-word on phones. */}
                    <div className="flex items-start justify-between gap-2">
                      <span className="flex min-w-0 items-start gap-1.5 text-xs font-medium leading-snug text-foreground">
                        <span className={cn('mt-1 h-1.5 w-1.5 shrink-0 rounded-full', unavailable ? 'bg-muted-foreground/30' : barColor)} />
                        <TermTooltip term={healthCategoryLabel(cat.name)} />
                      </span>
                      {unavailable ? (
                        <span className="text-[11px] font-medium text-muted-foreground shrink-0">{t('healthNotAvailable')}</span>
                      ) : (
                        <span className={cn('text-[11px] font-semibold shrink-0', textColor)}>{sigLabel}</span>
                      )}
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                      {!unavailable && (
                        <div
                          className={cn('h-full rounded-full transition-all duration-700', barColor)}
                          style={{ width: `${pct}%` }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Summary + Explain button */}
        <div className="border-t border-border/40 pt-3 flex items-start justify-between gap-3">
          <p className="text-xs text-muted-foreground leading-relaxed flex-1">
            {hs.summary}
          </p>
          <button
            onClick={() => openAIPanel({ query: buildExplainQuery(ticker, hs) })}
            className="shrink-0 flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <WhyTodayIcon className="h-3 w-3" />
            {t('healthExplainButton')}
          </button>
        </div>
      </CardContent>

      {historyMounted && (
        <HealthScoreHistoryModal
          ticker={ticker}
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          history={history}
        />
      )}
    </Card>
  );
}
