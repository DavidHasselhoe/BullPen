/**
 * The new screener's sentence (direction A, 2026-12-18): every filter that is
 * on becomes one plain phrase, "pay at least 2.5% a year", "are in good
 * health". Pure, so `npx tsx scripts/test-screener-sentence.ts` checks it.
 * The phrases are i18n keys in 'tools' (scrNextCond_*); this file only picks
 * the key and its values.
 */

export type FilterValues = Record<string, string>;

export type CondId = 'sector' | 'industry' | 'health' | 'divYield' | 'revenueGrowth' | 'profitMargin' | 'pe' | 'pb' | 'marketCap' | 'beta' | 'week52';

export interface Cond {
  id: CondId;
  /** The filter keys this phrase stands for; clearing them removes it. */
  keys: string[];
  /** i18n key in 'tools'. */
  key: string;
  values: Record<string, string>;
}

/** The range filters in the order the sentence reads them. */
export const RANGES: { id: Exclude<CondId, 'sector' | 'industry'>; min: string; max: string; unit?: '$B' | '%' }[] = [
  { id: 'health', min: 'healthScoreMin', max: 'healthScoreMax' },
  { id: 'divYield', min: 'divYieldMin', max: 'divYieldMax', unit: '%' },
  { id: 'revenueGrowth', min: 'revenueGrowthMin', max: 'revenueGrowthMax', unit: '%' },
  { id: 'profitMargin', min: 'profitMarginMin', max: 'profitMarginMax', unit: '%' },
  { id: 'pe', min: 'peMin', max: 'peMax' },
  { id: 'pb', min: 'pbMin', max: 'pbMax' },
  { id: 'marketCap', min: 'marketCapMin', max: 'marketCapMax', unit: '$B' },
  { id: 'beta', min: 'betaMin', max: 'betaMax' },
  { id: 'week52', min: 'week52ChangeMin', max: 'week52ChangeMax', unit: '%' },
];

/** Ranges that read better as words: the sidebar's own bands, "are in good health". */
const NAMED: Partial<Record<CondId, { min?: string; max?: string; name: string }[]>> = {
  health: [
    { min: '85', name: 'strong' },
    { min: '70', max: '84', name: 'good' },
    { min: '70', name: 'goodPlus' },
    { min: '55', max: '69', name: 'fair' },
    { max: '54', name: 'weak' },
  ],
  divYield: [{ min: '0.01', name: 'any' }],
  revenueGrowth: [{ min: '0.01', name: 'any' }],
  profitMargin: [{ min: '0.01', name: 'any' }],
  beta: [{ max: '0.8', name: 'calm' }, { min: '0.8', max: '1.2', name: 'market' }, { min: '1.2', name: 'swingy' }],
};

const fmt = (v: string, unit?: '$B' | '%') => (!v ? '' : unit === '$B' ? `$${v}B` : unit === '%' ? `${v}%` : v);

export function conditions(f: FilterValues): Cond[] {
  const out: Cond[] = [];
  if (f.sector) out.push({ id: 'sector', keys: ['sector', 'industry'], key: 'scrNextCond_sector', values: { name: f.sector } });
  if (f.industry) out.push({ id: 'industry', keys: ['industry'], key: 'scrNextCond_industry', values: { name: f.industry } });
  for (const r of RANGES) {
    const min = f[r.min] ?? '';
    const max = f[r.max] ?? '';
    if (!min && !max) continue;
    const keys = [r.min, r.max];
    const named = NAMED[r.id]?.find((n) => (n.min ?? '') === min && (n.max ?? '') === max);
    if (named) { out.push({ id: r.id, keys, key: `scrNextCond_${r.id}_${named.name}`, values: {} }); continue; }
    const kind = min && max ? 'range' : min ? 'min' : 'max';
    out.push({ id: r.id, keys, key: `scrNextCond_${r.id}_${kind}`, values: { min: fmt(min, r.unit), max: fmt(max, r.unit) } });
  }
  return out;
}

/** The table's sort for each condition, and the columns that show it. Adding a condition brings these in. */
export const COND_VIEW: Record<CondId, { sort?: [string, 'asc' | 'desc']; columns: string[] }> = {
  sector: { columns: [] },
  industry: { columns: [] },
  health: { sort: ['health_score', 'desc'], columns: ['health_score'] },
  divYield: { sort: ['dividend_yield', 'desc'], columns: ['dividend_yield', 'payout_ratio'] },
  revenueGrowth: { sort: ['revenue_growth_yoy', 'desc'], columns: ['revenue_growth_yoy'] },
  profitMargin: { sort: ['profit_margin', 'desc'], columns: ['profit_margin'] },
  pe: { sort: ['pe_ratio', 'asc'], columns: ['pe_ratio'] },
  pb: { sort: ['pb_ratio', 'asc'], columns: ['pb_ratio'] },
  marketCap: { columns: ['market_cap'] },
  beta: { sort: ['beta', 'asc'], columns: ['beta'] },
  week52: { columns: ['week52_high', 'week52_low'] },
};

export const DEFAULT_SORT: [string, 'asc' | 'desc'] = ['market_cap', 'desc'];

/** The sorts the sentence can say in words ("highest pay first"). Any other is "sorted by <column>". */
export const SORTS: [string, 'asc' | 'desc'][] = [
  ['market_cap', 'desc'],
  ['health_score', 'desc'],
  ['dividend_yield', 'desc'],
  ['revenue_growth_yoy', 'desc'],
  ['pe_ratio', 'asc'],
  ['profit_margin', 'desc'],
  ['change_pct', 'desc'],
  ['change_pct', 'asc'],
];

export const sortKeyOf = ([key, dir]: [string, 'asc' | 'desc']) =>
  SORTS.some(([k, d]) => k === key && d === dir) ? `scrNextSort_${key}_${dir}` : null;

/** Which headline the answer takes. Two conditions still read as one sentence; three and up are counted. */
export function headlineKind(count: number, conds: number): 'none' | 'one' | 'both' | 'all' | 'list' | 'many' {
  if (count === 0) return 'none';
  if (count === 1) return 'one';
  if (conds === 0) return count === 2 ? 'both' : 'all';
  return conds <= 2 ? 'list' : 'many';
}
