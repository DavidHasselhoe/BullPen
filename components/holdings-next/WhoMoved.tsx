'use client';

import { useMemo, useState } from 'react';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import type { CurrencyCode } from '@/lib/currency/currency-conversion';
import type { HoldingWithPrice } from '@/components/holdings/types';
import { cn } from '@/lib/utils';
import { arrow, holdingName, positionDayChange, signedMoney, tone } from './format';

const PREVIEW = 5;

/**
 * Which holdings added money and which took it away, in dollars. The preview
 * keeps the biggest losers in view on an up day (and the winners on a down
 * day), so the list never contradicts the sentence above it.
 */
export function WhoMoved({ holdings, currency, roundNumbers, lastSession }: { holdings: HoldingWithPrice[]; currency: CurrencyCode; roundNumbers: boolean; lastSession: boolean }) {
  const { open } = useAIPanel();
  const [all, setAll] = useState(false);

  const rows = useMemo(
    () =>
      holdings
        .map((h) => ({ h, change: positionDayChange(h) }))
        .filter((r): r is { h: HoldingWithPrice; change: number } => r.change !== undefined)
        .sort((a, b) => b.change - a.change),
    [holdings],
  );
  if (rows.length === 0) return null;

  const gains = rows.filter((r) => r.change > 0);
  const losses = rows.filter((r) => r.change < 0);
  const preview = (() => {
    if (rows.length <= PREVIEW) return rows;
    const lossSlots = Math.min(losses.length, gains.length > 0 ? 2 : PREVIEW);
    // slice(-0) would be the whole list, hence the guard.
    const picked = [...gains.slice(0, PREVIEW - lossSlots), ...(lossSlots ? losses.slice(-lossSlots) : [])];
    return picked.sort((a, b) => b.change - a.change);
  })();
  const shown = all ? rows : preview;
  const maxAbs = Math.max(...rows.map((r) => Math.abs(r.change)), 0.01);

  const period = lastSession ? 'in the last session' : 'today';
  const best = gains[0];
  const worst = losses.at(-1);
  const summary = [
    gains.length >= losses.length
      ? `${gains.length} of your ${rows.length} holdings added money ${period}.`
      : `${losses.length} of your ${rows.length} holdings took money away ${period}.`,
    best && `${holdingName(best.h)} added the most`,
    worst && `${holdingName(worst.h)} took away the most`,
  ].filter(Boolean);
  const [lead, ...rest] = summary;
  const sentence = rest.length ? `${lead} ${rest.join(', ')}.` : lead;

  return (
    <section aria-labelledby="who-moved-title" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="who-moved-title" className="text-lg font-semibold tracking-tight">Who moved your portfolio {period}</h2>
        <span className="text-xs text-muted-foreground">Dollar change since the previous close</span>
      </div>
      <p className="text-sm text-muted-foreground">
        {sentence}{' '}
        <button
          type="button"
          onClick={() => open({ query: `Why did my portfolio move ${period}? Which holdings drove it?` })}
          className="font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
        >
          Ask Bull why
        </button>
      </p>
      <ul className="divide-y divide-border/60">
        {shown.map(({ h, change }) => {
          const w = `${(Math.abs(change) / maxAbs) * 50}%`;
          return (
            <li key={h.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 py-2.5 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_7rem]">
              <span className="min-w-0 truncate text-sm">
                {/* clamp-ok: a company name is a short label. */}
                <span className="font-medium text-foreground">{holdingName(h)}</span>{' '}
                <span className="text-muted-foreground">{change >= 0 ? 'added' : 'took away'}</span>
              </span>
              <span className={cn('text-right font-mono text-sm tabular-nums sm:order-last', tone(change))}>
                {arrow(change)} {signedMoney(change, currency, roundNumbers)}
              </span>
              {/* Bars grow out from a centre line: right for money added, left for money lost. */}
              <span aria-hidden className="relative col-span-2 h-1.5 sm:col-span-1">
                <span className="absolute inset-y-[-4px] left-1/2 w-px bg-border" />
                <span
                  className={cn('absolute inset-y-0 rounded-full', change >= 0 ? 'left-1/2 bg-emerald-500' : 'right-1/2 bg-red-500')}
                  style={{ width: w }}
                />
              </span>
            </li>
          );
        })}
      </ul>
      {rows.length > preview.length && (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          className="min-h-9 text-sm font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
          aria-expanded={all}
        >
          {all ? 'Show fewer' : `Show all ${rows.length}`}
        </button>
      )}
    </section>
  );
}
