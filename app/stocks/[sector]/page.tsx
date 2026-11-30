import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Logo } from '@/components/landing/Atoms';
import { Footer } from '@/components/landing/Footer';
import { BreadcrumbJsonLd } from '@/components/seo/JsonLd';
import { getSectorDetail, getStockDirectory, SECTOR_PAGE_KEYS, type SectorStockRow } from '@/lib/market-data/stock-directory';
import '@/components/landing/landing-styles.css';

/**
 * /stocks/<sector>: one sector's S&P 500 and Nasdaq-100 companies with their
 * size, P/E, dividend yield and Health Score, and a few sector-level numbers.
 * /stocks lists the same names; this page is the answer to "technology
 * stocks" with something to compare, and the "See all" link under every
 * stock page's sector row. screener_stats only: a crawl costs no credits.
 */

type Props = { params: Promise<{ sector: string }> };

export function generateStaticParams() {
  return SECTOR_PAGE_KEYS.map((sector) => ({ sector }));
}

const MONO = 'var(--font-geist-mono), ui-monospace, monospace';

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const bigUsd = (v: number) => `$${new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v)}`;
const bigUsdWords = (v: number) => `$${new Intl.NumberFormat('en-US', { notation: 'compact', compactDisplay: 'long', maximumFractionDigits: 1 }).format(v)}`;
const pct = (v: number) => new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 }).format(v);
const one = (v: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(v);

/** Yahoo's "Software - Infrastructure" reads as a dash mid-sentence: "infrastructure software". */
const industryLabel = (name: string) => name.toLowerCase().replace(/^(.+?) - (.+)$/, '$2 $1');

function summarize(rows: SectorStockRow[]) {
  const payers = rows.filter((r) => (r.dividendYield ?? 0) > 0);
  const industries = new Map<string, number>();
  for (const r of rows) if (r.industry) industries.set(r.industry, (industries.get(r.industry) ?? 0) + 1);
  return {
    totalCap: rows.reduce((n, r) => n + (r.marketCap ?? 0), 0),
    medianPe: median(rows.flatMap((r) => (r.pe != null ? [r.pe] : []))),
    medianHealth: median(rows.flatMap((r) => (r.healthScore != null ? [r.healthScore] : []))),
    payers: payers.length,
    medianYield: median(payers.map((r) => r.dividendYield!)),
    topIndustries: [...industries].sort((a, b) => b[1] - a[1]).slice(0, 4),
    healthiest: rows.filter((r) => r.healthScore != null).sort((a, b) => b.healthScore! - a.healthScore! || (b.marketCap ?? 0) - (a.marketCap ?? 0)).slice(0, 5),
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { sector: key } = await params;
  const detail = await getSectorDetail(key).catch(() => null);
  if (!detail) return {};
  const { sector, rows } = detail;
  const { medianPe } = summarize(rows);
  const noun = sector.label.toLowerCase();
  return {
    title: `${sector.label} stocks: ${rows.length} S&P 500 and Nasdaq-100 companies`,
    description:
      `All ${rows.length} ${noun} companies in the S&P 500 and Nasdaq-100, largest first, with market cap, P/E, dividend yield and BullPen's Health Score.` +
      (medianPe != null ? ` The middle one trades at ${one(medianPe)} times its profit.` : ''),
    alternates: { canonical: `/stocks/${key}` },
  };
}

export default async function SectorPage({ params }: Props) {
  const { sector: key } = await params;
  const [detail, directory] = await Promise.all([getSectorDetail(key), getStockDirectory()]);
  if (!detail) notFound();
  const { sector, rows } = detail;
  const s = summarize(rows);
  const noun = sector.label.toLowerCase();

  const facts = [
    `${rows.length} ${noun} companies are in the S&P 500 or Nasdaq-100, worth about ${bigUsdWords(s.totalCap)} together.`,
    s.medianPe != null ? `The middle one trades at ${one(s.medianPe)} times its profit (P/E).` : null,
    s.medianHealth != null ? `The middle Health Score is ${Math.round(s.medianHealth)} out of 100.` : null,
    s.payers > 0
      ? `${s.payers} of them pay a dividend${s.medianYield != null ? `, typically about ${pct(s.medianYield)} a year` : ''}.`
      : 'None of them pays a dividend.',
    s.topIndustries.length > 1 ? `The biggest groups are ${s.topIndustries.map(([name, n]) => `${industryLabel(name)} (${n})`).join(', ')}.` : null,
  ].filter(Boolean);

  const th: React.CSSProperties = { padding: '10px 12px', fontSize: 12, fontWeight: 500, color: 'var(--fg-muted)', textAlign: 'right', whiteSpace: 'nowrap', borderBottom: '1px solid var(--border)' };
  const td: React.CSSProperties = { padding: '10px 12px', fontSize: 14, fontFamily: MONO, fontVariantNumeric: 'tabular-nums', textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--fg)', borderBottom: '1px solid var(--border)' };
  const dash = <span style={{ color: 'var(--fg-dim)' }}>-</span>;

  return (
    <div className="bullpen-landing-root landing-light-preview">
      <BreadcrumbJsonLd items={[{ name: 'Stocks', path: '/stocks' }, { name: `${sector.label} stocks`, path: `/stocks/${key}` }]} />
      <div className="content-layer">
        <header style={{ borderBottom: '1px solid var(--border)', padding: '20px 0' }}>
          <div className="wrap" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Link href="/">
              <Logo size="sm" />
            </Link>
            <Link href="/stocks" style={{ fontSize: 14, color: 'var(--fg-muted)' }}>
              ← All sectors
            </Link>
          </div>
        </header>

        <main className="wrap" style={{ paddingTop: 56, paddingBottom: 96 }}>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--fg)' }}>{sector.label} stocks</h1>
          <p style={{ margin: '8px 0 0', fontSize: 16, color: 'var(--fg-muted)' }}>{sector.tagline}</p>
          <p style={{ margin: '20px 0 0', maxWidth: 680, fontSize: 16, lineHeight: 1.6, color: 'var(--fg)' }}>{facts.join(' ')}</p>

          {s.healthiest.length > 0 && (
            <section aria-labelledby="healthiest-heading" style={{ marginTop: 40 }}>
              <h2 id="healthiest-heading" style={{ margin: 0, fontSize: 20, fontWeight: 650, color: 'var(--fg)' }}>
                Highest <Link href="/glossary/health" style={{ textDecoration: 'underline', textUnderlineOffset: 4 }}>Health Scores</Link>
              </h2>
              <ol style={{ margin: '12px 0 0', paddingLeft: 20, fontSize: 15, lineHeight: 1.9, color: 'var(--fg)' }}>
                {s.healthiest.map((r) => (
                  <li key={r.ticker}>
                    <Link href={`/stock/${r.ticker}`} style={{ textDecoration: 'underline', textUnderlineOffset: 4 }}>{r.name}</Link>
                    {r.name !== r.ticker && <span style={{ marginLeft: 6, fontFamily: MONO, fontSize: 12, color: 'var(--fg-dim)' }}>{r.ticker}</span>}
                    <span style={{ marginLeft: 8, fontFamily: MONO, fontVariantNumeric: 'tabular-nums', color: 'var(--fg-muted)' }}>
                      {r.healthScore}/100{r.healthGrade ? `, ${r.healthGrade}` : ''}
                    </span>
                  </li>
                ))}
              </ol>
              <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--fg-dim)' }}>
                A high Health Score means strong finances today, not a forecast. Not investment advice.
              </p>
            </section>
          )}

          <section aria-labelledby="all-heading" style={{ marginTop: 48 }}>
            <h2 id="all-heading" style={{ margin: 0, fontSize: 20, fontWeight: 650, color: 'var(--fg)' }}>All {rows.length}, largest first</h2>
            <div style={{ marginTop: 12, overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 560 }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ ...th, textAlign: 'left' }}>Company</th>
                    <th scope="col" style={th}><Link href="/glossary/market-cap">Market cap</Link></th>
                    <th scope="col" style={th}><Link href="/glossary/p-e">P/E</Link></th>
                    <th scope="col" style={th}><Link href="/glossary/dividend-yield">Dividend yield</Link></th>
                    <th scope="col" style={th}><Link href="/glossary/health">Health Score</Link></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.ticker}>
                      <th scope="row" style={{ ...td, fontFamily: 'inherit', textAlign: 'left', fontWeight: 400, whiteSpace: 'normal' }}>
                        <Link href={`/stock/${r.ticker}`}>{r.name}</Link>
                        {r.name !== r.ticker && <span style={{ marginLeft: 6, fontFamily: MONO, fontSize: 12, color: 'var(--fg-dim)' }}>{r.ticker}</span>}
                      </th>
                      <td style={td}>{r.marketCap != null ? bigUsd(r.marketCap) : dash}</td>
                      <td style={td}>{r.pe != null ? one(r.pe) : dash}</td>
                      <td style={td}>{r.dividendYield != null && r.dividendYield > 0 ? pct(r.dividendYield) : dash}</td>
                      <td style={td}>{r.healthScore != null ? `${r.healthScore}${r.healthGrade ? ` ${r.healthGrade}` : ''}` : dash}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p style={{ margin: '12px 0 0', fontSize: 13, color: 'var(--fg-dim)' }}>Figures update every night. A dash means the number is missing or, for P/E, the company made a loss.</p>
          </section>

          <nav aria-label="Other sectors" style={{ marginTop: 48 }}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: 'var(--fg)' }}>Other sectors</h2>
            <ul style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '12px 0 0', padding: 0, listStyle: 'none' }}>
              {directory.filter((d) => d.key !== key && SECTOR_PAGE_KEYS.includes(d.key)).map((d) => (
                <li key={d.key}>
                  <Link
                    href={`/stocks/${d.key}`}
                    style={{ display: 'inline-flex', alignItems: 'center', minHeight: 36, padding: '0 12px', borderRadius: 999, border: '1px solid var(--border)', fontSize: 14, color: 'var(--fg)' }}
                  >
                    {d.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </main>

        <Footer />
      </div>
    </div>
  );
}
