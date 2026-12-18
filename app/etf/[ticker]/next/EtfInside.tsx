'use client';

// "What's inside", the ETF page's second view of the stage (board A): every
// holding a box sized by its share of the fund, tinted by its latest move.
// A box opens one line about it: its share, its move, and what that added.

import { useMemo, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { glyph, toneClass } from '@/components/holdings-next/format';
import { useClock } from '@/hooks/use-clock';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { useSize } from '@/hooks/use-size';
import { useTradingSession } from '@/hooks/use-trading-session';
import { fmtTradingDate } from '@/lib/dates/clock';
import type { FundHolding, FundInside } from '@/lib/etf/fund-inside';
import { treemap } from '@/lib/etf/treemap';
import { direction } from '@/lib/holdings/day-move';
import { displayCompanyName } from '@/lib/market-data/company-name';
import { cn } from '@/lib/utils';
import { StageTitle } from '../../../stock/[ticker]/next/StockStage';

/** Past this many boxes the rest are one: a box under ~0.1% of the fund is too small to tap. */
const BOXES = 60;
const MIN_BOX_WEIGHT = 0.1;
/** A move this big or more is the strongest tint. */
const FULL_TINT = 3;

/** Latest move (%) of the fund's biggest holdings, by ticker. Shared by the map and Bull's note. */
export function useFundMoves(ticker: string, enabled: boolean) {
  const session = useTradingSession();
  return useQuery<Record<string, number>>({
    queryKey: ['etf-moves', ticker],
    queryFn: async () => {
      const res = await fetch(`/api/etf/${encodeURIComponent(ticker)}/moves`);
      if (!res.ok) throw new Error(`moves ${res.status}`);
      return ((await res.json()) as { moves: Record<string, number> }).moves;
    },
    enabled: enabled && !!ticker,
    staleTime: 60 * 1000,
    refetchInterval: session === 'regular' ? 60 * 1000 : false,
  });
}

/** A company's readable name: the SEC's is "NVIDIA Corp", State Street's the market-data one. */
export const holdingName = (h: FundHolding) => (h.kind === 'stock' ? displayCompanyName(h.name, h.tickers[0]) : h.name);

/** Points of the fund's move a holding accounts for: its share of the fund times its own move. */
export const pointsOf = (weight: number, move: number) => (weight * move) / 100;

export function useInsideDates(inside: FundInside) {
  const clock = useClock();
  const day = (d: string) => fmtTradingDate(new Date(`${d}T12:00:00-05:00`), { month: 'short', day: 'numeric' }, clock);
  return { asOf: day(inside.asOf), pricedOn: inside.pricedOn ? day(inside.pricedOn) : null };
}

export function InsideView({ ticker, inside, moves, toggle }: { ticker: string; inside: FundInside; moves: Record<string, number> | undefined; toggle: React.ReactNode }) {
  const { t } = useTranslation('stock');
  const locale = useIntlLocale();
  const dates = useInsideDates(inside);
  const [ref, { w, h }] = useSize();
  const [picked, setPicked] = useState<number | null>(null);

  const boxes = useMemo(() => {
    const shown = inside.holdings.filter((x, i) => i < BOXES && x.weight >= MIN_BOX_WEIGHT);
    const restWeight = 100 - shown.reduce((s, x) => s + x.weight, 0);
    const restCount = inside.count - shown.length;
    return { shown, rest: restCount > 0 && restWeight > 0.05 ? { weight: restWeight, count: restCount } : null };
  }, [inside]);
  const rects = useMemo(
    () => treemap([...boxes.shown.map((x) => x.weight), ...(boxes.rest ? [boxes.rest.weight] : [])], { x: 0, y: 0, w, h }),
    [boxes, w, h],
  );

  const pct = (v: number, digits = 2) => `${v.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
  const moveOf = (x: FundHolding) => (x.kind === 'stock' && x.tickers[0] ? moves?.[x.tickers[0]] : undefined);
  const title = t(`etfNextInsideTitle_${inside.kind}`, { ticker, count: inside.count.toLocaleString(locale) });
  const sub = t(inside.kind === 'bonds' || !moves ? 'etfNextInsideSubSize' : 'etfNextInsideSub');
  const pick = picked === null ? null : picked < boxes.shown.length ? boxes.shown[picked] : 'rest';

  return (
    <>
      <StageTitle title={title} sub={sub} toggle={toggle} />
      <div ref={ref} className="relative mt-6 h-[340px] overflow-hidden rounded-xl sm:h-[420px]">
        {w > 0 && rects.map((r, i) => {
          const x = i < boxes.shown.length ? boxes.shown[i] : null;
          const m = x ? moveOf(x) : undefined;
          const dir = m === undefined ? 'flat' : direction(m, 2);
          const tint = m === undefined || dir === 'flat' ? 0 : 10 + Math.min(Math.abs(m) / FULL_TINT, 1) * 38;
          const big = r.w > 64 && r.h > 40;
          const name = x ? holdingName(x) : t('etfNextInsideRestBox', { count: boxes.rest!.count.toLocaleString(locale) });
          const label = x
            ? [t('etfNextInsideBoxAria', { name, weight: pct(x.weight) }), m !== undefined && t(`etfNextInsideBoxMove_${dir}`, { move: pct(Math.abs(m)) })].filter(Boolean).join(' ')
            : t('etfNextInsidePickRest', { count: boxes.rest!.count.toLocaleString(locale), weight: pct(boxes.rest!.weight, 1), ticker });
          return (
            <button
              key={x?.name ?? 'rest'}
              type="button"
              aria-pressed={picked === i}
              aria-label={label}
              onClick={() => setPicked(picked === i ? null : i)}
              className={cn(
                'absolute overflow-hidden border border-(--card) p-1.5 text-left transition-[filter,outline-color] duration-150 hover:brightness-[0.96] focus-visible:z-[1] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring dark:hover:brightness-110',
                picked === i && 'z-[1] outline-2 outline-offset-[-2px] outline-foreground',
              )}
              style={{
                left: r.x, top: r.y, width: r.w, height: r.h,
                background: tint ? `color-mix(in oklab, ${dir === 'up' ? 'var(--gain)' : 'var(--loss)'} ${tint}%, var(--card))` : x ? 'var(--muted)' : 'var(--secondary)',
              } as CSSProperties}
            >
              {big && (
                <span aria-hidden className="block leading-tight">
                  <span className="block truncate text-[13px] font-semibold text-foreground">{/* clamp-ok: a ticker or company name in a map box */}{x ? x.tickers[0] ?? name : name}</span>
                  <span className="block truncate text-xs tabular-nums text-(--body)">{/* clamp-ok: a weight and a move in a map box */}
                    {pct(x ? x.weight : boxes.rest!.weight, 1)}
                    {m !== undefined && dir !== 'flat' && <> <span className={toneClass(dir)}>{glyph(dir)} {pct(Math.abs(m), 1)}</span></>}
                  </span>
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div aria-live="polite" className="mt-4 min-h-12 text-[15px] leading-relaxed text-(--body)">
        {pick === null && <p className="text-sm text-muted-foreground">{t(inside.kind === 'bonds' || !moves ? 'etfNextInsideHintSize' : 'etfNextInsideHint')}</p>}
        {pick === 'rest' && boxes.rest && (
          <p>{t('etfNextInsidePickRest', { count: boxes.rest.count.toLocaleString(locale), weight: pct(boxes.rest.weight, 1), ticker })}</p>
        )}
        {pick && pick !== 'rest' && (() => {
          const m = moveOf(pick);
          const name = holdingName(pick);
          const dir = m === undefined ? 'flat' : direction(m, 2);
          return (
            <p>
              {t('etfNextInsidePick', { name, weight: pct(pick.weight), ticker })}{' '}
              {m !== undefined && dir !== 'flat' && (
                <>
                  <span className={toneClass(dir)}><span aria-hidden>{glyph(dir)}</span> {t(`etfNextInsidePickMove_${dir}`, { move: pct(Math.abs(m)), points: Math.abs(pointsOf(pick.weight, m)).toLocaleString(locale, { maximumFractionDigits: 2 }), ticker })}</span>{' '}
                </>
              )}
              {pick.kind === 'stock' && pick.tickers[0] && (
                <Link href={`/stock/${pick.tickers[0]}`} className="font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground">
                  {t('etfNextInsidePickOpen', { name })}
                </Link>
              )}
            </p>
          );
        })()}
      </div>

      <p className="mt-2 text-xs text-muted-foreground">
        {inside.source === 'issuer'
          ? t(dates.pricedOn ? 'etfNextInsideSourceIssuerPriced' : 'etfNextInsideSourceIssuer', dates)
          : t(dates.pricedOn ? 'etfNextInsideSourceSecPriced' : 'etfNextInsideSourceSec', dates)}
      </p>
    </>
  );
}
