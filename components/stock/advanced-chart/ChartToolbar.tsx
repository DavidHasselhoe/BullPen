'use client';

import type { IconComponent } from '@/components/icons/create-icon';
import { ChartLineIcon } from '@/components/icons/chart-line';
import { ChartCandlesIcon } from '@/components/icons/chart-candles';
import { ChartAreaIcon } from '@/components/icons/chart-area';
import { MeasureIcon } from '@/components/icons/measure';
import { PriceAlertIcon } from '@/components/icons/price-alert';
import { FinancialsIcon } from '@/components/icons/financials';
import { ClockIcon } from '@/components/icons/clock';
import { CalendarIcon } from '@/components/icons/calendar';
import { CloseIcon } from '@/components/icons/close';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { BullAiIcon } from '@/components/ai/BullAiIcon';
import { IndicatorMenu } from './IndicatorMenu';
import { PresetMenu } from './PresetMenu';
import type { AdvancedChartType, ChartRange } from '@/hooks/use-chart-prefs';
import type { ChartPreset } from '@/hooks/use-chart-presets';
import type { IndicatorInstance } from '@/lib/finance/indicators';
import type { TFunction } from 'i18next';

const RANGES: { value: ChartRange; label: string }[] = [
  { value: '1D', label: '1D' },
  { value: '1W', label: '5D' },
  { value: '1M', label: '1M' },
  { value: '6M', label: '6M' },
  { value: '1Y', label: '1Y' },
  { value: 'YTD', label: 'YTD' },
  { value: '5Y', label: '5Y' },
  { value: 'MAX', label: 'ALL' },
];

function getChartTypes(t: TFunction): { value: AdvancedChartType; label: string; Icon: IconComponent }[] {
  return [
    { value: 'candles', label: t('chartTypeCandles'), Icon: ChartCandlesIcon },
    { value: 'line', label: t('chartTypeLine'), Icon: ChartLineIcon },
    { value: 'area', label: t('chartTypeArea'), Icon: ChartAreaIcon },
  ];
}

interface Props {
  symbol: string;
  price?: number | null;
  changePct?: number | null;
  chartType: AdvancedChartType;
  onChartType: (t: AdvancedChartType) => void;
  range: ChartRange;
  onRange: (r: ChartRange) => void;
  indicators: IndicatorInstance[];
  onAddIndicator: (type: string) => void;
  onRemoveIndicator: (id: string) => void;
  onUpdateIndicator: (id: string, params: Record<string, number>) => void;
  onApplyPreset: (presetId: string) => void;
  onClearIndicators: () => void;
  presets: ChartPreset[];
  onApplyUserPreset: (preset: ChartPreset) => void;
  onSavePreset: (name: string) => void;
  onDeletePreset: (id: string) => void;
  showVolume: boolean;
  onToggleVolume: () => void;
  showEvents: boolean;
  onToggleEvents: () => void;
  showTransactions: boolean;
  onToggleTransactions: () => void;
  tool: 'none' | 'measure' | 'alert';
  onToolChange: (t: 'none' | 'measure' | 'alert') => void;
  aiOpen: boolean;
  onToggleAI: () => void;
  onClose: () => void;
}

export function ChartToolbar({
  symbol, price, changePct, chartType, onChartType, range, onRange,
  indicators, onAddIndicator, onRemoveIndicator, onUpdateIndicator, onApplyPreset, onClearIndicators,
  presets, onApplyUserPreset, onSavePreset, onDeletePreset,
  showVolume, onToggleVolume, showEvents, onToggleEvents, showTransactions, onToggleTransactions,
  tool, onToolChange, aiOpen, onToggleAI, onClose,
}: Props) {
  const { t } = useTranslation('stock');
  const pct = changePct ?? 0;
  const pos = pct >= 0;
  const CHART_TYPES = getChartTypes(t);

  return (
    <div className="chart-bar flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border/60 px-4 py-2.5">
      {/* Symbol + price */}
      <div className="flex items-baseline gap-2">
        <span className="chart-name text-sm font-bold tracking-tight text-foreground">{symbol}</span>
        {price != null && price > 0 && (
          <>
            <span className="text-sm font-semibold tabular-nums text-foreground">
              {price.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}
            </span>
            {changePct != null && (
              <span className={cn('text-xs font-medium tabular-nums', pos ? 'text-emerald-400' : 'text-red-400')}>
                {pos ? '+' : ''}{pct.toFixed(2)}%
              </span>
            )}
          </>
        )}
      </div>

      {/* Chart type */}
      <div data-tour="chart-type-toggle" className="flex items-center gap-0.5 rounded-lg border border-border bg-muted/40 p-0.5">
        {CHART_TYPES.map(({ value, label, Icon }) => (
          <button
            key={value}
            type="button"
            onClick={() => onChartType(value)}
            title={label}
            aria-pressed={chartType === value}
            className={cn(
              'flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-all',
              chartType === value ? 'bg-background text-foreground shadow' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </div>

      {/* Range — horizontal scroller on mobile so it stays one row */}
      <div data-tour="range-selector" className="scrollbar-hide -mx-1 flex max-w-full items-center gap-0.5 overflow-x-auto px-1">
        {RANGES.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            onClick={() => onRange(value)}
            className={cn(
              'shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium transition-all',
              range === value ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Right cluster */}
      <div className="ml-auto flex items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleAI}
          aria-pressed={aiOpen}
          title={t('chartToolbarAskBullTitle')}
          className={cn(
            'flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-semibold transition-colors',
            aiOpen
              ? 'border-primary/40 bg-primary/10 text-primary'
              : 'border-primary/30 bg-primary/5 text-primary hover:bg-primary/10',
          )}
        >
          <BullAiIcon pose="idle" size={18} />
          <span className="hidden sm:inline">{t('chartToolbarAskBull')}</span>
        </button>
        <PresetMenu
          presets={presets}
          onApply={onApplyUserPreset}
          onSave={onSavePreset}
          onDelete={onDeletePreset}
        />
        <IndicatorMenu
          indicators={indicators}
          onAdd={onAddIndicator}
          onRemove={onRemoveIndicator}
          onUpdate={onUpdateIndicator}
          onApplyPreset={onApplyPreset}
          onClear={onClearIndicators}
        />
        <button
          type="button"
          onClick={() => onToolChange(tool === 'measure' ? 'none' : 'measure')}
          aria-pressed={tool === 'measure'}
          title={t('chartToolbarMeasureTitle')}
          className={cn(
            'flex h-8 w-8 items-center justify-center rounded-md border border-border transition-colors',
            tool === 'measure' ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
          )}
        >
          <MeasureIcon className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => onToolChange(tool === 'alert' ? 'none' : 'alert')}
          aria-pressed={tool === 'alert'}
          title={t('chartToolbarAlertTitle')}
          className={cn(
            'flex h-8 w-8 items-center justify-center rounded-md border border-border transition-colors',
            tool === 'alert' ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
          )}
        >
          <PriceAlertIcon className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onToggleVolume}
          aria-pressed={showVolume}
          title={t('chartToolbarToggleVolume')}
          className={cn(
            'flex h-8 w-8 items-center justify-center rounded-md border border-border transition-colors',
            showVolume ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
          )}
        >
          <FinancialsIcon className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onToggleEvents}
          aria-pressed={showEvents}
          title={t('chartToolbarToggleEarningsEvents')}
          className={cn(
            'flex h-8 w-8 items-center justify-center rounded-md border border-border transition-colors',
            showEvents ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
          )}
        >
          <CalendarIcon className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onToggleTransactions}
          aria-pressed={showTransactions}
          title={t('chartToolbarToggleTrades')}
          className={cn(
            'flex h-8 w-8 items-center justify-center rounded-md border border-border transition-colors',
            showTransactions ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
          )}
        >
          <ClockIcon className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('chartToolbarCloseAriaLabel')}
          title={t('chartToolbarCloseTitle')}
          className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <CloseIcon className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
