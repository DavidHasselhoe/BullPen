'use client';

import { useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { Info, UpCard, textLink } from '@/components/holdings-next/UpCard';
import { glyph, signedPct, toneClass } from '@/components/holdings-next/format';
import { ProBadge } from '@/components/billing/ProBadge';
import { useEntitlements } from '@/hooks/use-entitlements';
import { ListScoreChart } from '@/components/watchlist/ListScoreChart';
import { slugToAssetPath } from '@/lib/assets/asset-type';
import { direction } from '@/lib/holdings/day-move';
import { cn } from '@/lib/utils';

export interface PickRow {
  symbol: string;
  name: string;
  pct: number;
  /** The S&P 500 over this pick's own days. */
  benchPct: number;
}

/**
 * "Since you added them": one bar per stock, and a dashed mark for what the
 * S&P 500 did over that stock's own days. Everyone gets the bars; Pro also
 * gets the list against the index close by close (ListScoreChart gates itself).
 */
export function SinceAddedCard({ listId, picks, waiting }: { listId: string; picks: PickRow[]; waiting: string[] }) {
  const { t } = useTranslation('watchlist');
  const [chartOpen, setChartOpen] = useState(false);
  const { isPro } = useEntitlements();
  const rows = [...picks].sort((a, b) => b.pct - a.pct);
  // Zero sits where the biggest loss needs it: all gains put it at the left edge.
  const max = Math.max(1, ...rows.flatMap((r) => [Math.abs(r.pct), Math.abs(r.benchPct)]));
  const hasLoss = rows.some((r) => r.pct < 0 || r.benchPct < 0);
  const zero = hasLoss ? 50 : 0;
  const scale = hasLoss ? 50 / max : 100 / max;
  const ahead = rows.filter((r) => r.pct > r.benchPct).length;

  return (
    <UpCard
      title={t('scorecardSinceAdded')}
      beside={<Info label={t('scorecardSinceAdded')}>{t('scorecardExplain')}</Info>}
    >
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-(--body)">{t('scorecardStartsTomorrow')}</p>
      ) : (
        <>
          <p className="mt-1.5 text-sm text-(--body)">{t('wlNextBarsLead', { count: ahead, total: rows.length })}</p>
          <ul className="mt-4 grid gap-2.5">
            {rows.map((r) => {
              const d = direction(r.pct);
              const w = Math.abs(r.pct) * scale;
              return (
                <li key={r.symbol}>
                  <Link
                    href={slugToAssetPath(r.symbol)}
                    className="group grid grid-cols-[3.5rem_minmax(0,1fr)_4.75rem] items-center gap-3 rounded-md"
                    aria-label={t('wlNextBarAria', { name: r.name, pct: signedPct(r.pct), bench: signedPct(r.benchPct) })}
                  >
                    <span className="font-mono text-xs font-medium text-foreground group-hover:underline">{r.symbol}</span>
                    <span aria-hidden className="relative h-3.5 rounded-[3px] bg-secondary">
                      {hasLoss && <span className="absolute inset-y-0 w-px bg-border" style={{ left: '50%' }} />}
                      <span
                        className={cn('absolute inset-y-0 rounded-[3px]', d === 'down' ? 'bg-(--loss)' : 'bg-(--gain)')}
                        style={{ left: `${d === 'down' ? zero - w : zero}%`, width: `${w}%` } as CSSProperties}
                      />
                      <span
                        className="absolute -inset-y-1 border-l-2 border-dashed border-foreground/70"
                        style={{ left: `${zero + r.benchPct * scale}%` } as CSSProperties}
                      />
                    </span>
                    <span className={cn('text-right text-xs tabular-nums', toneClass(d))}>
                      {d !== 'flat' && <span aria-hidden className="mr-0.5 text-[0.75em]">{glyph(d)}</span>}
                      {signedPct(r.pct)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
            <span aria-hidden className="h-3 border-l-2 border-dashed border-foreground/70" />
            {t('wlNextBarsLegend')}
          </p>
        </>
      )}
      {waiting.length > 0 && <p className="mt-2 text-xs text-muted-foreground">{t('wlNextBarsWaiting', { tickers: waiting.join(', '), count: waiting.length })}</p>}
      <button type="button" onClick={() => setChartOpen((o) => !o)} aria-expanded={chartOpen} className={cn(textLink, 'mt-4 inline-block')}>
        {t(chartOpen ? 'scorecardChartHide' : 'wlNextChartShow')}
      </button>
      {!isPro && !chartOpen && <ProBadge className="ml-2 align-middle" />}
      {chartOpen && <div className="mt-3"><ListScoreChart listId={listId} /></div>}
    </UpCard>
  );
}
