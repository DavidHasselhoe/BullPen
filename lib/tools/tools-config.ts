import type { IconComponent } from '@/components/icons/create-icon';
import { AskBullIcon } from '@/components/icons/ask-bull';
import { DeepDiveIcon } from '@/components/icons/deep-dive';
import { BuilderIcon } from '@/components/icons/builder';
import { ScreenerIcon } from '@/components/icons/screener';
import { CompareIcon } from '@/components/icons/compare';
import { CalendarIcon } from '@/components/icons/calendar';
import { IfYouBoughtHereIcon } from '@/components/icons/if-you-bought-here';
import { DividendsIcon } from '@/components/icons/dividends';
import { EconomyIcon } from '@/components/icons/economy';
import { HeatmapIcon } from '@/components/icons/heatmap';
import { PriceAlertIcon } from '@/components/icons/price-alert';

export interface ToolConfig {
  id: string;
  name: string;
  description: string;
  href: string;
  icon: IconComponent;
  status?: 'available' | 'coming-soon';
}

export const TOOLS: ToolConfig[] = [
  {
    id: 'ai-chat',
    name: 'Ask Bull',
    description: 'Investment research assistant. Ask about SEC filings, financial metrics, and concepts.',
    href: '/tools/ai-chat',
    icon: AskBullIcon,
    status: 'available',
  },
  {
    id: 'deep-dive',
    name: 'AI Deep Dive',
    description: 'Analyst-grade report on any stock: latest results, guidance, valuation, bull vs bear, catalysts, and risks. Powered by Claude.',
    href: '/tools/deep-dive',
    icon: DeepDiveIcon,
    status: 'available',
  },
  {
    id: 'portfolio-builder',
    name: 'Portfolio Builder',
    description: 'Type an investment thesis. Get a high-conviction thematic portfolio with allocations, rationale, and risk analysis.',
    href: '/tools/portfolio-builder',
    icon: BuilderIcon,
    status: 'available',
  },
  {
    id: 'screener',
    name: 'Stock Screener',
    description: 'Filter companies by revenue, margins, EPS, cash flow, debt-to-equity, and more.',
    href: '/tools/screener',
    icon: ScreenerIcon,
    status: 'available',
  },
  {
    id: 'compare',
    name: 'Company Compare',
    description: 'Side-by-side comparison of business profile, key metrics, and financial history for 2–5 companies.',
    href: '/tools/compare',
    icon: CompareIcon,
    status: 'available',
  },
  {
    id: 'calendar',
    name: 'Market Events Calendar',
    description: 'Upcoming earnings announcements, ex-dividend dates, stock splits, and IPOs in one view.',
    href: '/tools/calendar',
    icon: CalendarIcon,
    status: 'available',
  },
  {
    id: 'buy-here',
    name: 'If You Bought Here',
    description: 'Input an amount and years to see how the investment would perform based on historical data. Compare with S&P 500 or sector ETF.',
    href: '/tools/buy-here',
    icon: IfYouBoughtHereIcon,
    status: 'available',
  },
  {
    id: 'dividend',
    name: 'Dividend Calculator',
    description: 'Annual income growth, reinvestment impact, and break-even year for dividend-paying stocks.',
    href: '/tools/dividend',
    icon: DividendsIcon,
    status: 'available',
  },
  {
    id: 'economy',
    name: 'Economy',
    description: 'The latest Fed rate decision, CPI, jobs report, GDP and more, with how each changed from the last one.',
    href: '/tools/economy',
    icon: EconomyIcon,
    status: 'available',
  },
  {
    id: 'heatmap',
    name: 'S&P 500 Heatmap',
    description: 'Interactive heatmap by sector and stock. Size by market cap, color by performance.',
    href: '/tools/heatmap',
    icon: HeatmapIcon,
    status: 'available',
  },
  {
    id: 'alerts',
    name: 'Price Alerts',
    description: 'Get notified when a stock hits a target price, daily move, 52-week extreme, or all-time high.',
    href: '/tools/alerts',
    icon: PriceAlertIcon,
    status: 'available',
  },
];

/**
 * The Tools menu (header dropdown, mobile More sheet): the research tools only.
 * The rest stay on /tools: Ask Bull has its own button on every page, Price
 * Alerts sits on every stock page and the bell, and the calculators and
 * Economy each had one visitor in 60 days (Nov 2026).
 */
const MENU_TOOL_IDS = ['screener', 'deep-dive', 'portfolio-builder', 'compare', 'calendar', 'heatmap'];
export const MENU_TOOLS: ToolConfig[] = MENU_TOOL_IDS.map((id) => TOOLS.find((t) => t.id === id)!);

/**
 * Page metadata for a tool's route, sourced from this same canonical
 * name/description every other surface (nav dropdown, tools grid, homepage
 * picker) already uses — one source instead of hand-duplicated copy in each
 * tool's layout.tsx. Every /tools/* page (except portfolio-builder, which
 * isn't a client component and exports its own directly) is 'use client',
 * so a sibling server layout.tsx is the only way to give it real metadata;
 * without this, all ten fell back to the parent /tools layout's generic
 * "Tools" title — confirmed live, /tools/compare, /tools/screener, etc. all
 * rendered the identical title regardless of which tool it was.
 */
export function getToolMetadata(id: string): { title: string; description: string; alternates: { canonical: string } } | undefined {
  const tool = TOOLS.find((t) => t.id === id);
  return tool ? { title: tool.name, description: tool.description, alternates: { canonical: tool.href } } : undefined;
}
