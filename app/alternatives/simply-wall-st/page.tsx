import type { Metadata } from 'next';
import Link from 'next/link';
import { BreadcrumbJsonLd } from '@/components/seo/JsonLd';
import { Logo } from '@/components/landing/Atoms';
import { Footer } from '@/components/landing/Footer';
import { PRICING, FREE_WATCHLISTS } from '@/lib/billing/entitlements';
import { QUOTAS } from '@/lib/billing/quotas';
import '@/components/landing/landing-styles.css';

/**
 * One "alternatives" page, as a test of whether comparison searches bring
 * visitors (David, 12-17). No other "BullPen vs X" pages unless this one earns it.
 *
 * Every Simply Wall St fact is from simplywall.st/plans on CHECKED and says
 * only what that page says: it lists no prices, so neither do we. BullPen's
 * side reads the same constants /upgrade does, so it cannot drift.
 */
const CHECKED = '2026-12-17';
const CHECKED_LABEL = '17 December 2026';
const SWS_PLANS = 'https://simplywall.st/plans';

export const metadata: Metadata = {
  title: { absolute: 'Simply Wall St alternative for beginners: BullPen compared' },
  description:
    'How BullPen and Simply Wall St differ on free-plan limits, AI, markets and price, using what each company publishes about its own plans.',
  alternates: { canonical: '/alternatives/simply-wall-st' },
};

const ROWS: Array<{ label: string; bullpen: string; sws: string }> = [
  {
    label: 'Price',
    bullpen: `Free plan. Pro is $${PRICING.proMonthly} a month or $${PRICING.proAnnualPerMonth * 12} a year.`,
    sws: 'Free, Premium and Unlimited plans. Prices are not listed on the plans page.',
  },
  {
    label: 'Stock research, free plan',
    bullpen: 'Every stock page, no monthly cap',
    sws: '5 company or ETF reports a month',
  },
  {
    label: 'Screener, free plan',
    bullpen: 'All results',
    sws: 'Top 4 results per screen',
  },
  {
    label: 'Portfolio tracking, free plan',
    bullpen: 'Holdings tracking and CSV import, no holdings cap',
    sws: '1 portfolio, up to 10 holdings',
  },
  {
    label: 'Watchlists, free plan',
    bullpen: `${FREE_WATCHLISTS}`,
    sws: '3, up to 50 stocks each',
  },
  {
    label: 'AI assistant',
    bullpen: `Ask Bull: ${QUOTAS.chat.count} questions a day free, ${QUOTAS.chat.proCap} on Pro`,
    sws: 'Charlie AI, marked "Limited" on every plan',
  },
  {
    label: 'Markets',
    bullpen: 'US stocks and ETFs, crypto, commodities and forex. Stocks listed outside the US update at end of day.',
    sws: '120K+ stocks in 90+ markets',
  },
];

export default function SimplyWallStAlternativePage() {
  return (
    <div className="bullpen-landing-root landing-light-preview">
      <BreadcrumbJsonLd items={[{ name: 'Simply Wall St alternative', path: '/alternatives/simply-wall-st' }]} />
      <div className="content-layer">
        <header style={{ borderBottom: '1px solid var(--border)', padding: '20px 0' }}>
          <div className="wrap" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Link href="/">
              <Logo size="sm" />
            </Link>
            <Link href="/" style={{ fontSize: 14, color: 'var(--fg-muted)' }}>
              ← Back to home
            </Link>
          </div>
        </header>

        <main className="wrap" style={{ paddingTop: 56, paddingBottom: 96 }}>
          <article className="legal-doc">
            <h1>Looking for a Simply Wall St alternative?</h1>
            <p className="alt-lede">
              Simply Wall St and BullPen both help you research stocks without a finance degree.
              They suit different investors. This page compares them using only what each company
              publishes about its own plans.
            </p>

            <h2>The short answer</h2>
            <p>
              <strong>Pick Simply Wall St</strong> if most of your stocks trade outside the US. It
              covers 120K+ stocks in 90+ markets.
            </p>
            <p>
              <strong>Pick BullPen</strong> if you mostly hold US stocks and want every stock page
              free, a short explanation when a stock makes a big move, and an AI you can ask about
              your own holdings.
            </p>

            <h2>Side by side</h2>
            <div className="alt-table-scroll">
              <table className="alt-table">
                <caption className="sr-only">BullPen and Simply Wall St plans compared</caption>
                <thead>
                  <tr>
                    <th scope="col"><span className="sr-only">Feature</span></th>
                    <th scope="col">BullPen</th>
                    <th scope="col">Simply Wall St</th>
                  </tr>
                </thead>
                <tbody>
                  {ROWS.map((row) => (
                    <tr key={row.label}>
                      <th scope="row">{row.label}</th>
                      <td data-label="BullPen">{row.bullpen}</td>
                      <td data-label="Simply Wall St">{row.sws}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="alt-source">
              Simply Wall St details from <a href={SWS_PLANS} rel="noopener noreferrer" target="_blank">simplywall.st/plans</a>,
              checked <time dateTime={CHECKED}>{CHECKED_LABEL}</time>. Plans change, so check there
              before you decide.
            </p>

            <h2>What BullPen does differently</h2>
            <ul>
              <li>
                <strong>Why it moved.</strong> When a stock makes a big move, BullPen explains the
                reason in a sentence or two. Free for your top mover, every stock on Pro.
              </li>
              <li>
                <strong>Congress and fund trades.</strong> Public pages show which members of
                Congress traded a stock and which big funds hold it, from their latest filings.
              </li>
              <li>
                <strong>Plain-English numbers.</strong> Valuation, financials and a health score on
                every stock page, with a beginner mode that says what each number means.
              </li>
              <li>
                <strong>An Academy.</strong> Beginner courses and a daily challenge, free.
              </li>
            </ul>

            <h2>Where Simply Wall St is stronger</h2>
            <ul>
              <li>
                <strong>Global coverage.</strong> 90+ markets. BullPen is built around US listings
                today, and we plan to cover more markets in the future.
              </li>
              <li>
                <strong>A trial with no card.</strong> New accounts get 7 days of Premium without a
                credit card, then move to the Free plan.
              </li>
            </ul>

            <div className="alt-cta">
              <Link href="/register" className="btn btn-primary">
                Try BullPen free
              </Link>
              <Link href="/upgrade" className="alt-cta-link">
                See what Pro adds
              </Link>
            </div>

            <p className="alt-source">
              Simply Wall St is a trademark of its owner. BullPen is not affiliated with Simply Wall
              St. Nothing on this page is investment advice.
            </p>
          </article>
        </main>

        <Footer />
      </div>
    </div>
  );
}
