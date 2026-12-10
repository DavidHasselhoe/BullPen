'use client';

import { Suspense, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { HoldingsPieChart, getSectorLabel } from '@/components/holdings/HoldingsPieChart';
import { PortfolioHealthCard } from '@/components/holdings/PortfolioHealthCard';
import { DividendIncomeCard } from '@/components/holdings/DividendIncomeCard';
import { PerformanceCalendarCard } from '@/components/holdings/performance-calendar/PerformanceCalendarCard';
import { PortfolioRiskAnalysis } from '@/components/holdings/PortfolioRiskAnalysis';
import { useEntitlements } from '@/hooks/use-entitlements';
import { computePortfolioHealth } from '@/lib/finance/portfolio-health';
import type { TickerHealth } from '@/app/api/holdings/health-summary/route';
import type { DividendEvent } from '@/lib/dividends/dividend-income';
import type { DailyPerformanceDay } from '@/lib/holdings/daily-performance';
import type { CurrencyCode } from '@/lib/currency/currency-conversion';
import type { HoldingWithPrice } from '@/components/holdings/types';
import { cn } from '@/lib/utils';

type SectionId = 'mix' | 'health' | 'dividends' | 'calendar' | 'risk';

interface Props {
  holdings: HoldingWithPrice[];
  currency: CurrencyCode;
  fxRate: number;
  cashValue: number;
  isLoading: boolean;
  liveToday: DailyPerformanceDay | null;
}

/**
 * One row of tiles, each a single real line about the portfolio, then the full
 * sections behind them, collapsed. A tile opens its section and scrolls to it.
 */
export function GoDeeper({ holdings, currency, fxRate, cashValue, isLoading, liveToday }: Props) {
  const { isPro } = useEntitlements();
  const [open, setOpen] = useState<SectionId[]>([]);
  const symbols = useMemo(() => holdings.map((h) => h.symbol), [holdings]);

  const openSection = (id: SectionId) => {
    setOpen((cur) => (cur.includes(id) ? cur : [...cur, id]));
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    requestAnimationFrame(() => document.getElementById(`section-${id}`)?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' }));
  };

  const invested = holdings.reduce((s, h) => s + (h.marketValue ?? 0), 0);

  // Mix: the biggest bucket, by the same sector labels the allocation chart uses.
  const mix = useMemo(() => {
    const buckets = new Map<string, { value: number; count: number }>();
    for (const h of holdings) {
      if (!h.marketValue) continue;
      const k = getSectorLabel(h);
      const b = buckets.get(k) ?? { value: 0, count: 0 };
      buckets.set(k, { value: b.value + h.marketValue, count: b.count + 1 });
    }
    const [name, top] = [...buckets.entries()].sort((a, b) => b[1].value - a[1].value)[0] ?? [];
    const base = invested + cashValue;
    return name && top && base > 0 ? `${name} is ${Math.round((top.value / base) * 100)}% of your money, across ${top.count} ${top.count === 1 ? 'holding' : 'holdings'}` : null;
  }, [holdings, invested, cashValue]);

  // Health: the same query (and cache) as PortfolioHealthCard.
  const health = useQuery<{ success: boolean; data: Record<string, TickerHealth> }>({
    queryKey: ['portfolio-health', symbols],
    queryFn: async () => {
      const res = await fetch('/api/holdings/health-summary', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ symbols }) });
      return res.json();
    },
    enabled: symbols.length > 0,
    staleTime: 60 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  const healthScore = useMemo(() => {
    if (!health.data?.data) return null;
    return computePortfolioHealth(holdings.map((h) => ({ symbol: h.symbol, marketValue: h.marketValue })), new Map(Object.entries(health.data.data)));
  }, [health.data, holdings]);

  // Dividends: the same query (and cache) as DividendIncomeCard.
  const symbolsKey = useMemo(() => [...symbols].sort().join(','), [symbols]);
  const dividends = useQuery({
    queryKey: ['holdings-dividends', symbolsKey],
    queryFn: async (): Promise<{ holdings: { symbol: string; name: string; next: DividendEvent | null; nextTotal: number | null }[] }> => {
      const res = await fetch('/api/holdings/dividends');
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? 'failed');
      return json;
    },
    staleTime: 30 * 60 * 1000,
  });
  const nextPay = useMemo(() => {
    const day = (e: DividendEvent) => e.payDate ?? e.exDate;
    return (dividends.data?.holdings ?? [])
      .filter((h) => h.next && h.nextTotal != null)
      .sort((a, b) => day(a.next!).localeCompare(day(b.next!)))[0];
  }, [dividends.data]);

  // Risk: how much the three biggest positions carry.
  const top3 = useMemo(() => {
    const vals = holdings.map((h) => h.marketValue ?? 0).sort((a, b) => b - a);
    return invested > 0 && holdings.length > 3 ? Math.round((vals.slice(0, 3).reduce((s, v) => s + v, 0) / invested) * 100) : null;
  }, [holdings, invested]);

  const tiles: { id: SectionId; label: string; line: React.ReactNode; pro?: boolean }[] = [
    { id: 'mix', label: 'Your mix', line: mix ?? 'Where your money sits, by sector' },
    {
      id: 'health',
      label: 'Health score',
      line: healthScore
        ? <><span className="font-mono tabular-nums">{healthScore.score}</span> out of 100, across {healthScore.coveredCount} of {healthScore.totalCount} holdings</>
        : 'How strong the companies you own are',
    },
    {
      id: 'dividends',
      label: 'Dividends',
      line: nextPay
        ? <><span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">+${nextPay.nextTotal!.toFixed(2)}</span> from {nextPay.name || nextPay.symbol} on {new Date(`${nextPay.next!.payDate ?? nextPay.next!.exDate}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}</>
        : dividends.isError ? 'Payments from what you own' : dividends.data ? 'No payment announced yet' : 'Payments from what you own',
    },
    {
      id: 'risk',
      label: 'Risk check',
      line: top3 != null ? <>Your top 3 holdings are <span className="font-mono tabular-nums">{top3}%</span> of it. Ask Bull to review.</> : 'Ask Bull to review your portfolio',
      pro: !isPro,
    },
  ];

  return (
    <section aria-labelledby="go-deeper-title" className="space-y-3">
      <h2 id="go-deeper-title" className="text-lg font-semibold tracking-tight">Go deeper</h2>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              onClick={() => openSection(t.id)}
              className="flex h-full w-full flex-col gap-1.5 rounded-xl border border-border/60 bg-card p-4 text-left transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-border hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 motion-reduce:hover:translate-y-0"
            >
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                {t.label}
                {t.pro && <span className="rounded-full border border-border px-1.5 text-[10px] font-semibold leading-4 text-foreground">Pro</span>}
              </span>
              <span className="text-sm font-semibold leading-snug text-foreground">{t.line}</span>
            </button>
          </li>
        ))}
      </ul>

      <Accordion type="multiple" value={open} onValueChange={(v) => setOpen(v as SectionId[])} className="pt-2">
        <Section id="mix" title="Your mix" hint={mix ?? undefined}>
          <HoldingsPieChart holdings={holdings} currency={currency} isLoading={isLoading} cashValue={cashValue} />
        </Section>
        <Section id="health" title="Health score" hint={healthScore ? `${healthScore.score} out of 100` : undefined}>
          <PortfolioHealthCard holdings={holdings} isLoading={isLoading} />
        </Section>
        <Section id="dividends" title="Dividends">
          <DividendIncomeCard symbols={symbols} />
        </Section>
        <Section id="calendar" title="Day by day" hint="Every trading day, up or down">
          <PerformanceCalendarCard currency={currency} fxRate={fxRate} liveToday={liveToday} />
        </Section>
        <Section id="risk" title="Risk check" hint={isPro ? 'Ask Bull to review your portfolio' : 'Pro'}>
          <Suspense fallback={null}>
            <PortfolioRiskAnalysis holdings={holdings} />
          </Suspense>
        </Section>
      </Accordion>
    </section>
  );
}

function Section({ id, title, hint, children }: { id: SectionId; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <AccordionItem value={id} id={`section-${id}`} className="scroll-mt-20 border-border/60">
      <AccordionTrigger className="min-h-12 items-center py-3 text-base font-semibold hover:no-underline">
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
          {title}
          {hint && <span className={cn('text-sm font-normal text-muted-foreground')}>{hint}</span>}
        </span>
      </AccordionTrigger>
      <AccordionContent className="pb-6">{children}</AccordionContent>
    </AccordionItem>
  );
}

