import type { TFunction } from 'i18next';
import type { HeatmapStock } from '@/app/api/tools/heatmap/route';
import type { Session } from '@/app/api/market/heatmap/stream/route';
import { MOVE_SCALE, pctFromHigh, type ColorBy, type Timeframe } from '@/lib/heatmap/layout';

/** What the old and the new Heatmap page share: the live stock, its figures in words, and the colour scale's labels. */

export type HeatmapMode = 'sp500' | 'my-stocks';

/** A snapshot stock with the live stream's numbers merged over it. */
export interface LiveStock extends HeatmapStock {
  volume?: number;
  /** The move over the chosen timeframe (today's change for 1D); null when there is no base close. */
  move: number | null;
}

export const TIMEFRAMES: Timeframe[] = ['1D', '1W', '1M', 'YTD'];

export function moveOver(tf: Timeframe, s: HeatmapStock): number | null {
  if (tf === '1D') return s.change;
  const base = s.closes?.[tf];
  return base && base > 0 && s.price > 0 ? (s.price / base - 1) * 100 : null;
}

// ─── Formatting ─────────────────────────────────────────────────────────────

export const MINUS = '−';

export function fmtSignedPct(v: number, digits = 2): string {
  const s = Math.abs(v).toFixed(digits);
  if (Number(s) === 0) return `${(0).toFixed(digits)}%`;
  return `${v > 0 ? '+' : MINUS}${s}%`;
}

export function fmtUsd(v: number): string {
  return `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function fmtSignedUsd(v: number): string {
  return `${v >= 0 ? '+' : MINUS}${fmtUsd(Math.abs(v))}`;
}

export function fmtVolume(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(0)}K`;
  return v.toString();
}

/** Date-only value: noon UTC so no time zone shifts the day. */
export function fmtDay(d: string, lang: string, weekday = true): string {
  return new Date(`${d}T12:00:00Z`).toLocaleDateString(lang, {
    weekday: weekday ? 'short' : undefined,
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

/** The API only sends dates up to 7 days out; a cached board can hold one already past. */
export function reportsSoon(s: HeatmapStock, today: string): boolean {
  return !!s.earningsDate && s.earningsDate >= today;
}

/** The value a tile prints for the chosen Color by metric. '' when there is none. */
export function tileValue(mode: ColorBy, s: LiveStock, t: TFunction): string {
  switch (mode) {
    case 'today':
      return s.move == null ? '' : fmtSignedPct(s.move);
    case 'high': {
      const d = pctFromHigh(s);
      if (d == null) return '';
      if (d > -0.5) return t('heatmapAtHigh', 'At high');
      return `${MINUS}${Math.abs(d).toFixed(Math.abs(d) < 10 ? 1 : 0)}%`;
    }
    case 'health':
      return s.healthScore == null ? '' : String(Math.round(s.healthScore));
    case 'yield':
      return `${((s.dividendYield ?? 0) * 100).toFixed(1)}%`;
    case 'pe':
      return s.pe == null || s.pe <= 0 ? '' : s.pe.toFixed(0);
  }
}

/** One plain sentence about the chosen metric, for the tooltip and the phone card. */
export function metricSentence(mode: ColorBy, s: LiveStock, t: TFunction, tf: Timeframe): string | null {
  switch (mode) {
    case 'today': {
      if (tf === '1D') return null;
      if (s.move == null) return t('heatmapNoBaseClose', 'No closing price on file for the start of this period');
      const pct = fmtSignedPct(s.move);
      if (tf === '1W') return t('heatmapMove1W', 'Past week: {{pct}}', { pct });
      if (tf === '1M') return t('heatmapMove1M', 'Past month: {{pct}}', { pct });
      return t('heatmapMoveYTD', 'Year to date: {{pct}}', { pct });
    }
    case 'high': {
      const d = pctFromHigh(s);
      if (d == null) return t('heatmapNoHighData', 'No 52-week high on file');
      if (d > -0.5) return t('heatmapNearHigh', 'At its 52-week high');
      return t('heatmapBelowHigh', '{{pct}}% below its 52-week high', {
        pct: Math.abs(d).toFixed(1),
      });
    }
    case 'health':
      return s.healthScore == null
        ? t('heatmapHealthNotRated', 'Health Score: not rated')
        : t('heatmapHealthValue', 'Health Score: {{score}} of 100', {
            score: Math.round(s.healthScore),
          });
    case 'yield':
      return (s.dividendYield ?? 0) > 0
        ? t('heatmapYieldValue', 'Dividend yield: {{pct}}%', {
            pct: ((s.dividendYield ?? 0) * 100).toFixed(2),
          })
        : t('heatmapNoDividend', 'Pays no dividend');
    case 'pe':
      return s.pe == null || s.pe <= 0
        ? t('heatmapNoPe', 'No P/E: losing money, or no data')
        : t('heatmapPeValue', 'P/E ratio: {{pe}}', { pe: s.pe.toFixed(1) });
  }
}

export function sessionLabel(session: Session, t: TFunction): string | null {
  if (session === 'pre') return t('heatmapPreMarket', 'Pre-Market');
  if (session === 'post') return t('heatmapPostMarket', 'After-Hours');
  return null;
}

export type MarkKind = 'owned' | 'earnings';

export interface SectorView {
  name: string;
  change: number;
  stocks: LiveStock[];
}

/** Market-cap weighted move, over the stocks that have one. */
export function capWeighted(stocks: LiveStock[]): number {
  let cap = 0;
  let sum = 0;
  for (const s of stocks) {
    if (s.move == null) continue;
    cap += s.marketCap;
    sum += s.marketCap * s.move;
  }
  return cap > 0 ? sum / cap : 0;
}

export function colorByOptions(t: TFunction): { value: ColorBy; label: string }[] {
  return [
    { value: 'today', label: t('heatmapColorToday', 'Price move') },
    {
      value: 'high',
      label: t('heatmapColorHigh', 'Distance from 52-week high'),
    },
    { value: 'health', label: t('heatmapColorHealth', 'Health Score') },
    { value: 'yield', label: t('heatmapColorYield', 'Dividend yield') },
    { value: 'pe', label: t('heatmapColorPe', 'P/E ratio') },
  ];
}

/** The colour bar under a map: its labels, its colours, what an uncoloured box means, and one line on the metric. */
export function legendScale(t: TFunction, colorBy: ColorBy, tf: Timeframe, fill: (score: number) => string) {
  const scale: Record<ColorBy, { labels: [string, string, string]; from: number; missing?: string }> = {
    today: {
      labels: [`${MINUS}${MOVE_SCALE[tf]}%`, '0%', `+${MOVE_SCALE[tf]}%`],
      from: -1,
      missing: tf === '1D' ? undefined : t('heatmapLegendNoData', 'No data'),
    },
    high: {
      labels: [
        t('heatmapLegend30Below', '30% below'),
        t('heatmapLegend15Below', '15% below'),
        t('heatmapAtHigh', 'At high'),
      ],
      from: -1,
      missing: t('heatmapLegendNoData', 'No data'),
    },
    health: {
      labels: ['35', '60', '85+'],
      from: -1,
      missing: t('heatmapLegendNotRated', 'Not rated'),
    },
    yield: { labels: ['0%', '2%', '4%+'], from: 0 },
    pe: {
      labels: ['40+', '25', '10'],
      from: -1,
      missing: t('heatmapLegendNoPe', 'No P/E'),
    },
  };
  const { labels, from, missing } = scale[colorBy];
  const stops = [from, (from + 1) / 2, 1].flatMap((v, i, arr) =>
    i < arr.length - 1 ? [fill(v), fill((v + arr[i + 1]) / 2)] : [fill(v)]
  );

  const hint: Record<ColorBy, string> = {
    today: {
      '1D': t('heatmapHintToday', 'How much each stock has moved since the last close.'),
      '1W': t('heatmapHint1W', 'How much each stock has moved over the past five trading days.'),
      '1M': t('heatmapHint1M', 'How much each stock has moved over the past month of trading.'),
      YTD: t('heatmapHintYTD', 'How much each stock has moved since the last close of last year.'),
    }[tf],
    high: t('heatmapHintHigh', 'How far each stock sits below its highest price of the past year.'),
    health: t('heatmapHintHealth', "BullPen's 0 to 100 score of a company's finances. Higher is healthier."),
    yield: t('heatmapHintYield', 'Yearly dividends as a share of the stock price.'),
    pe: t('heatmapHintPe', 'Price compared with a year of profit. A lower P/E reads as cheaper.'),
  };

  return { labels, stops, missing, hint: hint[colorBy] };
}

// Fixed GICS order so the list does not jump as prices move.
export const SECTOR_ORDER = [
  'Information Technology',
  'Health Care',
  'Financials',
  'Consumer Discretionary',
  'Industrials',
  'Communication Services',
  'Consumer Staples',
  'Energy',
  'Real Estate',
  'Materials',
  'Utilities',
];
