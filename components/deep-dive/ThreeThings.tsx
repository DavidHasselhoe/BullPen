'use client';

/**
 * Layer 2 of the Deep Dive report: the three things a reader must know, as
 * three compact cards between the verdict and everything else.
 *
 * Reads verdict.threeThings, which the model authors as one short sentence per
 * card. This replaces the old hero strip that rendered risks[0] and
 * catalysts[0] verbatim, repeating word for word what the full risks and
 * catalysts blocks said further down the same page.
 *
 * Reports generated before verdict.threeThings existed fall back to that older
 * strip rather than to an invented growth card. There is no honest way to
 * derive a growth sentence from an old report's blocks, and the fallback is
 * exactly today's behavior, so nothing regresses while old reports age out
 * through normal regeneration.
 *
 * The word caps in the prompt are guidance the model does not always honor
 * (one field came back 4 words over on the first live run), so these cards are
 * built to look right anywhere from about 10 to about 40 words. Nothing is
 * clamped or truncated: a card grows and the row grows with it.
 */

import { useTranslation } from 'react-i18next';
import { PriceUpIcon } from '@/components/icons/price-up';
import type { IconComponent } from '@/components/icons/create-icon';
import { WarningIcon } from '@/components/icons/warning';
import { EyeIcon } from '@/components/icons/eye';
import { cn } from '@/lib/utils';
import { glossaryText } from '@/components/ui/GlossaryText';
import { splitTickers, useKnownTickers } from '@/components/company/TickerText';
import type { DeepDiveReport as Report } from '@/lib/ai/deep-dive/schema';

interface CardSpec {
  label: string;
  icon: IconComponent;
  /** Border + fill + icon color. Risk borrows the red the bull_bear block uses
   *  for the downside. Growth and "watch" stay neutral: the growth sentence is
   *  as often "growth slowed" as "growth sped up", and emerald under a slowdown
   *  reads as good news (GOOGL: "the core Search and ads business slowed"). */
  tint: string;
  iconColor: string;
}

const SPECS: Record<'growth' | 'risk' | 'watch', CardSpec> = {
  growth: {
    label: 'deepDiveThingGrowth',
    icon: PriceUpIcon,
    tint: 'border-border/60 bg-muted/25',
    iconColor: 'text-muted-foreground',
  },
  risk: {
    label: 'deepDiveThingRisk',
    icon: WarningIcon,
    tint: 'border-red-500/20 bg-red-500/[0.04]',
    iconColor: 'text-red-500',
  },
  watch: {
    label: 'deepDiveThingWatch',
    icon: EyeIcon,
    tint: 'border-border/60 bg-muted/25',
    iconColor: 'text-muted-foreground',
  },
};

function ThingCard({ kind, text, seen }: { kind: keyof typeof SPECS; text: string; seen: Set<string> }) {
  const { t } = useTranslation('tools');
  const spec = SPECS[kind];
  const Icon = spec.icon;
  return (
    <div className={cn('flex flex-col rounded-xl border p-3.5', spec.tint)}>
      <div className="mb-2 flex items-center gap-1.5">
        <Icon className={cn('h-3.5 w-3.5 shrink-0', spec.iconColor)} aria-hidden />
        <span className="text-xs font-semibold text-muted-foreground">
          {t(spec.label)}
        </span>
      </div>
      <p className="text-[13px] leading-relaxed text-foreground/90">{glossaryText(text, seen)}</p>
    </div>
  );
}

/** Pre-threeThings reports: the old two-row strip, unchanged. */
function LegacyHighlights({ report }: { report: Report }) {
  const { t } = useTranslation('tools');
  const known = useKnownTickers();
  const risksBlock = report.blocks.find((b) => b.type === 'risks');
  const catalystsBlock = report.blocks.find((b) => b.type === 'catalysts');
  const topRisk = risksBlock?.type === 'risks' ? risksBlock.items[0] : undefined;
  const topCatalyst = catalystsBlock?.type === 'catalysts' ? catalystsBlock.items[0] : undefined;
  if (!topRisk && !topCatalyst) return null;

  const seen = new Set<string>();
  return (
    <div className="space-y-3.5 border-t border-border/20 pt-4">
      {topRisk && (
        <div className="min-w-0">
          <div className="text-xs font-semibold text-muted-foreground">{t('deepDiveLegacyKeyRisk')}</div>
          <div className="mt-0.5 text-sm font-medium text-foreground">{glossaryText(topRisk.title, seen)}</div>
          {topRisk.detail && (
            <div className="text-[13px] text-muted-foreground">{splitTickers(topRisk.detail, known, (p, k) => <span key={k}>{glossaryText(p, seen)}</span>)}</div>
          )}
        </div>
      )}
      {topCatalyst && (
        <div className="min-w-0">
          <div className="text-xs font-semibold text-muted-foreground">{t('deepDiveLegacyCatalyst')}</div>
          <div className="mt-0.5 text-sm font-medium text-foreground">{splitTickers(topCatalyst.title, known, (p, k) => <span key={k}>{glossaryText(p, seen)}</span>)}</div>
          {topCatalyst.timeframe && (
            <div className="text-[13px] text-muted-foreground">{topCatalyst.timeframe}</div>
          )}
        </div>
      )}
    </div>
  );
}

export function ThreeThings({ report }: { report: Report }) {
  const { t } = useTranslation('tools');
  const three = report.verdict.threeThings;
  if (!three) return <LegacyHighlights report={report} />;

  // One shared set across all three cards, same as every block does: a term
  // explained on the growth card doesn't need a second tooltip on the risk one.
  const seen = new Set<string>();

  return (
    <section aria-label={t('deepDiveThreeThingsAria')}>
      <div className="grid gap-3 sm:grid-cols-3">
        <ThingCard kind="growth" text={three.growth} seen={seen} />
        <ThingCard kind="risk" text={three.risk} seen={seen} />
        <ThingCard kind="watch" text={three.watch} seen={seen} />
      </div>
    </section>
  );
}
