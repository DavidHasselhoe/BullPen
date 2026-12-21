import type { TFunction } from 'i18next';
import type { CompareCompany } from './fetch-compare-company';
import type { VerdictRow } from './verdict';

/**
 * Compare's headline and Bull's note, worked out from the verdict rows. Fixed
 * rules over real numbers, never a model: the server renders them into the
 * crawlable pair pages.
 */

/** What to say first when a company is ahead on several things. Size last: big is not better. */
const ORDER = ['profit', 'price', 'dividend', 'growth', 'health', 'size'];

/** Who is ahead on what, most telling first. Two things for the company ahead on most, one for the others, so it stays a headline. */
export function headlineWins(rows: VerdictRow[]): Array<{ name: string; keys: string[] }> {
  const wins = new Map<string, { name: string; keys: string[] }>();
  for (const key of ORDER) {
    const lead = rows.find((r) => r.key === key)?.values.find((v) => v.leads);
    if (!lead) continue;
    const w = wins.get(lead.ticker);
    if (w) w.keys.push(key);
    else wins.set(lead.ticker, { name: lead.name, keys: [key] });
  }
  const list = [...wins.values()];
  const most = Math.max(0, ...list.map((w) => w.keys.length));
  const ahead = list.filter((w) => w.keys.length === most);
  return list.slice(0, 3).map((w) => ({ name: w.name, keys: w.keys.slice(0, ahead.length === 1 && ahead[0] === w ? 2 : 1) }));
}

/** "Coca-Cola keeps more profit. PepsiCo costs less and pays a bigger dividend." One sentence per company. */
export function headlineSentences(rows: VerdictRow[], count: number, t: TFunction): string[] {
  const context = count === 2 ? 'pair' : 'group';
  const wins = headlineWins(rows);
  if (wins.length === 0) return [t(rows.length ? 'cmpNextTooClose' : 'cmpNextNoRows', { context })];
  return wins.map(({ name, keys }) => {
    const [a, b] = keys.map((k) => t(`cmpNextSay_${k}`, { context }));
    return b ? t('cmpNextSayTwo', { name, a, b }) : t('cmpNextSayOne', { name, a });
  });
}

/** What the profit and price rows mean in money: out of each $1 sold, and for each $1 of profit. Null without them. */
export function bullNote(companies: CompareCompany[], t: TFunction): string | null {
  const ranked = (value: (c: CompareCompany) => number | null | undefined) =>
    companies
      .flatMap((c) => { const v = value(c); return v != null && Number.isFinite(v) ? [{ name: c.name, v: Math.round(v) }] : []; })
      .sort((x, y) => y.v - x.v);
  const out: string[] = [];

  const profit = ranked((c) => c.metrics.netMargin);
  const [top, low] = [profit[0], profit.at(-1)];
  if (profit.length >= 2 && top.v > 0) {
    const key = low!.v < 0 ? 'cmpNextNoteProfitLoss' : 'cmpNextNoteProfit';
    out.push(t(key, { a: top.name, av: `${top.v}¢`, b: low!.name, bv: `${Math.abs(low!.v)}¢` }));
  }
  const price = ranked((c) => (c.market?.peRatio != null && c.market.peRatio > 0 ? c.market.peRatio : null));
  const [dear, cheap] = [price[0], price.at(-1)];
  if (price.length >= 2 && dear.v !== cheap!.v) {
    const key = out.length && dear.name === top.name ? 'cmpNextNotePriceAlso' : 'cmpNextNotePrice';
    out.push(t(key, { context: companies.length === 2 ? 'pair' : 'group', a: dear.name, av: `$${dear.v}`, b: cheap!.name, bv: `$${cheap!.v}` }));
  }
  return out.length ? out.join(' ') : null;
}

// Runnable check: npx tsx lib/compare/headline.ts
if (typeof process !== 'undefined' && process.argv[1]?.endsWith('headline.ts')) {
  const rows = (o: Record<string, string | null>) =>
    Object.entries(o).map(([key, lead]) => ({ key, label: '', headline: '', values: ['A', 'B'].map((n) => ({ ticker: n, name: n, text: '', unit: null, leads: n === lead })) }));
  const eq = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };
  // KO and PEP on 2026-12-21: A ahead on health and profit, B on size, price and dividend, growth a tie.
  eq(headlineWins(rows({ health: 'A', size: 'B', profit: 'A', growth: null, price: 'B', dividend: 'B' })), [{ name: 'A', keys: ['profit'] }, { name: 'B', keys: ['price', 'dividend'] }]);
  eq(headlineWins(rows({ health: 'A', size: 'A', profit: 'A' })), [{ name: 'A', keys: ['profit', 'health'] }]);
  eq(headlineWins(rows({ health: 'A', size: 'B' })), [{ name: 'A', keys: ['health'] }, { name: 'B', keys: ['size'] }]);
  eq(headlineWins(rows({ health: null, size: null })), []);
  console.log('compare headline ok');
}
