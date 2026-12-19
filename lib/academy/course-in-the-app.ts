/**
 * Where a course's ideas show up on a page the reader already has, for Bull's
 * note on the new Academy home: "This course explains P/E. You own NVIDIA: its
 * page shows it." Written by hand; a course with no row gets no note.
 *
 * `stock`: the note names the reader's biggest stock and links its page.
 * `holdings`: the note links My Holdings (the course is about the whole portfolio).
 * The key picks the sentence, `academyNextBull_<key>` in the academy namespace.
 */
export type CourseInApp = { key: string; on: 'stock' | 'holdings' };

const ROWS: Record<string, CourseInApp> = {
  'what-is-a-stock': { key: 'owning', on: 'stock' },
  'reading-a-stock-price': { key: 'move', on: 'stock' },
  'reading-a-stock-quote': { key: 'quote', on: 'stock' },
  'reading-charts': { key: 'chart', on: 'stock' },
  'company-fundamentals': { key: 'fundamentals', on: 'stock' },
  'portfolio-diversification': { key: 'mix', on: 'holdings' },
  'dividends-income': { key: 'dividends', on: 'stock' },
  valuation: { key: 'valuation', on: 'stock' },
  'financial-statements': { key: 'statements', on: 'stock' },
  'earnings-reports-calls': { key: 'earnings', on: 'stock' },
  'dividend-investing-deep-dive': { key: 'dividends', on: 'stock' },
  'technical-analysis-basics': { key: 'chart', on: 'stock' },
  'portfolio-risk': { key: 'risk', on: 'holdings' },
};

export function courseInApp(slug: string): CourseInApp | null {
  return ROWS[slug] ?? null;
}
