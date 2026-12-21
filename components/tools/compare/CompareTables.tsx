'use client';

import { Fragment, useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { ArrowRightIcon } from '@/components/icons/arrow';
import { CheckIcon } from '@/components/icons/check';
import { ChevronDownIcon } from '@/components/icons/chevron';
import type { CompareCompany } from '@/lib/compare/fetch-compare-company';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { ClampedText } from '@/components/ui/ClampedText';
import { fmtShortDate, fmtMonthLabel, monthKeyOf } from '@/lib/dates/calendar-format';
import { cn } from '@/lib/utils';

/** What sits under the answer on Compare, old look and new: what each company does, every number explained, and the years. */

function usd(n: number | null, na: string): string {
  if (n == null) return na;
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  return `${sign}$${abs.toFixed(2)}`;
}
const pct = (n: number | null, na: string) => (n == null ? na : `${n.toFixed(1)}%`);

/** The period a company's financial figures cover. TTM and fiscal-year figures differ, so the page always says which. */
export function basisLabel(c: CompareCompany, t: TFunction): string | null {
  const b = c.metricsBasis;
  if (!b) return null;
  return b.kind === 'ttm'
    ? t('compareBasisTtm', { date: fmtMonthLabel(monthKeyOf(b.through)) })
    : t('compareBasisFy', { year: b.year });
}

function formatFiscalYearEnd(fye: string): string {
  const [month, day] = fye.split('-');
  const m = parseInt(month, 10) - 1;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return m >= 0 && m < 12 && day ? `${months[m]} ${parseInt(day, 10)}` : fye;
}

/** better: which direction is "ahead". 'none' rows (assets, equity, EPS, market value) are facts, not a contest. */
type Row = {
  key: string;
  label: string;
  get: (c: CompareCompany) => number | null;
  format: (n: number | null) => string;
  better: 'higher' | 'lower' | 'none';
  /** Percent-point gap ("+18.9 pts") rather than a dollar gap. */
  isPct?: boolean;
};

/** Each row's glossary page, linked under the table: the pair pages are the
 *  only crawlable route from a comparison to what its numbers mean. */
const GLOSSARY_SLUG: Record<string, string> = {
  healthScore: 'health', marketCap: 'market-cap', peRatio: 'p-e', dividendYield: 'dividend-yield',
  grossMargin: 'gross-margin', operatingMargin: 'operating-margin', netMargin: 'profit-margin', epsDiluted: 'eps-diluted',
  revenueGrowth: 'rev-growth', revenue: 'revenue', netIncome: 'net-income', freeCashFlow: 'free-cash-flow',
  totalAssets: 'total-assets', shareholdersEquity: 'stockholders-equity',
};

function getGroups(t: TFunction, na: string): Array<{ name: string; rows: Row[] }> {
  const m = (k: keyof CompareCompany['metrics']) => (c: CompareCompany) => c.metrics[k];
  return [
    {
      name: t('compareGroupToday'),
      rows: [
        { key: 'healthScore', label: t('compareMetricHealthScoreLabel'), get: (c) => c.market?.healthScore ?? null, format: (n) => (n == null ? na : `${Math.round(n)}/100`), better: 'higher' },
        { key: 'marketCap', label: t('compareMetricMarketCapLabel'), get: (c) => c.market?.marketCap ?? null, format: (n) => usd(n, na), better: 'none' },
        { key: 'peRatio', label: t('compareMetricPeRatioLabel'), get: (c) => (c.market?.peRatio != null && c.market.peRatio > 0 ? c.market.peRatio : null), format: (n) => (n == null ? na : n.toFixed(1)), better: 'lower' },
        { key: 'dividendYield', label: t('compareMetricDividendYieldLabel'), get: (c) => (c.market?.dividendYield != null ? c.market.dividendYield * 100 : null), format: (n) => (n == null ? t('compareVerdictDividendNone') : `${n.toFixed(2)}%`), better: 'higher', isPct: true },
      ],
    },
    {
      name: t('compareGroupProfitability'),
      rows: [
        { key: 'grossMargin', label: t('compareMetricGrossMarginLabel'), get: m('grossMargin'), format: (n) => pct(n, na), better: 'higher', isPct: true },
        { key: 'operatingMargin', label: t('compareMetricOperatingMarginLabel'), get: m('operatingMargin'), format: (n) => pct(n, na), better: 'higher', isPct: true },
        { key: 'netMargin', label: t('compareMetricNetMarginLabel'), get: m('netMargin'), format: (n) => pct(n, na), better: 'higher', isPct: true },
        // Not a contest: EPS depends on how many shares each company has.
        { key: 'epsDiluted', label: t('compareMetricEpsDilutedLabel'), get: m('epsDiluted'), format: (n) => (n == null ? na : `$${n.toFixed(2)}`), better: 'none' },
      ],
    },
    {
      name: t('compareGroupGrowth'),
      rows: [
        { key: 'revenueGrowth', label: t('compareMetricRevenueGrowthLabel'), get: m('revenueGrowth'), format: (n) => (n == null ? na : `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`), better: 'higher', isPct: true },
      ],
    },
    {
      name: t('compareGroupScale'),
      rows: [
        { key: 'revenue', label: t('compareMetricRevenueLabel'), get: m('revenue'), format: (n) => usd(n, na), better: 'higher' },
        { key: 'netIncome', label: t('compareMetricNetIncomeLabel'), get: m('netIncome'), format: (n) => usd(n, na), better: 'higher' },
        { key: 'freeCashFlow', label: t('compareMetricFreeCashFlowLabel'), get: m('freeCashFlow'), format: (n) => usd(n, na), better: 'higher' },
        { key: 'totalAssets', label: t('compareMetricTotalAssetsLabel'), get: m('totalAssets'), format: (n) => usd(n, na), better: 'none' },
        { key: 'shareholdersEquity', label: t('compareMetricShareholdersEquityLabel'), get: m('shareholdersEquity'), format: (n) => usd(n, na), better: 'none' },
      ],
    },
  ];
}

/** Gap between two values, named by who is ahead: "MSFT +18.9 pts". */
function gapText(row: Row, a: CompareCompany, b: CompareCompany, t: TFunction): string | null {
  const va = row.get(a);
  const vb = row.get(b);
  if (va == null || vb == null) return null;
  if (va === vb) return t('compareSameValue');
  const [hi, lo, who] = va > vb ? [va, vb, a] : [vb, va, b];
  const d = hi - lo;
  const diff = row.isPct
    ? `+${d.toFixed(1)} pts`
    : row.key === 'peRatio' || row.key === 'healthScore'
      ? `+${row.key === 'peRatio' ? d.toFixed(1) : Math.round(d)}`
      : row.key === 'epsDiluted'
        ? `+$${d.toFixed(2)}`
        : `+${usd(d, '')}`;
  return t('compareAheadBy', { ticker: who.ticker, diff });
}

function aheadIndex(row: Row, companies: CompareCompany[]): number | null {
  if (row.better === 'none') return null;
  const vals = companies.map((c, i) => ({ v: row.get(c), i })).filter((x): x is { v: number; i: number } => x.v != null);
  if (vals.length < 2) return null;
  vals.sort((x, y) => (row.better === 'higher' ? y.v - x.v : x.v - y.v));
  return vals[0].v === vals[1].v ? null : vals[0].i;
}

function definitionKeys(key: string): [string, string] {
  const cap = key.charAt(0).toUpperCase() + key.slice(1);
  return [`compareMetric${cap}Definition`, `compareMetric${cap}WhyMatters`];
}

/** What each company actually does, then a way into its full page. */
export function CompanyCards({ companies }: { companies: CompareCompany[] }) {
  const { t } = useTranslation('tools');
  return (
    <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))' }}>
      {companies.map((c) => (
        <div key={c.ticker} className="flex flex-col rounded-xl border border-border/60 bg-card p-5">
          <div className="flex items-center gap-3">
            <CompanyLogo name={c.name} ticker={c.ticker} logoUrl={c.logo_url} size={40} />
            <div className="min-w-0">
              <p className="font-medium text-foreground">{c.name}</p>
              <p className="font-mono text-xs text-muted-foreground">{c.ticker}</p>
            </div>
          </div>
          {(c.sector || c.industry || c.fiscal_year_end) && (
            <p className="mt-3 text-xs text-muted-foreground">
              {[c.sector, c.industry].filter(Boolean).join(' · ')}
              {c.fiscal_year_end && (
                <span className="block">{t('compareFiscalYearEnds', { date: formatFiscalYearEnd(c.fiscal_year_end) })}</span>
              )}
            </p>
          )}
          {c.description?.trim() && (
            <ClampedText lines={3} className="mt-3" textClassName="text-sm leading-relaxed text-muted-foreground">
              {c.description.trim()}
            </ClampedText>
          )}
          {c.fx && (
            <p className="mt-3 text-xs text-muted-foreground">
              {t('compareConvertedNote', { from: c.fx.from, rate: c.fx.rate.toFixed(2), date: fmtShortDate(c.fx.date) })}
            </p>
          )}
          <Link
            href={`/stock/${c.ticker}`}
            className="group mt-auto inline-flex min-h-11 items-center gap-1.5 pt-3 text-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          >
            {t('compareOpenStockPage', { name: c.name })}
            <ArrowRightIcon className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </Link>
        </div>
      ))}
    </div>
  );
}

/** The numbers behind the answer. The metric column stays pinned while the companies scroll sideways on a phone. */
export function NumbersTable({ companies }: { companies: CompareCompany[] }) {
  const { t } = useTranslation('tools');
  const na = t('compareDataUnavailable');
  const groups = getGroups(t, na);
  const two = companies.length === 2;
  const colCount = 1 + companies.length + (two ? 1 : 0);
  const [openRow, setOpenRow] = useState<string | null>(null);
  return (
    <>
      <div className="overflow-x-auto rounded-xl border border-border/60 bg-card">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-border/60">
              <th scope="col" className="sticky left-0 z-10 bg-card px-2 py-3 text-left font-medium text-muted-foreground sm:px-4">
                <span className="sr-only">{t('compareMetricColumnHeader')}</span>
              </th>
              {companies.map((c) => (
                <th key={c.ticker} scope="col" className="min-w-[5.5rem] px-2.5 py-3 text-right align-bottom font-semibold sm:min-w-[6.5rem] sm:px-4">
                  <Link href={`/stock/${c.ticker}`} className="font-mono hover:underline">{c.ticker}</Link>
                  {basisLabel(c, t) && (
                    <span className="block text-xs font-normal text-muted-foreground">{basisLabel(c, t)}</span>
                  )}
                </th>
              ))}
              {two && (
                <th scope="col" className="hidden min-w-[8rem] px-4 py-3 text-right align-bottom font-medium text-muted-foreground sm:table-cell">
                  {t('compareDifferenceColumnHeader')}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <Fragment key={g.name}>
                <tr className="bg-muted/40">
                  <th scope="colgroup" colSpan={colCount} className="sticky left-0 px-4 py-2 text-left text-xs font-semibold text-muted-foreground">
                    {g.name}
                  </th>
                </tr>
                {g.rows.map((row) => {
                  const ahead = aheadIndex(row, companies);
                  const [defKey, whyKey] = definitionKeys(row.key);
                  const open = openRow === row.key;
                  const panelId = `compare-def-${row.key}`;
                  return (
                    <Fragment key={row.key}>
                      <tr className="border-b border-border/40">
                        <th scope="row" className="sticky left-0 z-10 bg-card px-1 py-1 text-left font-normal sm:px-2">
                          <button
                            type="button"
                            aria-expanded={open}
                            aria-controls={panelId}
                            onClick={() => setOpenRow(open ? null : row.key)}
                            className="flex min-h-11 w-full min-w-[7rem] items-center gap-1.5 rounded-md px-2 text-left sm:min-w-[9rem] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span>{row.label}</span>
                            <ChevronDownIcon className={cn('h-3.5 w-3.5 shrink-0 transition-transform duration-200', open && 'rotate-180')} aria-hidden />
                            <span className="sr-only">{t('compareShowExplanation', { label: row.label })}</span>
                          </button>
                        </th>
                        {companies.map((c, i) => (
                          <td
                            key={c.ticker}
                            className={cn(
                              'px-2.5 py-2 text-right font-mono tabular-nums sm:px-4',
                              ahead === i ? 'font-semibold text-foreground' : 'text-muted-foreground'
                            )}
                          >
                            <span className="inline-flex items-center justify-end gap-1">
                              {ahead === i && (
                                <>
                                  <CheckIcon className="h-3.5 w-3.5" aria-hidden />
                                  <span className="sr-only">{t('compareHigherMarker')}:</span>
                                </>
                              )}
                              {row.format(row.get(c))}
                            </span>
                          </td>
                        ))}
                        {two && (
                          <td className="hidden whitespace-nowrap px-4 py-2 text-right font-mono tabular-nums text-muted-foreground sm:table-cell">
                            {gapText(row, companies[0], companies[1], t) ?? na}
                          </td>
                        )}
                      </tr>
                      {open && (
                        <tr id={panelId} className="border-b border-border/40 bg-muted/20">
                          <td colSpan={colCount} className="px-4 py-3">
                            <div className="sticky left-4 max-w-[min(65ch,calc(100vw-4rem))] space-y-1.5 text-sm text-muted-foreground">
                              <p>{t(defKey)}</p>
                              <p>
                                <span className="font-medium text-foreground">{t('compareWhyItMattersLabel')}</span> {t(whyKey)}
                              </p>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        {t('compareGlossaryLabel')}{' '}
        {groups.flatMap((g) => g.rows).filter((row) => GLOSSARY_SLUG[row.key]).map((row, i) => (
          <Fragment key={row.key}>
            {i > 0 && ', '}
            <Link href={`/glossary/${GLOSSARY_SLUG[row.key]}`} className="underline-offset-2 transition-colors hover:text-foreground hover:underline">
              {row.label}
            </Link>
          </Fragment>
        ))}
      </p>
    </>
  );
}

/** The fiscal years the history table shows, newest first. */
export const historyYears = (companies: CompareCompany[]) =>
  Array.from(new Set(companies.flatMap((c) => c.history.map((h) => h.fiscalYear)))).sort((a, b) => b - a).slice(0, 6);

/** Year by year, straight from the annual reports. */
export function HistoryTable({ companies }: { companies: CompareCompany[] }) {
  const { t } = useTranslation('tools');
  const na = t('compareDataUnavailable');
  const years = historyYears(companies);
  return (
    <div className="overflow-x-auto rounded-xl border border-border/60 bg-card">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border/60">
            <th scope="col" className="sticky left-0 z-10 bg-card px-2 py-3 text-left font-medium text-muted-foreground sm:px-4">
              {t('compareYearColumnHeader')}
            </th>
            {companies.flatMap((c) => [
              <th key={`${c.ticker}-rev`} scope="col" className="px-2 py-3 text-right font-mono text-xs font-semibold sm:min-w-[6.5rem] sm:px-4">
                {t('compareTickerRevHeader', { ticker: c.ticker })}
              </th>,
              <th key={`${c.ticker}-eps`} scope="col" className="px-2 py-3 text-right font-mono text-xs font-semibold sm:min-w-[5.5rem] sm:px-4">
                {t('compareTickerEpsHeader', { ticker: c.ticker })}
              </th>,
            ])}
          </tr>
        </thead>
        <tbody>
          {years.map((year) => (
            <tr key={year} className="border-b border-border/40 last:border-0">
              <th scope="row" className="sticky left-0 z-10 bg-card px-2 py-2.5 text-left font-mono font-normal text-muted-foreground sm:px-4">
                FY{year}
              </th>
              {companies.flatMap((c) => {
                const h = c.history.find((x) => x.fiscalYear === year);
                return [
                  <td key={`${c.ticker}-rev`} className="px-2 py-2.5 text-right font-mono tabular-nums sm:px-4">{usd(h?.revenue ?? null, na)}</td>,
                  <td key={`${c.ticker}-eps`} className="px-2 py-2.5 text-right font-mono tabular-nums sm:px-4">
                    {h?.epsDiluted != null ? `$${h.epsDiluted.toFixed(2)}` : na}
                  </td>,
                ];
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
