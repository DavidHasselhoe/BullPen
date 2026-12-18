'use client';

// Phase 4 of the stock page remake: "Go deeper". Every old section the page no
// longer shows stays one tap away: the ones with their own page are links, the
// rest open below the list (one at a time), and an old anchor (#nav-financials)
// still lands on its section, opened.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { AlertDialog } from '@/components/alerts/AlertDialog';
import { textLink } from '@/components/holdings-next/UpCard';
import { ChevronDownIcon, ChevronRightIcon } from '@/components/icons/chevron';
import { StockSectionBoundary } from '@/components/stock/StockSectionBoundary';
import type { SignalValue } from '@/lib/finance/health-score';
import { cn } from '@/lib/utils';

const loading = () => <div className="h-72 animate-shimmer rounded-2xl" aria-hidden />;
const StatisticsGrid = dynamic(() => import('@/components/stock/StatisticsGrid').then((m) => m.StatisticsGrid), { ssr: false, loading });
const FinancialsSection = dynamic(() => import('@/components/stock/FinancialsSection').then((m) => m.FinancialsSection), { ssr: false, loading });
const SankeyCard = dynamic(() => import('@/components/stock/SankeyCard').then((m) => m.SankeyCard), { ssr: false, loading });
const InsiderTransactionsCard = dynamic(() => import('@/components/stock/InsiderTransactionsCard').then((m) => m.InsiderTransactionsCard), { ssr: false, loading });
const CompanyProfileCard = dynamic(() => import('@/components/stock/CompanyProfileCard').then((m) => m.CompanyProfileCard), { ssr: false, loading });
const WashingtonActivityCard = dynamic(() => import('@/components/stock/WashingtonActivityCard').then((m) => m.WashingtonActivityCard), { ssr: false });

/** Opened in place, under the ids the old side nav and Bull's links use. */
const PANELS = ['nav-statistics', 'nav-financials', 'nav-revenue', 'nav-insiders', 'nav-profile'] as const;
type Panel = (typeof PANELS)[number];

interface Props {
  ticker: string;
  name: string;
  /** Statements, the revenue flow and insiders exist for companies, not funds or delisted names. */
  fundamentals: boolean;
  /** An ETF: the numbers and the profile are about a fund, not a company. */
  fund?: boolean;
  subpages?: { dividends: boolean; congress: boolean; funds: boolean };
  description?: string | null;
  signals?: Record<string, SignalValue>;
  currentPrice?: number | null;
  sector: string | null;
  industry: string | null;
}

export function StockDeeper({ ticker, name, fundamentals, fund = false, subpages, description, signals, currentPrice, sector, industry }: Props) {
  const { t } = useTranslation('stock');
  const [open, setOpen] = useState<Panel | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const scrollOnOpen = useRef(false);

  // An old anchor opens its section. Read once on arrival, like the page's own hash scroll.
  useEffect(() => {
    const hash = window.location.hash.slice(1) as Panel;
    if (!PANELS.includes(hash)) return;
    scrollOnOpen.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is only readable after mount
    setOpen(hash);
  }, []);
  useEffect(() => {
    if (!open || !scrollOnOpen.current) return;
    scrollOnOpen.current = false;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    panelRef.current?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
  }, [open]);

  const toggle = (p: Panel) => {
    scrollOnOpen.current = open !== p;
    setOpen(open === p ? null : p);
  };

  const panel = (id: Panel, title: string, desc: string) => ({ kind: 'panel' as const, id, title, desc });
  const link = (href: string, title: string, desc: string) => ({ kind: 'link' as const, href, title, desc });
  const rows = [
    panel('nav-statistics', t('stockNextDeepNumbers'), t(fund ? 'etfNextDeepNumbersDesc' : 'stockNextDeepNumbersDesc')),
    ...(fundamentals ? [
      panel('nav-financials', t('stockNextDeepStatements'), t('stockNextDeepStatementsDesc')),
      panel('nav-revenue', t('stockNextDeepFlow'), t('stockNextDeepFlowDesc')),
    ] : []),
    ...(subpages?.dividends ? [link(`/stock/${ticker}/dividends`, t('subnavDividends'), t('stockNextDeepDividendsDesc'))] : []),
    ...(fundamentals ? [panel('nav-insiders', t('stockNextDeepInsiders'), t('stockNextDeepInsidersDesc', { name }))] : []),
    ...(subpages?.congress ? [link(`/stock/${ticker}/congress-trades`, t('subnavCongress'), t('stockNextDeepCongressDesc'))] : []),
    ...(subpages?.funds ? [link(`/stock/${ticker}/fund-holders`, t('subnavFunds'), t('stockNextDeepFundsDesc'))] : []),
    { kind: 'alert' as const, title: t('stockNextDeepAlerts'), desc: t('stockNextDeepAlertsDesc') },
    panel('nav-profile', t('stockNextDeepAbout', { name }), t(fund ? 'etfNextDeepAboutDesc' : 'stockNextDeepAboutDesc')),
  ];
  const openRow = rows.find((r) => r.kind === 'panel' && r.id === open);

  return (
    <section aria-labelledby="go-deeper-title" className="mt-14 sm:mt-16">
      <h2 id="go-deeper-title" className="font-(family-name:--font-display) text-2xl font-medium leading-[1.1] tracking-[-0.025em] sm:text-[30px] dark:font-semibold">
        {t('stockNextDeepTitle')}
      </h2>
      <ul className="mt-4 grid gap-x-12 md:grid-cols-2">
        {rows.map((r) => {
          const body = (chevron: ReactNode) => (
            <>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-medium text-foreground decoration-1 underline-offset-4 group-hover:underline">{r.title}</span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{r.desc}</span>
              </span>
              {chevron}
            </>
          );
          const rowClass = 'group flex min-h-[76px] w-full items-center gap-4 border-t border-border py-3.5 text-left';
          const right = <ChevronRightIcon aria-hidden className="size-[18px] shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />;
          return (
            <li key={r.title}>
              {r.kind === 'link' ? (
                <Link href={r.href} className={rowClass}>{body(right)}</Link>
              ) : r.kind === 'alert' ? (
                <AlertDialog symbol={ticker} companyName={name} trigger={<button type="button" className={rowClass}>{body(right)}</button>} />
              ) : (
                <button type="button" aria-expanded={open === r.id} aria-controls={open === r.id ? `${r.id}-panel` : undefined} onClick={() => toggle(r.id)} className={rowClass}>
                  {body(<ChevronDownIcon aria-hidden className={cn('size-[18px] shrink-0 text-muted-foreground transition-transform duration-200', open === r.id && 'rotate-180')} />)}
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {open && openRow && (
        <div ref={panelRef} id={open} className="hn-pop scroll-mt-20 border-t border-border pt-6">
          <div id={`${open}-panel`} role="region" aria-label={openRow.title}>
            <StockSectionBoundary>
              {open === 'nav-statistics' && <StatisticsGrid ticker={ticker} signals={signals} currentPrice={currentPrice} sector={sector} industry={industry} />}
              {open === 'nav-financials' && <FinancialsSection ticker={ticker} />}
              {open === 'nav-revenue' && <SankeyCard ticker={ticker} />}
              {open === 'nav-insiders' && <InsiderTransactionsCard ticker={ticker} />}
              {open === 'nav-profile' && (
                <>
                  {description && <p className="mb-6 max-w-[70ch] text-sm leading-relaxed text-(--body)">{description}</p>}
                  <CompanyProfileCard ticker={ticker} />
                </>
              )}
            </StockSectionBoundary>
          </div>
          <button type="button" onClick={() => setOpen(null)} className={textLink}>{t('stockNextDeepClose')}</button>
        </div>
      )}

      {/* Without its own page, a member of Congress's trade still shows here (the card draws nothing when there is none). */}
      {fundamentals && !subpages?.congress && (
        <div className="mt-8"><StockSectionBoundary><WashingtonActivityCard ticker={ticker} /></StockSectionBoundary></div>
      )}
    </section>
  );
}
