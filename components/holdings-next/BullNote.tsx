'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { ProBadge } from '@/components/billing/ProBadge';
import { UpgradeCTA } from '@/components/billing/UpgradeCTA';
import { factSentence, formatters } from '@/components/holdings/TodayInsightCard';
import type { HoldingWithPrice } from '@/components/holdings/types';
import { LockIcon } from '@/components/icons/lock';
import { Skeleton } from '@/components/ui/skeleton';
import { useHoldingInsight } from '@/hooks/use-holding-insight';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { trackEvent } from '@/lib/analytics/track';
import type { CurrencyCode } from '@/lib/currency/currency-conversion';
import { movers } from '@/lib/holdings/day-move';
import { PRO_DAILY_INSIGHTS } from '@/lib/holdings/insights/gate';
import { holdingName } from './format';

const START_MS = 700;
const STEP_MS = 45;

const textLink =
  'hn-hit text-[13px] font-medium text-foreground underline decoration-muted-foreground/50 underline-offset-[3px] transition-colors hover:decoration-foreground disabled:opacity-50';

interface Props {
  holdings: HoldingWithPrice[];
  lastSession: boolean;
  /** Waits for the page's quotes: the server reads the price cache they warm. */
  enabled: boolean;
  isLoading: boolean;
  currency: CurrencyCode;
  fxRate: number;
}

/**
 * "Bull noticed": the day's stored fact about the reader's own stocks. When none
 * is open (a free account outside its weekly look, or a failed request) the note
 * says who moved the portfolio, worked out from the prices on the page.
 */
export function BullNote({ holdings, lastSession, enabled, isLoading, currency, fxRate }: Props) {
  const { t } = useTranslation('holdings');
  const locale = useIntlLocale();
  const { open } = useAIPanel();
  const { query, another, canAnother } = useHoldingInsight(enabled);
  const data = query.data;
  const card = data?.cards.at(-1);

  // One view event per card shown, keyed so a re-render doesn't count again.
  const tracked = useRef<string | null>(null);
  useEffect(() => {
    if (!card || card.kind === 'empty') return;
    const type = 'type' in card ? card.type : card.kind;
    const id = `${type}:${data?.shownToday ?? 0}`;
    if (tracked.current === id) return;
    tracked.current = id;
    trackEvent('holdings_insight_viewed', { type, locked: card.kind === 'locked', pro: data?.pro ?? false });
  }, [card, data?.shownToday, data?.pro]);

  if (isLoading || query.isPending) {
    return (
      <div className="mt-[22px] flex max-w-[800px] gap-3.5" aria-hidden>
        <Skeleton className="h-[30px] w-[30px] shrink-0 rounded-full" />
        <div className="min-w-0 flex-1 space-y-2.5 pt-1.5">
          <Skeleton className="h-3 w-40" />
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-4 w-56" />
        </div>
      </div>
    );
  }

  const f = formatters(locale, currency, fxRate);
  const fact = card?.kind === 'fact' ? card : null;
  const sentence = fact
    ? factSentence(fact, t, f)
    : card?.kind === 'quiet'
      ? card.next ? t('insightQuietNext', { symbol: card.next.symbol, date: f.weekday(card.next.date) }) : t('insightQuiet')
      : moversSentence();
  const words = sentence.split(' ');
  const after = { '--delay': `${START_MS + words.length * STEP_MS + 200}ms` } as CSSProperties;

  function moversSentence(): string {
    const m = movers(holdings);
    const when = lastSession ? 'last' : 'today';
    if (m.gained + m.lost === 0) return t(`nextMoversNone_${when}`);
    const best = m.best && holdingName(m.best);
    const worst = m.worst && holdingName(m.worst);
    if (m.total === 1) return t(`nextMoversOnly_${when}`, { name: best ?? worst });
    const all = m.gained === m.total ? 'Up' : m.lost === m.total ? 'Down' : null;
    const lead = all
      ? t(`nextMoversAll${all}_${when}`, { n: m.total })
      : m.gained >= m.lost
      ? t(`nextMoversGained_${when}`, { n: m.gained, total: m.total })
      : t(`nextMoversLost_${when}`, { n: m.lost, total: m.total });
    const who = best && worst
      ? t('nextMoversBoth', { best, worst })
      : best ? t('nextMoversBest', { name: best }) : t('nextMoversWorst', { name: worst });
    return `${lead} ${who}`;
  }

  const ask = () => {
    if (fact) {
      trackEvent('holdings_insight_ask_bull', { type: fact.type });
      open({ query: t('insightAskBullQuery', { fact: sentence }) });
    } else {
      open({ query: t(lastSession ? 'nextMoversAsk_last' : 'nextMoversAsk_today') });
    }
  };

  return (
    // Keyed by the card: "Another insight" plays the reveal again, a price tick doesn't.
    <div key={`${card?.kind}:${data?.shownToday ?? 0}`} className="mt-[22px] flex max-w-[800px] items-start gap-3.5">
      <span className="hn-badge" aria-hidden>
        <svg viewBox="0 0 16 16" className="h-[13px] w-[13px]" fill="currentColor">
          <path d="M8 1.5l1.6 4.2 4.4 1.3-4.4 1.3L8 12.5 6.4 8.3 2 7l4.4-1.3z" />
          <path d="M13 11l.6 1.5 1.4.5-1.4.5L13 15l-.6-1.5L11 13l1.4-.5z" opacity=".7" />
        </svg>
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="mt-1.5 text-xs font-medium text-muted-foreground">
          {t('nextBullNoticed')} <span aria-hidden>·</span> {t(fact ? 'nextBullNoticedFact' : 'nextBullNoticedMove')}
        </h2>
        <p className="mt-1.5 text-pretty font-(family-name:--font-display) text-[17px] leading-[1.45] tracking-[-0.01em] text-foreground sm:text-xl sm:leading-[1.45]">
          <span className="sr-only" aria-live={fact ? 'polite' : undefined}>{sentence}</span>
          {words.map((w, i) => (
            <span key={i} aria-hidden className="hn-word" style={{ '--delay': `${START_MS + i * STEP_MS}ms` } as CSSProperties}>{w} </span>
          ))}
        </p>
        <div className="hn-after mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:gap-y-5" style={after}>
          <button type="button" onClick={ask} className={textLink}>{t('nextAskFollowUp')}</button>
          {canAnother && (
            <button
              type="button"
              disabled={another.isPending}
              onClick={() => {
                if (fact) trackEvent('holdings_insight_next', { type: fact.type, shownToday: data?.shownToday ?? 0 });
                another.mutate();
              }}
              className={textLink}
            >
              {t('nextAnother')}
            </button>
          )}
          {/* Only Pro can read the brief, so a free account isn't sent to a locked one. */}
          {data?.pro && <Link href="/dashboard" className={textLink}>{t('nextReadBrief')}</Link>}
          {data?.pro && fact && (
            <span className="text-xs tabular-nums text-muted-foreground">{t('insightCount', { n: data.shownToday, max: PRO_DAILY_INSIGHTS })}</span>
          )}
        </div>
        {another.isError && <p role="alert" className="mt-2 text-xs text-destructive">{t('insightAnotherError')}</p>}
        <p className="hn-after mt-2 text-xs text-muted-foreground" style={after}>
          {data?.exhausted && `${t('insightExhausted')} `}
          {t('insightNotAdvice')}
        </p>
      </div>
    </div>
  );
}

/** A free account outside its weekly look: which kind of fact is waiting, and what Pro does about it. */
export function LockedFact({ enabled }: { enabled: boolean }) {
  const { t } = useTranslation('holdings');
  const { query } = useHoldingInsight(enabled);
  const [open, setOpen] = useState(false);
  const card = query.data?.cards.at(-1);
  if (card?.kind !== 'locked') return null;
  return (
    <div className="mt-[22px]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="locked-fact"
        className="inline-flex min-h-[34px] max-w-full items-center gap-[9px] rounded-[22px] bg-muted py-[5px] pl-[5px] pr-3.5 text-left text-[13px] text-(--body) ring-1 ring-inset ring-border transition-shadow hover:ring-muted-foreground max-sm:min-h-11"
      >
        <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-card text-muted-foreground">
          <LockIcon className="h-3.5 w-3.5" />
        </span>
        <span>
          {t('nextOneMoreThing')} <span className="font-semibold text-foreground">{t(`insightTeaser_${card.type}`)}</span>
        </span>
        <ProBadge />
      </button>
      {open && (
        <div id="locked-fact" className="hn-pop mt-2.5 flex w-fit max-w-full flex-wrap items-center gap-3 rounded-xl border border-border bg-card py-2.5 pl-4 pr-2.5 text-[13px] text-(--body)">
          <span className="max-w-[60ch]">{t('insightLockedBody')}</span>
          <UpgradeCTA label={t('insightLockedCta')} />
        </div>
      )}
    </div>
  );
}
