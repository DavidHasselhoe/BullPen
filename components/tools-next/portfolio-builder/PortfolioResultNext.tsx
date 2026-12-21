'use client';

// A built portfolio: what it is in one line, Bull's summary, four figures,
// every stock with its share, then the reasons for and against.

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { primaryButton, secondaryButton } from '@/components/academy-next/shared';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { StockRelationTag } from '@/components/company/StockMark';
import { AddHoldingModal } from '@/components/holdings/AddHoldingModal';
import { textLink } from '@/components/holdings-next/UpCard';
import { ChevronDownIcon } from '@/components/icons/chevron';
import { confidenceTier, getRoleLabel } from '@/components/tools/portfolio-builder/colors';
import { topSector, topSectorConcentration } from '@/components/tools/portfolio-builder/concentration';
import { RiskScenarioAction, buildAskBullQuery, saveAsWatchlist } from '@/components/tools/portfolio-builder/PortfolioResult';
import { formatRelative, type usePortfolioBuilder } from '@/components/tools/portfolio-builder/usePortfolioBuilder';
import { glossaryText } from '@/components/ui/GlossaryText';
import { TermTooltip } from '@/components/ui/TermTooltip';
import { useExperienceLevel } from '@/hooks/use-experience-level';
import { useHoldings } from '@/hooks/use-holdings';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import type { Portfolio, PortfolioHolding } from '@/lib/ai/portfolio-builder/schema';
import { slugToAssetPath } from '@/lib/assets/asset-type';
import { cn } from '@/lib/utils';
import { BullBadge, Figure, Fold, sectionTitle } from '../parts';

type Result = NonNullable<ReturnType<typeof usePortfolioBuilder>['result']>;

const ROLES: PortfolioHolding['role'][] = ['CORE', 'SECONDARY', 'HEDGE'];
const LEVEL_KEY = { LOW: 'portfolioBuilderScaleLow', MEDIUM: 'portfolioBuilderScaleModerate', HIGH: 'portfolioBuilderScaleHigh' } as const;
const CONFIDENCE_KEY = { neutral: 'portfolioBuilderScaleHigh', info: 'portfolioBuilderScaleHigh', caution: 'portfolioBuilderScaleModerate', risk: 'portfolioBuilderScaleLow' } as const;

/** What the reader wrote, above the answer it became. */
export function Idea({ thesis }: { thesis: string }) {
  const { t } = useTranslation('tools');
  return (
    <p className="mt-5 max-w-[70ch] text-pretty text-[17px] leading-[1.5] text-(--body) sm:mt-7 sm:text-lg">
      {t('pbNextYourIdea')} <span className="text-foreground">{thesis}</span>
    </p>
  );
}

export function PortfolioResultNext({ result, thesis, onReset }: { result: Result; thesis: string; onReset: () => void }) {
  const { t } = useTranslation('tools');
  const locale = useIntlLocale();
  const { portfolio, replacedTickers, createdAt } = result;
  const biggest = [...portfolio.holdings].sort((a, b) => b.allocation_pct - a.allocation_pct)[0];
  const sector = topSector(portfolio.holdings);
  const concentration = topSectorConcentration(portfolio.holdings);
  const seen = new Set<string>();

  return (
    <article className="page-enter">
      {thesis && <Idea thesis={thesis} />}
      <h2 className="hn-headline mt-7 max-w-[1000px] text-balance sm:mt-10">
        {t('pbNextAnswer', { count: portfolio.holdings.length, name: biggest.company, pct: Math.round(biggest.allocation_pct) })}
      </h2>

      <div className="mt-6 flex max-w-[800px] items-start gap-3.5">
        <BullBadge />
        <div className="min-w-0 flex-1">
          <p className="mt-1.5 text-xs font-medium text-muted-foreground">
            {t('pbNextBy', { when: createdAt ? formatRelative(new Date(createdAt), t, locale) : t('portfolioBuilderJustNow') })}
          </p>
          <p className="mt-1.5 text-pretty font-(family-name:--font-display) text-[17px] leading-[1.45] tracking-[-0.01em] sm:text-xl sm:leading-[1.45]">{glossaryText(portfolio.theme_summary, seen)}</p>
          <p className="mt-3 text-pretty text-[15px] leading-[1.6] text-(--body) sm:text-base">{glossaryText(portfolio.macro_thesis, seen)}</p>
          <Actions result={result} thesis={thesis} onReset={onReset} />
        </div>
      </div>

      {replacedTickers.length > 0 && (
        <p role="note" className="mt-6 max-w-[70ch] rounded-xl border border-border bg-card px-4 py-3 text-sm leading-relaxed text-(--body)">
          {replacedTickers.length} {t('portfolioBuilderTickersReplaced', { count: replacedTickers.length, tickers: replacedTickers.join(', ') })}
        </p>
      )}

      <dl className="mt-8 grid grid-cols-2 border-y border-border sm:mt-10 lg:grid-cols-4">
        <Figure label={t('pbNextStocks')} value={String(portfolio.holdings.length)}>{portfolio.subsectors.join(', ')}</Figure>
        <Figure label={t('pbNextBiggest')} value={`${Math.round(biggest.allocation_pct)}%`}>{biggest.company}</Figure>
        {sector && <Figure label={t('pbNextSector')} value={`${Math.round(sector.pct)}%`}>{sector.sector}</Figure>}
        <Figure label={t('pbNextConfidence')} value={`${portfolio.confidence_score}/100`}>{t(CONFIDENCE_KEY[confidenceTier(portfolio.confidence_score)])}</Figure>
      </dl>
      {concentration && (
        <p role="note" className="mt-4 max-w-[70ch] text-[15px] leading-[1.55] text-(--body)">
          {t(concentration.pct >= 95 ? 'pbNextOneSector' : 'pbNextMostlyOneSector', { pct: Math.round(concentration.pct), sector: concentration.sector })}
        </p>
      )}
      <p className="mt-3 max-w-[70ch] text-[15px] leading-[1.55] text-(--body)">
        <span className="font-medium text-foreground">{t('pbNextHorizon')}</span> {portfolio.investment_horizon}
      </p>

      <Stocks result={result} />

      <div className="mt-10 grid gap-x-12 gap-y-10 sm:mt-14 lg:grid-cols-2">
        <Points title={t('portfolioBuilderWhyThisCouldWork')} points={portfolio.bull_case} seen={seen} />
        <Points title={t('portfolioBuilderWhyItCouldGoWrong')} points={portfolio.bear_case} seen={seen} />
      </div>

      <div className="mt-10 border-t border-border sm:mt-14">
        <Fold title={t('portfolioBuilderKeyRisksHeading')} hint={portfolio.key_risks[0]?.title}><Risks portfolio={portfolio} seen={seen} /></Fold>
        <Fold title={t('portfolioBuilderWhyConfidenceScore')}><Prose>{glossaryText(portfolio.confidence_rationale, seen)}</Prose></Fold>
        <Fold title={t('portfolioBuilderDiversification')}><Prose>{glossaryText(portfolio.diversification_analysis, seen)}</Prose></Fold>
        <Fold title={t('portfolioBuilderWhenToRevisit')}><Prose>{glossaryText(portfolio.rebalance_trigger, seen)}</Prose></Fold>
      </div>
      <p className="mt-6 max-w-[70ch] text-xs leading-relaxed text-muted-foreground">{t('pbNextByAi')}</p>
    </article>
  );
}

function Prose({ children }: { children: ReactNode }) {
  return <p className="max-w-[70ch] text-pretty text-[15px] leading-[1.6] text-(--body) sm:text-base">{children}</p>;
}

type Save = { kind: 'idle' | 'saving' } | { kind: 'saved'; missed: string[] } | { kind: 'error'; message: string };

function Actions({ result, thesis, onReset }: { result: Result; thesis: string; onReset: () => void }) {
  const { t } = useTranslation('tools');
  const { open } = useAIPanel();
  const { id, portfolio } = result;
  const [save, setSave] = useState<Save>({ kind: 'idle' });
  const [scenarioOpen, setScenarioOpen] = useState(false);

  const onSave = async () => {
    setSave({ kind: 'saving' });
    try {
      const { missed } = await saveAsWatchlist(portfolio, t);
      setSave({ kind: 'saved', missed });
    } catch (err) {
      setSave({ kind: 'error', message: err instanceof Error ? err.message : t('portfolioBuilderSaveFailedError') });
    }
  };

  return (
    <>
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        {save.kind === 'saved' ? (
          <Link href="/watchlist" className={primaryButton}>{t('pbNextSaved')}</Link>
        ) : (
          <button type="button" onClick={() => void onSave()} disabled={save.kind === 'saving'} className={primaryButton}>
            {t(save.kind === 'saving' ? 'portfolioBuilderSavingButton' : 'pbNextSave')}
          </button>
        )}
        {id && <RiskScenarioAction generationId={id} open={scenarioOpen} onOpenChange={setScenarioOpen} className={cn(secondaryButton, 'gap-2')} />}
        <button
          type="button"
          onClick={() => open({
            query: buildAskBullQuery(portfolio, thesis, t),
            context: { tickers: portfolio.holdings.map((h) => h.ticker), label: portfolio.theme_summary, portfolioId: id },
          })}
          className={textLink}
        >
          {t('portfolioBuilderAskBullButton')}
        </button>
        <button type="button" onClick={onReset} className={textLink}>{t('pbNextAnother')}</button>
      </div>
      {save.kind === 'error' && <p role="alert" className="mt-3 text-sm text-destructive">{save.message}</p>}
      {save.kind === 'saved' && save.missed.length > 0 && (
        <p role="alert" className="mt-3 text-sm text-destructive">{t('pbNextSaveMissed', { tickers: save.missed.join(', ') })}</p>
      )}
    </>
  );
}

/** Every stock with its share, grouped by the job it does. A row opens to why it is there and what could go wrong. */
function Stocks({ result }: { result: Result }) {
  const { t } = useTranslation('tools');
  const { isSimplified } = useExperienceLevel();
  const { portfolio, logoMap } = result;
  const { data: mine } = useHoldings();
  // Mounted only while a stock is chosen, so each opening starts fresh.
  const [adding, setAdding] = useState<string | null>(null);
  const owned = new Set((mine ?? []).map((h) => h.symbol.toUpperCase()));
  const max = Math.max(...portfolio.holdings.map((h) => h.allocation_pct));
  const labels = isSimplified
    ? { CORE: t('portfolioBuilderRolePlainCore'), SECONDARY: t('portfolioBuilderRolePlainSecondary'), HEDGE: t('portfolioBuilderRolePlainHedge') }
    : getRoleLabel(t);
  const about = { CORE: t('pbNextRoleCore'), SECONDARY: t('pbNextRoleSecondary'), HEDGE: t('pbNextRoleHedge') };
  const seen = new Set<string>();

  return (
    <section aria-labelledby="pb-stocks" className="mt-10 sm:mt-14">
      <h2 id="pb-stocks" className={sectionTitle}>{t('pbNextInIt')}</h2>
      <div className="hn-stage px-4 py-2 sm:px-7">
        {ROLES.map((role) => {
          const items = portfolio.holdings.filter((h) => h.role === role).sort((a, b) => b.allocation_pct - a.allocation_pct);
          if (items.length === 0) return null;
          return (
            <div key={role} className="border-b border-border last:border-b-0">
              <div className="flex items-baseline justify-between gap-4 pb-1 pt-5">
                <h3 className="text-[13px] text-muted-foreground"><span className="font-medium text-foreground">{labels[role]}.</span> {about[role]}</h3>
                <span className="shrink-0 text-[13px] tabular-nums text-muted-foreground">{Math.round(items.reduce((sum, h) => sum + h.allocation_pct, 0))}%</span>
              </div>
              <div className="divide-y divide-border">
                {items.map((h) => (
                  <Stock
                    key={h.ticker}
                    holding={h}
                    logo={logoMap[h.ticker] ?? null}
                    share={h.allocation_pct / max}
                    owned={owned.has(h.ticker.toUpperCase())}
                    seen={seen}
                    onAdd={() => setAdding(h.ticker)}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {adding && <AddHoldingModal open onOpenChange={(next) => { if (!next) setAdding(null); }} initialTicker={adding} />}
    </section>
  );
}

function Stock({ holding: h, logo, share, owned, seen, onAdd }: {
  holding: PortfolioHolding;
  logo: string | null;
  /** 0 to 1, against the biggest position: the bar is for comparing, the figure beside it is the real share. */
  share: number;
  owned: boolean;
  seen: Set<string>;
  onAdd: () => void;
}) {
  const { t } = useTranslation('tools');
  return (
    <details className="an-part group/stock">
      <summary className="flex min-h-[60px] cursor-pointer list-none items-center gap-3.5 py-3 [&::-webkit-details-marker]:hidden">
        <CompanyLogo ticker={h.ticker} name={h.company} logoUrl={logo} size={32} className="shrink-0" />
        <span className="min-w-0 flex-1 sm:grid sm:grid-cols-2 sm:items-center sm:gap-6">
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <span className="text-base font-medium leading-snug">{h.company}</span>
            <span className="text-[13px] text-muted-foreground">{h.ticker}</span>
            {owned && <span className="self-center"><StockRelationTag relation="owned" compact /></span>}
          </span>
          <span className="mt-2 block h-1.5 rounded-full bg-muted sm:mt-0" aria-hidden>
            <span className="block h-full rounded-full bg-foreground/70" style={{ width: `${share * 100}%` }} />
          </span>
        </span>
        <span className="w-14 shrink-0 text-right font-(family-name:--font-display) text-xl tabular-nums lining-nums">{Math.round(h.allocation_pct)}%</span>
        <ChevronDownIcon className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open/stock:rotate-180 motion-reduce:transition-none" aria-hidden />
      </summary>
      <div className="max-w-[70ch] space-y-4 pb-6 pt-1 text-[15px] leading-[1.6] text-(--body) sm:pl-[46px]">
        <div>
          <p className="text-[13px] font-medium text-muted-foreground">{t('portfolioBuilderWhyThisStock')}</p>
          <p className="mt-1">{glossaryText(h.rationale, seen)}</p>
        </div>
        <div>
          <p className="text-[13px] font-medium text-muted-foreground">{t('pbNextMainRisk', { level: t(LEVEL_KEY[h.risk_level]) })}</p>
          <p className="mt-1">{glossaryText(h.key_risk, seen)}</p>
        </div>
        <div className="text-[13px] text-muted-foreground">
          <TermTooltip term="Thesis exposure" className="text-[13px]" /> <span className="tabular-nums text-foreground">{h.thesis_exposure_score}/10</span>
          {h.subsector_exposure.length > 0 && <span className="block">{h.subsector_exposure.join(', ')}</span>}
        </div>
        <p className="flex flex-wrap gap-x-5 gap-y-2">
          <button type="button" onClick={onAdd} className={textLink}>{t(owned ? 'portfolioBuilderAddToPosition' : 'portfolioBuilderAddToPortfolio')}</button>
          <Link href={slugToAssetPath(h.ticker)} className={textLink}>{t('pbNextStockPage', { name: h.company })}</Link>
        </p>
      </div>
    </details>
  );
}

function Points({ title, points, seen }: { title: string; points: string[]; seen: Set<string> }) {
  if (!points?.length) return null;
  return (
    <section>
      <h2 className={sectionTitle}>{title}</h2>
      <ul className="border-t border-border">
        {points.map((p) => <li key={p} className="border-b border-border py-3.5 text-pretty text-[15px] leading-[1.55] text-(--body) sm:text-base">{glossaryText(p, seen)}</li>)}
      </ul>
    </section>
  );
}

function Risks({ portfolio, seen }: { portfolio: Portfolio; seen: Set<string> }) {
  const { t } = useTranslation('tools');
  return (
    <ul className="max-w-[70ch] space-y-6">
      {portfolio.key_risks.map((r) => (
        <li key={r.title}>
          <h3 className="text-base font-medium">{r.title}</h3>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            {t('pbNextRiskLevel', { level: t(LEVEL_KEY[r.severity]) })}
            {r.affected_holdings.length > 0 && <>{' '}{t('pbNextRiskHits', { tickers: r.affected_holdings.join(', ') })}</>}
          </p>
          <p className="mt-1.5 text-pretty text-[15px] leading-[1.6] text-(--body)">{glossaryText(r.description, seen)}</p>
        </li>
      ))}
    </ul>
  );
}
