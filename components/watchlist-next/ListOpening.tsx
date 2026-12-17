'use client';

import { useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { AiPaywallDialog } from '@/components/billing/AiPaywallDialog';
import { useInlineWhy } from '@/components/dashboard/MoverRow';
import { RollingPercent } from '@/components/holdings-next/Headline';
import { Cell } from '@/components/holdings-next/Ledger';
import { Info, textLink } from '@/components/holdings-next/UpCard';
import { signedPct } from '@/components/holdings-next/format';
import { ClampedText } from '@/components/ui/ClampedText';
import { Skeleton } from '@/components/ui/skeleton';
import type { HomeMover } from '@/hooks/use-home-portfolio';
import { useWhyTodayGate } from '@/hooks/use-why-today-gate';
import { WHY_TODAY_MIN_MOVE, whyBullets } from '@/lib/ai/why-today-shared';
import { trackEvent } from '@/lib/analytics/track';
import { direction, lightStrength } from '@/lib/holdings/day-move';
import type { ListScore, TodaySummary } from '@/lib/watchlist/scorecard';
import { cn } from '@/lib/utils';

export type When = 'today' | 'open' | 'last';
export type Quote = { price: number; change: number; changePercent: number };

const usd = (v: number) => v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: v >= 100 ? 0 : 2 });
const pct = (v: number) => `${Math.abs(v).toFixed(1)}%`;

/** "This list is up ▲ 0.74% today." Every stock counts the same: nobody bought these, so there is no money to weigh by. */
export function ListHeadline({ today, when, calm, isLoading, count }: { today: TodaySummary | null; when: When; calm: boolean; isLoading: boolean; count: number }) {
  const { t } = useTranslation('watchlist');
  if (isLoading || !today) {
    return (
      <section className="pb-7 pt-4 sm:pb-9 sm:pt-10" aria-busy>
        <div className="hn-headline"><Skeleton className="max-w-[300px] rounded-lg sm:max-w-[10em]">&nbsp;<br className="sm:hidden" />&nbsp;</Skeleton></div>
        <p className="mt-4 text-sm text-(--body) sm:text-base">{t('wlNextLoading')}</p>
      </section>
    );
  }
  const dir = direction(today.avg);
  const strength = lightStrength(today.avg);
  const [before, after] = t(`wlNextHeadline_${when}_${dir}`, { pct: '|' }).split('|');
  return (
    <section className={cn('pb-7 pt-4 sm:pb-9 sm:pt-10', calm && 'hn-still')}>
      <p className="hn-headline max-w-[880px] text-balance">
        {before}
        <span className="relative inline-block whitespace-nowrap">
          {strength > 0 && <span aria-hidden className={cn('hn-light', dir === 'down' && 'hn-light-down')} style={{ '--m': strength } as CSSProperties} />}
          <RollingPercent pct={today.avg} digits={2} />
        </span>
        {after}
      </p>
      <p className="mt-4 max-w-[70ch] text-pretty text-sm leading-[1.55] text-(--body) sm:text-base">
        {t(when === 'last' ? 'wlNextSubLast' : 'wlNextSub', { up: today.up, count })}
      </p>
    </section>
  );
}

export type Named = { symbol: string; name: string; logoUrl: string | null };

/**
 * The list's three biggest moves with their Why Today, as the old movers card
 * picked them: from the page's one batch of quotes, never live ticks, so the
 * set doesn't reshuffle. Bull's note and the tiles share this one request.
 */
export function useListWhy(items: Named[], seed: Record<string, Quote> | undefined) {
  const picked: HomeMover[] = !seed ? [] : items
    .flatMap((i) => {
      const q = seed[i.symbol];
      return q && Math.abs(q.changePercent) >= WHY_TODAY_MIN_MOVE
        ? [{ symbol: i.symbol, name: i.name, logoUrl: i.logoUrl, held: false, price: q.price, change: q.change, changePercent: q.changePercent }]
        : [];
    })
    .sort((a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent))
    .slice(0, 3);
  return { picked, whyFor: useInlineWhy(picked) };
}

interface NoteProps {
  listName: string;
  items: Named[];
  quotes: Record<string, Quote | null | undefined>;
  /** The page's one batch of quotes. Who gets explained is picked from these, never live ticks, so it doesn't reshuffle. */
  seed: Record<string, Quote> | undefined;
  buyBelow: (symbol: string) => number | null;
  /** Picks since added that are ahead of the S&P 500 over the same days, out of those counted. */
  beating: { ahead: number; counted: number } | null;
  calm: boolean;
}

/**
 * "Bull noticed": Why Today for the list's biggest moves (the shared cache
 * behind Home's movers, never generated here unasked), then facts worked out
 * from the numbers on the page.
 */
export function ListBullNote({ listName, items, quotes, seed, buyBelow, beating, calm }: NoteProps) {
  const { t } = useTranslation('watchlist');
  const { open } = useAIPanel();
  const { requestWhyToday, paywallOpen, setPaywallOpen, paywallQuota } = useWhyTodayGate();
  const nameOf = (s: string) => items.find((i) => i.symbol === s)?.name ?? s;

  const { picked, whyFor } = useListWhy(items, seed);

  const notes: { text: string; why?: string }[] = [];
  for (const m of picked) {
    const w = whyFor(m.symbol);
    if (w && w !== 'loading' && w.status === 'ready') notes.push({ text: whyBullets(w.text).join(' '), why: m.symbol });
  }
  const moves = items.flatMap((i) => (quotes[i.symbol] ? [{ s: i.symbol, p: quotes[i.symbol]!.changePercent }] : [])).sort((a, b) => b.p - a.p);
  const best = moves[0];
  const worst = moves.at(-1);
  if (best && worst && best.p > 0.05 && worst.p < -0.05 && moves.length > 1) {
    notes.push({ text: t('wlNextNoteBestWorst', { best: nameOf(best.s), up: pct(best.p), worst: nameOf(worst.s), down: pct(worst.p) }) });
  } else if (best && Math.abs(best.p) > 0.05) {
    const big = Math.abs(best.p) >= Math.abs(worst?.p ?? 0) ? best : worst!;
    notes.push({ text: t(big.p > 0 ? 'wlNextNoteMostUp' : 'wlNextNoteMostDown', { name: nameOf(big.s), pct: pct(big.p) }) });
  }
  for (const i of items) {
    const buy = buyBelow(i.symbol);
    const price = quotes[i.symbol]?.price;
    if (!buy || !price) continue;
    const gap = (price / buy - 1) * 100;
    if (gap <= 0) notes.push({ text: t('wlNextNoteUnderBuy', { name: nameOf(i.symbol), price: usd(price), buy: usd(buy) }) });
    else if (gap <= 5) notes.push({ text: t('wlNextNoteNearBuy', { name: nameOf(i.symbol), pct: pct(gap), buy: usd(buy) }) });
  }
  if (beating && beating.counted >= 2) notes.push({ text: t('wlNextNoteBeating', { count: beating.ahead, total: beating.counted }) });

  const [i, setI] = useState(0);
  const top = picked[0];
  const topWhy = top ? whyFor(top.symbol) : null;
  const canAskWhy = top && !(topWhy && topWhy !== 'loading' && topWhy.status === 'ready');
  if (notes.length === 0 && !top) return null;
  const note = notes.length ? notes[i % notes.length] : null;
  const tickers = items.map((x) => x.symbol).slice(0, 15).join(', ');

  return (
    <section aria-labelledby="wl-bull-note" key={i} className={cn('flex max-w-[820px] items-start gap-3.5 pb-8 sm:pb-10', calm && i === 0 && 'hn-still')}>
      <span className="hn-badge" aria-hidden>
        <svg viewBox="0 0 16 16" className="h-[13px] w-[13px]" fill="currentColor">
          <path d="M8 1.5l1.6 4.2 4.4 1.3-4.4 1.3L8 12.5 6.4 8.3 2 7l4.4-1.3z" />
          <path d="M13 11l.6 1.5 1.4.5-1.4.5L13 15l-.6-1.5L11 13l1.4-.5z" opacity=".7" />
        </svg>
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="wl-bull-note" className="mt-1.5 text-xs font-medium text-muted-foreground">
          {t('wlNextBullNoticed')}
          {note?.why && <> <span aria-hidden>·</span> {t('wlNextBullWhy', { name: nameOf(note.why) })}</>}
        </h2>
        {note?.why ? (
          <ClampedText lines={4} className="mt-1.5" textClassName="text-pretty font-(family-name:--font-display) text-[17px] leading-[1.45] text-foreground sm:text-xl sm:leading-[1.45]">
            {note.text}
          </ClampedText>
        ) : note ? (
          <p className="mt-1.5 text-pretty font-(family-name:--font-display) text-[17px] leading-[1.45] tracking-[-0.01em] text-foreground sm:text-xl sm:leading-[1.45]">
            <span className="sr-only" aria-live="polite">{note.text}</span>
            {note.text.split(' ').map((w, n) => (
              <span key={n} aria-hidden className="hn-word" style={{ '--delay': `${700 + n * 45}ms` } as CSSProperties}>{w} </span>
            ))}
          </p>
        ) : (
          <p className="mt-1.5 font-(family-name:--font-display) text-[17px] leading-[1.45] text-foreground sm:text-xl">
            {t(top!.changePercent > 0 ? 'wlNextNoteMostUp' : 'wlNextNoteMostDown', { name: top!.name, pct: pct(top!.changePercent) })}
          </p>
        )}
        <div className="hn-after mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:gap-y-5" style={{ '--delay': '1200ms' } as CSSProperties}>
          {canAskWhy && (
            <button
              type="button"
              onClick={() => {
                trackEvent('watchlist_why_clicked', { ticker: top.symbol, from: 'note' });
                requestWhyToday({ ticker: top.symbol, price: top.price, change: top.change, changePct: top.changePercent });
              }}
              className={textLink}
            >
              {t('wlNextWhyMoved', { ticker: top.symbol })}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              trackEvent('watchlist_bull_chip', { chip: 'list_read', from: 'note' });
              open({ query: t('moversAskListQuery', { name: listName, tickers }) });
            }}
            className={textLink}
          >
            {t('moversAskList')}
          </button>
          {notes.length > 1 && (
            <>
              <button type="button" onClick={() => setI((i + 1) % notes.length)} className={textLink}>{t('wlNextAnother')}</button>
              <span className="text-xs tabular-nums text-muted-foreground">{t('wlNextCount', { n: (i % notes.length) + 1, total: notes.length })}</span>
            </>
          )}
        </div>
      </div>
      <AiPaywallDialog open={paywallOpen} onOpenChange={setPaywallOpen} featureName="Why Today" preview="Why Today" quota={paywallQuota} />
    </section>
  );
}

const GRADES = ['A', 'B', 'C', 'D', 'F'];

/** Today, since added, the S&P 500 over the same days, and the health grades (which filter the list). */
export function ListLedger({ today, when, score, scoreLoading, allNew, grades, gradeFilter, onGrade, isLoading }: {
  today: TodaySummary | null;
  when: When;
  score: ListScore | null;
  scoreLoading: boolean;
  /** Every pick was added today: nothing to measure until the close. */
  allNew: boolean;
  grades: string[];
  gradeFilter: string | null;
  onGrade: (grade: string | null) => void;
  isLoading: boolean;
}) {
  const { t } = useTranslation('watchlist');
  const counts = GRADES.map((g) => [g, grades.filter((x) => x === g).length] as const).filter(([, n]) => n > 0);
  const gap = score ? score.pct - score.benchPct : 0;
  const gapDir = direction(gap, 1);
  const pending = scoreLoading || isLoading;

  return (
    <dl className="grid grid-cols-2 border-y border-border lg:grid-cols-4">
      <Cell
        label={t(when === 'last' ? 'wlNextLedgerLast' : 'wlNextLedgerToday')}
        tip={t('wlNextLedgerTodayTip')}
        value={signedPct(today?.avg ?? 0)}
        dir={direction(today?.avg ?? 0)}
        isLoading={isLoading || !today}
      >
        {today && t('wlNextUpDown', { up: today.up, down: today.down })}
      </Cell>
      <Cell
        label={t('scorecardSinceAdded')}
        tip={t('scorecardExplain')}
        value={score ? signedPct(score.pct) : '-'}
        dir={score ? direction(score.pct) : 'flat'}
        isLoading={pending}
      >
        {score ? t('wlNextSameAmount') : allNew ? t('scorecardStartsTomorrow') : t('scorecardUnavailable')}
      </Cell>
      <Cell
        label={t('wlNextLedgerBench')}
        tip={t('wlNextLedgerBenchTip')}
        value={score ? signedPct(score.benchPct) : '-'}
        dir={score ? direction(score.benchPct) : 'flat'}
        isLoading={pending}
      >
        {score && (gapDir === 'flat'
          ? t('scorecardLevel')
          : <span className={cn(gapDir === 'up' ? 'text-(--gain-text)' : 'text-(--loss-text)')}>{t(gapDir === 'up' ? 'wlNextAhead' : 'wlNextBehind', { points: Math.abs(gap).toFixed(1) })}</span>)}
        {score && score.removed > 0 && <span className="block">{t('scorecardIncludesRemoved', { count: score.removed })}</span>}
      </Cell>
      <div className="hn-cell">
        <dt className="flex h-7 items-center gap-1.5 text-xs text-muted-foreground">
          {t('scorecardHealth')}
          <Info label={t('scorecardHealth')}>{t('wlNextHealthTip')}</Info>
        </dt>
        <dd>
          {isLoading ? (
            <div className="mt-1 hn-figure"><Skeleton className="w-28">&nbsp;</Skeleton></div>
          ) : counts.length === 0 ? (
            <span className="mt-1 block text-xs text-muted-foreground">{t('wlNextNoGrades')}</span>
          ) : (
            <>
              <div className="-ml-1.5 mt-0.5 flex flex-wrap gap-0.5">
                {counts.map(([g, n]) => (
                  <button
                    key={g}
                    type="button"
                    aria-pressed={gradeFilter === g}
                    aria-label={t('scorecardGradeFilterAriaLabel', { count: n, grade: g })}
                    onClick={() => onGrade(gradeFilter === g ? null : g)}
                    className={cn(
                      'hn-hit flex h-9 items-baseline gap-1 rounded-lg px-1.5 transition-colors',
                      gradeFilter === g ? 'bg-secondary text-foreground' : 'text-foreground hover:bg-secondary/60',
                    )}
                  >
                    <span className="font-(family-name:--font-display) text-xl font-medium sm:text-2xl">{g}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">{n}</span>
                  </button>
                ))}
              </div>
              <span className="mt-1 block text-xs text-muted-foreground">{t('scorecardHealthHint')}</span>
            </>
          )}
        </dd>
      </div>
    </dl>
  );
}
