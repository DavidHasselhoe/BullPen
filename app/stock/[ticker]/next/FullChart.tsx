'use client';

import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useChartPrefs, type AdvancedChartType } from '@/hooks/use-chart-prefs';
import { useHoldingPurchases, useHoldingSales, useHoldings } from '@/hooks/use-holdings';
import { decodeLevels, type ChartLevel } from '@/components/stock/advanced-chart/chart-context';
import { defaultParamsFor, getIndicatorDef, INDICATOR_PALETTE, INDICATOR_PRESETS, type IndicatorInstance } from '@/lib/finance/indicators';


const AdvancedChartModal = dynamic(
  () => import('@/components/stock/advanced-chart/AdvancedChartModal').then((m) => m.AdvancedChartModal),
  { ssr: false },
);

/**
 * The fullscreen chart and everything the old panel's toolbar held: indicators,
 * presets, volume, chart type, earnings and trade markers, drawn levels. Opens
 * from the stage's "Full chart" button, and from ?chart=fullscreen (Bull's
 * "stock_fullscreen" destination, &levels= from its technicals card).
 */
// ponytail: wiring copied from StockPricePanel, which the switch deletes; one copy then.
export function FullChart({ ticker, range, open, onOpenChange }: {
  ticker: string;
  range: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { prefs, setPref, setPrefs } = useChartPrefs();
  const [levels, setLevels] = useState<ChartLevel[]>([]);

  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (searchParams.get('chart') !== 'fullscreen') return;
    onOpenChange(true);
    if (searchParams.has('levels')) setLevels(decodeLevels(searchParams.get('levels')));
    const params = new URLSearchParams(searchParams);
    params.delete('chart');
    params.delete('levels');
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const { data: allHoldings } = useHoldings({ includeClosed: true });
  const { data: allSales } = useHoldingSales();
  const { data: allPurchases } = useHoldingPurchases();
  const mine = (s: string) => s.toUpperCase() === ticker.toUpperCase();
  const holding = allHoldings?.find((h) => mine(h.symbol));
  const sales = useMemo(() => allSales?.filter((s) => mine(s.symbol)) ?? [], [allSales, ticker]); // eslint-disable-line react-hooks/exhaustive-deps
  const purchases = useMemo(() => allPurchases?.filter((p) => mine(p.symbol)) ?? [], [allPurchases, ticker]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;

  const indicators = prefs.advancedIndicators;
  const add = (type: string) => {
    const def = getIndicatorDef(type);
    if (!def) return;
    const used = new Set(indicators.map((i) => i.color));
    const color = INDICATOR_PALETTE.find((c) => !used.has(c)) ?? INDICATOR_PALETTE[indicators.length % INDICATOR_PALETTE.length];
    setPref('advancedIndicators', [...indicators, { id: `${type}-${Date.now()}`, type, params: defaultParamsFor(def), color }]);
  };
  const preset = (presetId: string) => {
    const p = INDICATOR_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    setPref('advancedIndicators', p.items.flatMap((item, i) => {
      const def = getIndicatorDef(item.type);
      return def ? [{ id: `${item.type}-${Date.now()}-${i}`, type: item.type, params: { ...defaultParamsFor(def), ...(item.params ?? {}) }, color: INDICATOR_PALETTE[i % INDICATOR_PALETTE.length] } as IndicatorInstance] : [];
    }));
  };

  return (
    <AdvancedChartModal
      ticker={ticker}
      initialRange={range as never}
      onClose={() => onOpenChange(false)}
      chartType={prefs.advancedChartType}
      onChartType={(v: AdvancedChartType) => setPref('advancedChartType', v)}
      indicators={indicators}
      onAddIndicator={add}
      onRemoveIndicator={(id: string) => setPref('advancedIndicators', indicators.filter((i) => i.id !== id))}
      onUpdateIndicator={(id: string, params: Record<string, number>) => setPref('advancedIndicators', indicators.map((i) => (i.id === id ? { ...i, params } : i)))}
      onApplyPreset={preset}
      onReplaceIndicators={(insts: IndicatorInstance[]) => setPref('advancedIndicators', insts)}
      onApplyConfig={(c) => setPrefs({
        advancedChartType: c.chartType,
        advancedIndicators: c.indicators,
        showVolume: c.showVolume,
        showEarnings: c.showEvents,
        showTransactions: c.showTransactions,
      })}
      showVolume={prefs.showVolume}
      onToggleVolume={() => setPref('showVolume', !prefs.showVolume)}
      showEvents={prefs.showEarnings}
      onToggleEvents={() => setPref('showEarnings', !prefs.showEarnings)}
      showTransactions={prefs.showTransactions}
      onToggleTransactions={() => setPref('showTransactions', !prefs.showTransactions)}
      holding={holding ? { date_purchased: holding.date_purchased, avg_price: holding.avg_price, quantity: holding.quantity } : undefined}
      sales={sales}
      purchases={purchases}
      levels={levels}
      onLevelsChange={setLevels}
    />
  );
}
