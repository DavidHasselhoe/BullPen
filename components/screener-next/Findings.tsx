'use client';

import { useMemo, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { Cell } from '@/components/holdings-next/Ledger';
import { textLink } from '@/components/holdings-next/UpCard';
import { fmtCap } from '@/components/screener/screener-columns';
import { trackEvent } from '@/lib/analytics/track';
import { displayCompanyName } from '@/lib/market-data/company-name';
import { figures, watchOuts, type Fmt, type InsightRow, type Text } from '@/lib/screener/insights';
import type { CondId } from '@/lib/screener/sentence';

function useFmt(): Fmt {
  const { i18n } = useTranslation();
  const lang = i18n.language;
  return useMemo(() => {
    const n = (d: number) => new Intl.NumberFormat(lang, { minimumFractionDigits: d, maximumFractionDigits: d });
    return {
      pct: (v, d = 1) => n(d).format(v) + '%',
      signed: (v) => (v > 0 ? '+' : '') + n(1).format(v) + '%',
      num: (v, d = 1) => n(d).format(v),
      cap: (v) => fmtCap(v),
      list: (names) => new Intl.ListFormat(lang, { type: 'conjunction' }).format(names),
      name: (r) => displayCompanyName(r.name ?? r.ticker, r.ticker),
    };
  }, [lang]);
}

/** The four figures, worked out from every company in the answer, not only the page of rows on screen. */
export function Figures({ rows, universe, conds, loading }: { rows: InsightRow[]; universe: number; conds: CondId[]; loading: boolean }) {
  const { t } = useTranslation('tools');
  const fmt = useFmt();
  const list = useMemo(() => figures(rows, universe, conds, fmt), [rows, universe, conds, fmt]);
  if (!list.length) return null;
  const say = (x: Text) => t(x.key, x.values);
  return (
    <dl aria-label={t('scrNextFiguresLabel')} className="grid grid-cols-2 border-y border-border lg:grid-cols-4">
      {list.map((x) => (
        <Cell key={x.id} label={say(x.label)} tip={say(x.tip)} value={x.value} isLoading={loading}>
          {say(x.sub)}
        </Cell>
      ))}
    </dl>
  );
}

/**
 * What Bull noticed in the answer: payouts over 100%, a giant in weak health,
 * one sector making up the list. Fixed rules over real rows, so it costs
 * nothing and never invents a number. Keyed by its notes in the page, so
 * "Another" starts over when the answer changes.
 */
export function BullFinding({ rows, conds, answer }: { rows: InsightRow[]; conds: CondId[]; answer: string }) {
  const { t } = useTranslation('tools');
  const fmt = useFmt();
  const { open } = useAIPanel();
  const notes = useMemo(() => watchOuts(rows, conds, fmt, (n) => t('scrNextMore', { count: n })), [rows, conds, fmt, t]);
  const [i, setI] = useState(0);
  if (!notes.length) return null;
  const text = t(notes[i % notes.length].key, notes[i % notes.length].values);

  return (
    <section aria-labelledby="scr-bull-note" key={i} className="flex max-w-[820px] items-start gap-3.5">
      <span className="hn-badge" aria-hidden>
        <svg viewBox="0 0 16 16" className="h-[13px] w-[13px]" fill="currentColor">
          <path d="M8 1.5l1.6 4.2 4.4 1.3-4.4 1.3L8 12.5 6.4 8.3 2 7l4.4-1.3z" />
          <path d="M13 11l.6 1.5 1.4.5-1.4.5L13 15l-.6-1.5L11 13l1.4-.5z" opacity=".7" />
        </svg>
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="scr-bull-note" className="mt-1.5 text-xs font-medium text-muted-foreground">{t('scrNextBullNoticed')}</h2>
        <p className="mt-1.5 text-pretty font-(family-name:--font-display) text-[17px] leading-[1.45] tracking-[-0.01em] text-foreground sm:text-xl sm:leading-[1.45]">
          <span className="sr-only">{text}</span>
          {text.split(' ').map((w, n) => (
            <span key={n} aria-hidden className="hn-word" style={{ '--delay': `${Math.min(n, 30) * 25}ms` } as CSSProperties}>{w} </span>
          ))}
        </p>
        <div className="hn-after mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:gap-y-5" style={{ '--delay': '300ms' } as CSSProperties}>
          <button
            type="button"
            onClick={() => {
              trackEvent('screener_bull_ask', { look: 'next', note: notes[i % notes.length].key });
              open({ query: t('scrNextAskQuery', { answer }) });
            }}
            className={textLink}
          >
            {t('scrNextAsk')}
          </button>
          {notes.length > 1 && (
            <>
              <button type="button" onClick={() => setI(i + 1)} className={textLink}>{t('scrNextAnother')}</button>
              <span className="text-xs tabular-nums text-muted-foreground">{t('scrNextNoteCount', { n: (i % notes.length) + 1, total: notes.length })}</span>
            </>
          )}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">{t('scrNextNoteSource')}</p>
      </div>
    </section>
  );
}
