'use client';

/**
 * Renderers for each DeepDiveReport block type. Data-driven: BlockRenderer
 * switches on block.type. Visual language matches the rest of BullPen
 * (Card surfaces, tabular-nums, emerald/amber/red signal colors).
 */

import { type ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from 'next-themes';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, LabelList,
} from 'recharts';
import { WarningIcon } from '@/components/icons/warning';
import { BullishIcon } from '@/components/icons/bullish';
import { BearishIcon } from '@/components/icons/bearish';
import { PriceDownIcon } from '@/components/icons/price-down';
import { PriceUpIcon } from '@/components/icons/price-up';
import { PriceFlatIcon } from '@/components/icons/price-flat';
import { CheckIcon } from '@/components/icons/check';
import { CloseIcon } from '@/components/icons/close';
import { SuccessIcon } from '@/components/icons/success';
import { cn } from '@/lib/utils';
import { tierBadgeClass, tierTextClass, type Tier } from '@/lib/ui/severity-tiers';
import { RangeBar } from '@/components/viz/RangeBar';
import { glossaryText } from '@/components/ui/GlossaryText';
import { splitTickers, useKnownTickers } from '@/components/company/TickerText';
import { ClampedText } from '@/components/ui/ClampedText';
import type { Block, BullBearPoint } from '@/lib/ai/deep-dive/schema';

/** Trailing muted citation, e.g. "(10-Q Q3 2026)". Skips rendering when absent. */
function Source({ source }: { source?: string }) {
  if (!source) return null;
  // Wraps like prose: nowrap let multi-source citations ("NVIDIA Q2 FY27 press
  // release; Barchart analysis; ...") run up to 80px past a phone-width row,
  // where the report card's overflow-hidden cut them off.
  return <span className="ml-1.5 text-[10px] text-muted-foreground">({source})</span>;
}

// ─── Shared helpers ───────────────────────────────────────────────────────────

type Tone = 'positive' | 'negative' | 'neutral' | undefined;

function toneText(tone: Tone): string {
  if (tone === 'positive') return 'text-emerald-500';
  if (tone === 'negative') return 'text-red-500';
  return 'text-foreground';
}
function toneBadge(tone: Tone): string {
  if (tone === 'positive') return 'bg-emerald-500/10 text-emerald-500';
  if (tone === 'negative') return 'bg-red-500/10 text-red-500';
  return 'bg-muted text-muted-foreground';
}

/** Deep Dive's `severity` (low/medium/high) onto the shared status/severity
 *  tier system — matches Risk Analysis's own severity badges exactly,
 *  rather than the block system's previous ad hoc red/amber/muted set. */
function severityTier(severity: 'low' | 'medium' | 'high'): Tier {
  if (severity === 'high') return 'risk';
  if (severity === 'medium') return 'caution';
  return 'info';
}

const SEVERITY_KEY = { low: 'deepDiveSeverityLow', medium: 'deepDiveSeverityMedium', high: 'deepDiveSeverityHigh' } as const;

/**
 * Glossary tooltips plus a company hover card on every `$TICKER`: the
 * report names rivals and suppliers ("vs AWS"), and the reader can see who
 * they are without leaving it.
 */
function richText(text: string, seen: Set<string>, known: Set<string> | null): React.ReactNode {
  return splitTickers(text, known, (part, key) => <span key={key}>{glossaryText(part, seen)}</span>);
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return (
    <h3 className="mb-3 text-sm font-semibold text-foreground">
      {children}
    </h3>
  );
}

// The new look draws every bar in one ink through --dd-bar: the labels carry the difference, not a rainbow.
const BAR = 'var(--dd-bar, #3b82f6)';
const SEGMENT_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#6b7280'];

// ─── kpi_grid ───────────────────────────────────────────────────────────────

// The value is a level (revenue, capital spending), not a gain or loss, so it
// stays neutral. It used to wear the tone color, which painted $127.6B of
// revenue emerald and $51.4B of capital spending red as if those were moves.
// The tone is the model's good-news/bad-news call, so it is said in words.
function KpiGrid({ block }: { block: Extract<Block, { type: 'kpi_grid' }> }) {
  const { t } = useTranslation('tools');
  const seen = new Set<string>();
  return (
    <section>
      <SectionTitle>{block.title}</SectionTitle>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {block.items.map((item, i) => (
          <div key={i} className="flex flex-col rounded-xl border border-border/60 bg-muted/20 p-3">
            <p className="text-xs text-muted-foreground leading-snug">
              {glossaryText(item.label, seen)}
            </p>
            <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums leading-none text-foreground">
              {item.value}
            </p>
            {item.sublabel && (
              <p className="mt-1.5 text-xs text-muted-foreground leading-snug">
                {glossaryText(item.sublabel, seen)}
              </p>
            )}
            {(item.tone === 'positive' || item.tone === 'negative') && (
              <p className={cn('mt-auto flex items-center gap-1 pt-2 text-xs font-medium', toneText(item.tone))}>
                {item.tone === 'positive'
                  ? <SuccessIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  : <WarningIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                {t(item.tone === 'positive' ? 'deepDiveToneGood' : 'deepDiveToneConcern')}
              </p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

// ─── bar_chart ────────────────────────────────────────────────────────────────

function BarChartBlock({ block }: { block: Extract<Block, { type: 'bar_chart' }> }) {
  const { t } = useTranslation('tools');
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const axis = isDark ? '#52525b' : '#a1a1aa';
  const unit = block.unit ?? '';

  const fmt = (v: number) => {
    const s = Math.abs(v) >= 1000 ? v.toLocaleString('en-US', { maximumFractionDigits: 0 }) : String(v);
    return unit.startsWith('$') ? `$${s}${unit.slice(1)}` : `${s}${unit}`;
  };

  return (
    <section>
      <SectionTitle>{block.title}</SectionTitle>
      <div className="flex items-center gap-4 mb-2 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: BAR }} aria-hidden /> {t('deepDiveChartActual')}</span>
        {block.series.some((s) => s.projected) && (
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm opacity-40" style={{ background: BAR }} aria-hidden /> {t('deepDiveChartProjected')}</span>
        )}
      </div>
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={block.series} margin={{ top: 18, right: 4, bottom: 0, left: 4 }}>
          <XAxis dataKey="label" tick={{ fill: axis, fontSize: 11 }} axisLine={false} tickLine={false} dy={4} />
          <YAxis hide domain={[0, 'auto']} />
          <Tooltip
            cursor={{ fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)' }}
            contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--card)' }}
            formatter={(v) => [fmt(Number(v)), ''] as [string, string]}
            labelStyle={{ color: 'var(--muted-foreground)' }}
            isAnimationActive={false}
          />
          <Bar dataKey="value" radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {block.series.map((s, i) => (
              <Cell key={i} fill={BAR} fillOpacity={s.projected ? 0.4 : 1} />
            ))}
            <LabelList dataKey="value" position="top" formatter={(v) => fmt(Number(v))} style={{ fill: axis, fontSize: 10 }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </section>
  );
}

// ─── segment_bars ───────────────────────────────────────────────────────────

function SegmentBars({ block }: { block: Extract<Block, { type: 'segment_bars' }> }) {
  const max = Math.max(...block.items.map((i) => i.pct), 1);
  return (
    <section>
      <SectionTitle>{block.title}</SectionTitle>
      <div className="space-y-2.5">
        {block.items.map((item, i) => (
          <div key={i} className="flex items-center gap-3">
            <span className="text-xs leading-tight text-foreground w-28 shrink-0 break-words">{item.label}</span>
            <div className="flex-1 h-2.5 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${(item.pct / max) * 100}%`, background: `var(--dd-bar, ${SEGMENT_COLORS[i % SEGMENT_COLORS.length]})` }}
              />
            </div>
            <span className="text-xs font-semibold tabular-nums text-foreground w-12 text-right shrink-0">
              {Math.round(item.pct)}%
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

// ─── kv_table ─────────────────────────────────────────────────────────────────

function KvTable({ block }: { block: Extract<Block, { type: 'kv_table' }> }) {
  const seen = new Set<string>();
  return (
    <section>
      <SectionTitle>{block.title}</SectionTitle>
      <div className="divide-y divide-border/40">
        {block.rows.map((row, i) => (
          <div key={i} className="flex items-center justify-between gap-3 py-2.5">
            <span className="min-w-0 text-sm text-muted-foreground">{glossaryText(row.label, seen)}</span>
            {/* Shrinkable and wrapping, not shrink-0: the model writes badges
                like 'Demand "much higher" per Jensen Huang', which pushed this
                group up to 188px past a phone-width card and got cut off. */}
            <span className="flex min-w-0 flex-wrap items-center justify-end gap-x-2 gap-y-1 text-right">
              <span className="text-sm font-medium tabular-nums text-foreground">{row.value}</span>
              {row.badge && (
                <span className={cn('text-[11px] font-bold px-1.5 py-0.5 rounded leading-tight', toneBadge(row.badge.tone))}>
                  {row.badge.text}
                </span>
              )}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

// ─── price_targets ────────────────────────────────────────────────────────────

/** "$325.99" -> 325.99. Null when there's no number to read. */
function parseTargetValue(v: string): number | null {
  const n = Number(v.replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function PriceTargets({
  block,
  currentPrice,
}: {
  block: Extract<Block, { type: 'price_targets' }>;
  /** Today's real price. Prefer it over the model's own snapshot. */
  currentPrice?: number | null;
}) {
  // block.currentPrice is whatever the price was when the report was written,
  // and the report outlives that by design. Checked live: a report a few hours
  // old carried 228.07 for a stock trading at 218, so the range bar drew its
  // "you are here" marker 4.5% off while the top of the same page showed the
  // real number. The stored value is the fallback, not the source.
  const { t } = useTranslation('tools');
  const livePrice = currentPrice ?? block.currentPrice;
  const hasRange = block.low != null && block.high != null && block.high > block.low;
  const anchor = livePrice ?? block.mean ?? (hasRange ? (block.low! + block.high!) / 2 : undefined);

  // The range bar already draws low, high and mean, and the model tends to
  // repeat those same three as named rows ("Bear case (low) $180", "Consensus
  // $325.99"), so the reader met each number twice in a row. Drop only the
  // rows that restate a number the bar is already showing; the per-firm
  // targets around them are real information the bar can't convey and stay.
  const barValues = hasRange
    ? [block.low, block.high, block.mean].filter((v): v is number => v != null)
    : [];
  const items = barValues.length
    ? block.items.filter((item) => {
        const value = parseTargetValue(item.value);
        return value == null || !barValues.some((bv) => Math.abs(bv - value) < 0.01);
      })
    : block.items;
  // Wide analyst disagreement is a signal worth flagging on its own, not just
  // a table row — computed client-side (more reliable than trusting the
  // model to self-assess "is this a wide spread").
  const spreadPct = hasRange && anchor ? (block.high! - block.low!) / anchor : 0;
  const wideDisagreement = spreadPct > 0.4;

  return (
    <section>
      <SectionTitle>{block.title ?? t('deepDiveBlockPriceTargets')}</SectionTitle>
      {/* block.current is the model's own formatted string and goes stale the
          same way block.currentPrice does. The range bar's marker carries the
          live price now, and the verdict bar at the top of the report states
          it outright, so a third stale copy of it here earns nothing. */}
      {hasRange && (
        <div className="mb-3">
          <RangeBar
            low={block.low!}
            high={block.high!}
            current={livePrice ?? undefined}
            srLabel={livePrice
              ? t('deepDiveTargetRangeSrCurrent', { low: block.low, high: block.high, price: livePrice.toFixed(2) })
              : t('deepDiveTargetRangeSr', { low: block.low, high: block.high })}
          />
          {wideDisagreement && (
            <p className="mt-2 flex items-start gap-1.5 text-[11px] text-amber-600 dark:text-amber-400">
              <WarningIcon className="h-3 w-3 mt-0.5 shrink-0" />
              {t('deepDiveAnalystsDisagree')}
            </p>
          )}
        </div>
      )}
      <div className="divide-y divide-border/40">
        {items.map((item, i) => (
          <div key={i} className="flex items-center justify-between gap-3 py-2">
            <span className="text-sm text-muted-foreground">{item.source}</span>
            <span className={cn('text-sm font-semibold tabular-nums', toneText(item.tone))}>{item.value}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

// ─── metric_table ─────────────────────────────────────────────────────────────

function MetricTable({ block }: { block: Extract<Block, { type: 'metric_table' }> }) {
  const seen = new Set<string>();
  const known = useKnownTickers();
  return (
    <section>
      <SectionTitle>{block.title}</SectionTitle>
      <div className="divide-y divide-border/40">
        {block.rows.map((row, i) => (
          // Note on its own full-width line: sharing the row with label and
          // value, it was truncated with no way to read the rest, and squeezed
          // values like "85/100 (A, Strong)" onto two lines.
          <div key={i} className="py-2.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm text-muted-foreground">{glossaryText(row.label, seen)}</span>
              <span className="text-sm font-medium tabular-nums text-foreground text-right">{row.value}</span>
            </div>
            {row.note && (
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {richText(row.note, seen, known)}
                <Source source={row.source} />
              </p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

// ─── bull_bear ──────────────────────────────────────────────────────────────

function BulletItem({
  point, seen, icon: Icon, iconColor,
}: {
  point: BullBearPoint;
  seen: Set<string>;
  icon: ComponentType<{ className?: string }>;
  iconColor: string;
}) {
  const known = useKnownTickers();
  const text = typeof point === 'string' ? point : point.text;
  const source = typeof point === 'string' ? undefined : point.source;

  // The measure-don't-guess clamp logic that used to live here is now
  // components/ui/ClampedText.tsx, shared with the risk heroes and the AI
  // cards. Its Show more/less is also translated now, which this wasn't.
  return (
    <li className="flex gap-2 text-sm text-foreground/90">
      <Icon className={cn('h-3.5 w-3.5 mt-0.5 shrink-0', iconColor)} />
      <ClampedText lines={2}>
        {richText(text, seen, known)}
        <Source source={source} />
      </ClampedText>
    </li>
  );
}

function BullBear({ block }: { block: Extract<Block, { type: 'bull_bear' }> }) {
  // One Set shared across both columns — a term explained once in the bull
  // case doesn't need a second tooltip if it recurs in the bear case.
  const { t } = useTranslation('tools');
  const seen = new Set<string>();
  return (
    <section>
      <SectionTitle>{block.title ?? t('deepDiveBlockBullBear')}</SectionTitle>
      <div className="grid sm:grid-cols-2 gap-3">
        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.04] p-4">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-500 mb-2">
            <BullishIcon className="h-3.5 w-3.5" aria-hidden /> {t('deepDiveBullCase')}
          </p>
          <ul className="space-y-1.5">
            {block.bull.map((point, i) => (
              <BulletItem key={i} point={point} seen={seen} icon={CheckIcon} iconColor="text-emerald-500" />
            ))}
          </ul>
        </div>
        <div className="rounded-xl border border-red-500/20 bg-red-500/[0.04] p-4">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-red-500 mb-2">
            <BearishIcon className="h-3.5 w-3.5" aria-hidden /> {t('deepDiveBearCase')}
          </p>
          <ul className="space-y-1.5">
            {block.bear.map((point, i) => (
              <BulletItem key={i} point={point} seen={seen} icon={CloseIcon} iconColor="text-red-500" />
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

// ─── catalysts ────────────────────────────────────────────────────────────────

function Catalysts({ block }: { block: Extract<Block, { type: 'catalysts' }> }) {
  const known = useKnownTickers();
  const { t } = useTranslation('tools');
  const seen = new Set<string>();
  return (
    <section>
      <SectionTitle>{block.title ?? t('deepDiveBlockCatalysts')}</SectionTitle>
      <div className="space-y-2.5">
        {block.items.map((item, i) => {
          const Icon = item.direction === 'down' ? PriceDownIcon : item.direction === 'up' ? PriceUpIcon : PriceFlatIcon;
          const color = item.direction === 'down' ? 'text-red-500' : item.direction === 'up' ? 'text-emerald-500' : 'text-muted-foreground';
          return (
            <div key={i} className="flex gap-3">
              <Icon className={cn('h-4 w-4 mt-0.5 shrink-0', color)} />
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">
                  {richText(item.title, seen, known)}
                  {item.timeframe && <span className="ml-2 text-[11px] text-muted-foreground font-normal">{item.timeframe}</span>}
                </p>
                {item.detail && (
                  <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                    {richText(item.detail, seen, known)}
                    <Source source={item.source} />
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ─── risks ────────────────────────────────────────────────────────────────────

function Risks({ block }: { block: Extract<Block, { type: 'risks' }> }) {
  const known = useKnownTickers();
  const { t } = useTranslation('tools');
  const seen = new Set<string>();
  return (
    <section>
      <SectionTitle>{block.title ?? t('deepDiveBlockRisks')}</SectionTitle>
      <div className="space-y-2.5">
        {block.items.map((item, i) => (
          <div key={i} className="flex gap-3">
            <WarningIcon className={cn('h-4 w-4 mt-0.5 shrink-0', item.severity ? tierTextClass(severityTier(item.severity)) : 'text-amber-500')} />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                {glossaryText(item.title, seen)}
                {item.severity && (
                  <span className={cn('shrink-0 rounded-full border px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide', tierBadgeClass(severityTier(item.severity)))}>
                    {t(SEVERITY_KEY[item.severity])}
                  </span>
                )}
              </p>
              {item.detail && (
                <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                  {richText(item.detail, seen, known)}
                  <Source source={item.source} />
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

// ─── prose (minimal, safe markdown) ────────────────────────────────────────────

function renderInline(text: string, seen: Set<string>, known: Set<string> | null): React.ReactNode[] {
  // Split on **bold** — bold segments render as-is (unchanged), plain
  // segments get the jargon-tooltip sweep. No HTML injection either way.
  return text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((part, i) =>
    part.startsWith('**') && part.endsWith('**')
      ? <strong key={i} className="font-semibold text-foreground">{part.slice(2, -2)}</strong>
      : <span key={i}>{richText(part, seen, known)}</span>
  );
}

function Prose({ block }: { block: Extract<Block, { type: 'prose' }> }) {
  const lines = block.markdown.split('\n').map((l) => l.trim()).filter(Boolean);
  const { t } = useTranslation('tools');
  const seen = new Set<string>();
  const known = useKnownTickers();
  return (
    <section>
      <SectionTitle>{block.title ?? t('deepDiveBlockBottomLine')}</SectionTitle>
      <div className="space-y-2 text-sm text-foreground/90 leading-relaxed">
        {lines.map((line, i) =>
          line.startsWith('- ') || line.startsWith('• ') ? (
            <div key={i} className="flex gap-2">
              <span className="text-muted-foreground mt-0.5">•</span>
              <span>{renderInline(line.replace(/^[-•]\s+/, ''), seen, known)}</span>
            </div>
          ) : (
            <p key={i}>{renderInline(line, seen, known)}</p>
          )
        )}
      </div>
    </section>
  );
}

// ─── Dispatcher ───────────────────────────────────────────────────────────────

export function BlockRenderer({
  block,
  currentPrice,
}: {
  block: Block;
  /** Today's price, resolved once per report. Only price_targets uses it. */
  currentPrice?: number | null;
}) {
  switch (block.type) {
    case 'kpi_grid':      return <KpiGrid block={block} />;
    case 'bar_chart':     return <BarChartBlock block={block} />;
    case 'segment_bars':  return <SegmentBars block={block} />;
    case 'kv_table':      return <KvTable block={block} />;
    case 'price_targets': return <PriceTargets block={block} currentPrice={currentPrice} />;
    case 'metric_table':  return <MetricTable block={block} />;
    case 'bull_bear':     return <BullBear block={block} />;
    case 'catalysts':     return <Catalysts block={block} />;
    case 'risks':         return <Risks block={block} />;
    case 'prose':         return <Prose block={block} />;
    default:              return null;
  }
}
