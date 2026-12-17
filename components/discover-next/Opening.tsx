'use client';

import Link from 'next/link';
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
import { useClock } from '@/hooks/use-clock';
import type { HomeMover } from '@/hooks/use-home-portfolio';
import type { LivePriceMap } from '@/hooks/use-live-prices';
import type { TradingSession } from '@/hooks/use-trading-session';
import { useWhyTodayGate } from '@/hooks/use-why-today-gate';
import { WHY_TODAY_MIN_MOVE, whyBullets } from '@/lib/ai/why-today-shared';
import { trackEvent } from '@/lib/analytics/track';
import { todayET } from '@/lib/dates/calendar-format';
import { fmtTradingDate } from '@/lib/dates/clock';
import type { IndexQuote, SectorPerformance } from '@/lib/discover/discover-config';
import { direction, lightStrength } from '@/lib/holdings/day-move';
import type { IndexMover } from '@/lib/market-data/index-movers';
import { displayCompanyName } from '@/lib/market-data/company-name';
import type { MarketMoodData } from '@/lib/market/mood';
import { cn } from '@/lib/utils';

/** now: the session is open. today: today's session has closed. last: the move is from an earlier session (weekend, pre-market). */
export type When = 'now' | 'today' | 'last';

/** One index's move as the page shows it: the live tick while the market is open, else the feed's quote. */
export function useIndexMoves(indices: IndexQuote[], live: LivePriceMap, session: TradingSession) {
  const clock = useClock();
  const pctOf = (q: IndexQuote) => {
    const tick = session === 'regular' ? live.get(q.symbol)?.changePercent : undefined;
    return tick != null && Number.isFinite(tick) ? tick : q.changePct;
  };
  const spy = indices.find((i) => i.symbol === 'SPY');
  const asOf = spy?.asOf ?? null;
  const today = todayET();
  const when: When = asOf && asOf < today ? 'last' : session === 'regular' ? 'now' : 'today';
  const day = asOf ? fmtTradingDate(new Date(`${asOf}T12:00:00Z`), { weekday: 'long' }, clock) : '';
  return { spy, spyPct: spy ? pctOf(spy) : null, pctOf, when, day, liveNow: session === 'regular' && live.has('SPY') };
}

/** "The market rose ▲ 3.30% today." The S&P 500, through SPY, is what people mean by "the market". */
export function MarketHeadline({ pct, when, day, indices, pctOf, sectors, liveNow, calm }: {
  pct: number | null;
  when: When;
  day: string;
  indices: IndexQuote[];
  pctOf: (q: IndexQuote) => number | null;
  sectors: SectorPerformance[];
  liveNow: boolean;
  calm: boolean;
}) {
  const { t } = useTranslation('discover');
  if (pct == null) {
    // The quote didn't load: say what the page is instead of a number we don't have.
    return (
      <section className="pb-7 pt-4 sm:pb-9 sm:pt-10">
        <h2 className="hn-headline max-w-[880px] text-balance">{t('discoverNextHeadlineNone')}</h2>
        <p className="mt-4 max-w-[70ch] text-pretty text-sm leading-[1.55] text-(--body) sm:text-base">{t('headerDescription')}</p>
      </section>
    );
  }
  const dir = direction(pct);
  const strength = lightStrength(pct);
  const [before, after] = t(`discoverNextHeadline_${when}_${dir}`, { pct: '|', day }).split('|');
  const moves = indices.map(pctOf).filter((p): p is number => p != null);
  const up = moves.filter((p) => direction(p) === 'up').length;
  const breadth = moves.length < 2 ? '' : up === moves.length ? t('discoverNextSubAllUp', { count: moves.length }) : up === 0 ? t('discoverNextSubAllDown', { count: moves.length }) : t('discoverNextSubSome', { up, count: moves.length });
  const fresh = liveNow ? t('discoverNextSubLive') : when === 'today' ? t('discoverNextSubTodayClose') : when === 'last' ? t('discoverNextSubLastClose', { day }) : '';
  const leader = sectors[0];

  return (
    <section className={cn('pb-7 pt-4 sm:pb-9 sm:pt-10', calm && 'hn-still')}>
      <h2 className="hn-headline max-w-[900px] text-balance">
        {before}
        <span className="relative inline-block whitespace-nowrap">
          {strength > 0 && <span aria-hidden className={cn('hn-light', dir === 'down' && 'hn-light-down')} style={{ '--m': strength } as CSSProperties} />}
          <RollingPercent pct={pct} digits={2} />
        </span>
        {after}
      </h2>
      <p className="mt-4 max-w-[70ch] text-pretty text-sm leading-[1.55] text-(--body) sm:text-base">
        {t('discoverNextSubSpy')} {breadth} {leader?.changePct != null && direction(leader.changePct) === 'up' && t(when === 'now' ? 'discoverNextSubLeaderNow' : 'discoverNextSubLeader', { sector: leader.label })} {fresh}{' '}
        <Link href="/discover/indexes/sp500" className={textLink}>{t('discoverNextInsideSp')}</Link>
      </p>
    </section>
  );
}

const listJoin = (names: string[], lang: string) => {
  try {
    return new Intl.ListFormat(lang, { type: 'conjunction' }).format(names);
  } catch {
    return names.join(', ');
  }
};

const asHomeMover = (m: IndexMover): HomeMover => ({
  symbol: m.symbol,
  name: displayCompanyName(m.name ?? m.symbol, m.symbol),
  logoUrl: m.logo_url,
  held: false,
  price: m.price,
  // The movers list carries the percent only; the change follows from it.
  change: m.price - m.price / (1 + m.changePercent / 100),
  changePercent: m.changePercent,
});

/**
 * "Bull noticed": the cached Why Today of the day's biggest movers first (the
 * shared cache behind Home and the watchlist, never generated here unasked),
 * then facts worked out in code from the movers, the sectors and the mood.
 */
export function MarketBullNote({ gainers, losers, sectors, mood, when, calm }: {
  gainers: IndexMover[];
  losers: IndexMover[];
  sectors: SectorPerformance[];
  mood: MarketMoodData | undefined;
  when: When;
  calm: boolean;
}) {
  const { t, i18n } = useTranslation('discover');
  const { open } = useAIPanel();
  const { requestWhyToday, paywallOpen, setPaywallOpen, paywallQuota } = useWhyTodayGate();
  const [i, setI] = useState(0);

  const top = [...gainers.slice(0, 3), ...losers.slice(0, 3)]
    .filter((m) => Math.abs(m.changePercent) >= WHY_TODAY_MIN_MOVE)
    .sort((a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent))
    .slice(0, 3)
    .map(asHomeMover);
  const whyFor = useInlineWhy(top);

  const notes: { text: string; why?: HomeMover }[] = [];
  for (const m of top) {
    const w = whyFor(m.symbol);
    if (w && w !== 'loading' && w.status === 'ready') notes.push({ text: whyBullets(w.text).join(' '), why: m });
  }
  const names = (list: IndexMover[]) => listJoin(list.map((m) => displayCompanyName(m.name ?? m.symbol, m.symbol)), i18n.language);
  const g = gainers.slice(0, 3);
  const l = losers.slice(0, 3);
  // 'each up more than N%' only says something from 1% on.
  const gPct = g.length === 3 ? Math.floor(g[2].changePercent) : 0;
  const lPct = l.length === 3 ? Math.floor(Math.abs(l[2].changePercent)) : 0;
  const gainNote = gPct >= 1 ? { text: t('discoverNextNoteGainers', { names: names(g), pct: gPct }) } : null;
  const lossNote = lPct >= 1 ? { text: t('discoverNextNoteLosers', { names: names(l), pct: lPct }) } : null;
  // The bigger side of the day first.
  for (const n of (g[0]?.changePercent ?? 0) >= Math.abs(l[0]?.changePercent ?? 0) ? [gainNote, lossNote] : [lossNote, gainNote]) if (n) notes.push(n);

  const priced = sectors.filter((s) => s.changePct != null);
  if (priced.length > 1) {
    const up = priced.filter((s) => direction(s.changePct!) === 'up').length;
    const tense = when === 'now' ? 'Now' : 'Done';
    const vars = { leader: priced[0].label, laggard: priced.at(-1)!.label, up, count: priced.length };
    notes.push({ text: t(up === priced.length ? `discoverNextNoteSectorsAllUp${tense}` : up === 0 ? `discoverNextNoteSectorsAllDown${tense}` : `discoverNextNoteSectors${tense}`, vars) });
  }
  const moodLine = mood?.signals[0]?.detail;
  if (moodLine) notes.push({ text: moodLine });

  const lead = top[0];
  const leadWhy = lead ? whyFor(lead.symbol) : null;
  const canAskWhy = lead && !(leadWhy && leadWhy !== 'loading' && leadWhy.status === 'ready');
  if (notes.length === 0) return null;
  const note = notes[i % notes.length];

  return (
    <section aria-labelledby="dn-bull-note" key={i} className={cn('flex max-w-[820px] items-start gap-3.5 pb-8 sm:pb-10', calm && i === 0 && 'hn-still')}>
      <span className="hn-badge" aria-hidden>
        <svg viewBox="0 0 16 16" className="h-[13px] w-[13px]" fill="currentColor">
          <path d="M8 1.5l1.6 4.2 4.4 1.3-4.4 1.3L8 12.5 6.4 8.3 2 7l4.4-1.3z" />
          <path d="M13 11l.6 1.5 1.4.5-1.4.5L13 15l-.6-1.5L11 13l1.4-.5z" opacity=".7" />
        </svg>
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="dn-bull-note" className="mt-1.5 text-xs font-medium text-muted-foreground">
          {t('discoverNextBullNoticed')}
          {note.why && <> <span aria-hidden>·</span> {t('discoverNextBullWhy', { name: note.why.name })}</>}
        </h2>
        {note.why ? (
          <ClampedText lines={4} className="mt-1.5" textClassName="text-pretty font-(family-name:--font-display) text-[17px] leading-[1.45] text-foreground sm:text-xl sm:leading-[1.45]">
            {note.text}
          </ClampedText>
        ) : (
          <p className="mt-1.5 text-pretty font-(family-name:--font-display) text-[17px] leading-[1.45] tracking-[-0.01em] text-foreground sm:text-xl sm:leading-[1.45]">
            <span className="sr-only" aria-live="polite">{note.text}</span>
            {note.text.split(' ').map((w, n) => (
              <span key={n} aria-hidden className="hn-word" style={{ '--delay': `${700 + n * 45}ms` } as CSSProperties}>{w} </span>
            ))}
          </p>
        )}
        <div className="hn-after mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:gap-y-5" style={{ '--delay': '1200ms' } as CSSProperties}>
          {canAskWhy && (
            <button
              type="button"
              onClick={() => {
                trackEvent('discover_bull_chip', { chip: 'why', ticker: lead.symbol });
                requestWhyToday({ ticker: lead.symbol, price: lead.price, change: lead.change, changePct: lead.changePercent });
              }}
              className={textLink}
            >
              {t('discoverNextWhyMoved', { ticker: lead.symbol })}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              trackEvent('discover_bull_chip', { chip: 'market_read' });
              open({ query: t('discoverNextAskQuery') });
            }}
            className={textLink}
          >
            {t('discoverNextAsk')}
          </button>
          {notes.length > 1 && (
            <>
              <button type="button" onClick={() => setI((i + 1) % notes.length)} className={textLink}>{t('discoverNextAnother')}</button>
              <span className="text-xs tabular-nums text-muted-foreground">{t('discoverNextCount', { n: (i % notes.length) + 1, total: notes.length })}</span>
            </>
          )}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">{t('discoverNextBullSource')}</p>
      </div>
      <AiPaywallDialog open={paywallOpen} onOpenChange={setPaywallOpen} featureName="Why Today" preview="Why Today" quota={paywallQuota} />
    </section>
  );
}

const INSIDE: Record<string, string> = { QQQ: 'nasdaq100', DIA: 'dow30' };

/** The other three indexes and the market's mood, as one ruled line. */
export function MarketLedger({ indices, pctOf, mood, moodLoading, isLoading }: {
  indices: IndexQuote[];
  pctOf: (q: IndexQuote) => number | null;
  mood: MarketMoodData | undefined;
  moodLoading: boolean;
  isLoading: boolean;
}) {
  const { t } = useTranslation('discover');
  const cells = (['QQQ', 'DIA', 'IWM'] as const).map((s) => indices.find((i) => i.symbol === s));
  const ghost = isLoading && indices.length === 0;

  return (
    <dl className="grid grid-cols-2 border-y border-border lg:grid-cols-4">
      {cells.map((q, n) => {
        const sym = (['QQQ', 'DIA', 'IWM'] as const)[n];
        const pct = q ? pctOf(q) : null;
        return (
          <Cell
            key={sym}
            label={t(`discoverNextLedger_${sym}`)}
            tip={t(`indexHint_${sym}`, { defaultValue: q?.hint ?? '' })}
            value={pct != null ? signedPct(pct) : '-'}
            dir={pct != null ? direction(pct) : 'flat'}
            isLoading={ghost}
          >
            <Link href={`/etf/${sym}`} className="font-mono underline decoration-border underline-offset-2 hover:decoration-foreground">{sym}</Link>
            {INSIDE[sym] && (
              <>
                <span aria-hidden> · </span>
                <Link href={`/discover/indexes/${INSIDE[sym]}`} className="underline decoration-border underline-offset-2 hover:decoration-foreground">{t('discoverNextInside')}</Link>
              </>
            )}
            {sym === 'IWM' && <> · {t('discoverNextLedgerIwmSub')}</>}
          </Cell>
        );
      })}
      <div className="hn-cell">
        <dt className="flex h-7 items-center gap-1.5 text-xs text-muted-foreground">
          {t('moodCompactLabel')}
          <Info label={t('moodCompactLabel')}>{t('discoverNextMoodTip')}</Info>
        </dt>
        <dd>
          {moodLoading ? (
            <>
              <div className="hn-figure mt-1"><Skeleton className="w-24">&nbsp;</Skeleton></div>
              <div className="mt-1 text-xs"><Skeleton className="w-28">&nbsp;</Skeleton></div>
            </>
          ) : mood ? (
            <>
              <span className="hn-figure mt-1 block">{mood.label}</span>
              <span className="mt-1 block text-xs text-muted-foreground">
                {t('discoverNextMoodScore', { score: mood.composite })}
                <span aria-hidden> · </span>
                <Link href="/tools/market-mood" className="underline decoration-border underline-offset-2 hover:decoration-foreground">{t('discoverNextMoodMore')}</Link>
              </span>
            </>
          ) : (
            <span className="mt-1 block text-xs text-muted-foreground">{t('discoverNextMoodNone')}</span>
          )}
        </dd>
      </div>
    </dl>
  );
}
