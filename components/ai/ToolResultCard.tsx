'use client';

import { HealthScoreResultCard, type HealthScoreOutput } from './cards/HealthScoreResultCard';
import { LiveQuoteResultCard, type LiveQuoteOutput } from './cards/LiveQuoteResultCard';
import { TechnicalsResultCard, type TechnicalsOutput } from './cards/TechnicalsResultCard';
import { KeyStatisticsResultCard, type KeyStatisticsOutput } from './cards/KeyStatisticsResultCard';
import { CompanyProfileResultCard, type CompanyProfileOutput } from './cards/CompanyProfileResultCard';
import { CompanyFinancialsResultCard, type CompanyFinancialsRow } from './cards/CompanyFinancialsResultCard';
import { EarningsResultCard, type EarningsRow } from './cards/EarningsResultCard';
import { CompanyMetricsResultCard, type CompanyMetricsOutput } from './cards/CompanyMetricsResultCard';
import { ComparisonResultCard, type ComparisonOutput } from './cards/ComparisonResultCard';
import { InsiderActivityResultCard, type InsiderActivityOutput } from './cards/InsiderActivityResultCard';
import { ScreenStocksResultCard, type ScreenStocksOutput } from './cards/ScreenStocksResultCard';
import { ActionReceiptCard } from './cards/ActionReceiptCard';
import { NavigateConfirmCard } from './cards/NavigateConfirmCard';
import { HoldingsAccessCard } from './cards/HoldingsAccessCard';
import type { ClientAction, ActionOutcome, NavigateDecision } from '@/lib/ai/tool-ux';

/**
 * Dispatches a completed AI tool call to its matching visual card instead of
 * leaving the numbers buried in prose. Falls back to `null` for tool outputs
 * it doesn't recognize (e.g. errors, chart actions, navigation results),
 * letting the assistant's text stand alone.
 *
 * Shared by BullpenChat and the in-chart AI assistant so tool results look
 * the same regardless of which surface the user is on.
 */

interface SiblingCall {
  toolName: string;
  output: unknown;
}

type Named = { ticker?: string; symbol?: string } | null;

/** Tickers a sibling portfolio tool already priced or listed in this reply. */
function portfolioTickers(siblingCalls: SiblingCall[] | undefined): Set<string> {
  const out = new Set<string>();
  const add = (rows: unknown) => {
    if (!Array.isArray(rows)) return;
    for (const r of rows as Named[]) {
      const t = r?.ticker ?? r?.symbol;
      if (typeof t === 'string') out.add(t.toUpperCase());
    }
  };
  for (const c of siblingCalls ?? []) {
    const o = c.output as { positions?: unknown; holdings?: unknown; lists?: Array<{ picks?: unknown } | null> } | null;
    if (!o) continue;
    if (c.toolName === 'getPortfolioContext') add(o.positions);
    else if (c.toolName === 'getPortfolioReturn' || c.toolName === 'getDividendIncome') add(o.holdings);
    else if (c.toolName === 'getWatchlistPerformance') for (const l of o.lists ?? []) add(l?.picks);
  }
  return out;
}

/** Finds a live price for `ticker` from a sibling getLiveQuote call in the same message, if any. */
function resolveLivePrice(siblingCalls: SiblingCall[] | undefined, ticker: string | undefined): number | null {
  if (!siblingCalls || !ticker) return null;
  for (const call of siblingCalls) {
    if (call.toolName !== 'getLiveQuote') continue;
    const o = call.output as { ticker?: string; priceRaw?: number | null } | null;
    if (o && o.ticker === ticker && typeof o.priceRaw === 'number') return o.priceRaw;
  }
  return null;
}

export function ToolResultCard({
  toolName,
  output,
  siblingCalls,
  clientAction,
  actionOutcome,
  navigateDecision,
  onConfirmNavigate,
  onDeclineNavigate,
  isHistorical,
  onRetryAction,
  onConfirmAction,
  onCancelAction,
  onHoldingsAccessEnabled,
}: {
  toolName: string;
  output: unknown;
  /** Every completed tool call in the same message — used for cross-call lookups. */
  siblingCalls?: SiblingCall[];
  /** Present only when this call is a write-action (addHolding/updateHolding/removeHolding/createAlert/navigate). */
  clientAction?: ClientAction;
  actionOutcome?: ActionOutcome;
  /** Present only for a navigate clientAction that requires confirmation. */
  navigateDecision?: NavigateDecision;
  onConfirmNavigate?: () => void;
  onDeclineNavigate?: () => void;
  isHistorical?: boolean;
  onRetryAction?: () => void;
  /** Write actions wait for these: Confirm runs the change, Cancel records that nothing changed. */
  onConfirmAction?: () => void;
  onCancelAction?: () => void;
  /** getPortfolioContext came back with access off and the user turned it on. */
  onHoldingsAccessEnabled?: () => void;
}) {
  if (clientAction && clientAction.type === 'navigate') {
    if (!clientAction.requiresConfirmation) return null;
    return (
      <NavigateConfirmCard
        path={clientAction.path}
        confirmLabel={clientAction.confirmLabel}
        decision={navigateDecision}
        isHistorical={!!isHistorical}
        onConfirm={onConfirmNavigate ?? (() => {})}
        onDecline={onDeclineNavigate ?? (() => {})}
      />
    );
  }
  if (clientAction) {
    return (
      <ActionReceiptCard
        action={clientAction}
        outcome={actionOutcome}
        isHistorical={!!isHistorical}
        onRetry={onRetryAction}
        onConfirm={onConfirmAction}
        onCancel={onCancelAction}
      />
    );
  }

  if (!output || typeof output !== 'object') return null;
  if ('error' in (output as Record<string, unknown>)) return null;

  // Either portfolio tool can say access is off; one button per reply is enough.
  if ((output as { holdingsAccess?: string }).holdingsAccess === 'off') {
    const first = siblingCalls?.find((c) => (c.output as { holdingsAccess?: string } | null)?.holdingsAccess === 'off');
    if (first && first.output !== output) return null;
    return <HoldingsAccessCard isHistorical={!!isHistorical} onEnabled={onHoldingsAccessEnabled} />;
  }

  switch (toolName) {
    case 'getHealthScore': {
      const o = output as Partial<HealthScoreOutput>;
      if (!o.categories || typeof o.score !== 'number') return null;
      return <HealthScoreResultCard output={o as HealthScoreOutput} />;
    }
    case 'getLiveQuote': {
      // Prices fetched to value the user's holdings are inputs to that answer,
      // not something asked about: a card per holding buried the reply (2026-12-09).
      // Only those: a quote the user asked for next to a portfolio answer still shows.
      const o = output as Partial<LiveQuoteOutput>;
      if (o.ticker && portfolioTickers(siblingCalls).has(o.ticker.toUpperCase())) return null;
      if (!o.price || !o.changePercent) return null;
      return <LiveQuoteResultCard output={o as LiveQuoteOutput} />;
    }
    case 'getTechnicals': {
      const o = output as Partial<TechnicalsOutput>;
      if (typeof o.price !== 'number' || !Array.isArray(o.movingAverages) || !o.high52w) return null;
      return <TechnicalsResultCard output={o as TechnicalsOutput} />;
    }
    case 'getKeyStatistics': {
      const o = output as Partial<KeyStatisticsOutput> & { ticker?: string };
      if (!o.marketCap) return null;
      return <KeyStatisticsResultCard output={o as KeyStatisticsOutput} livePrice={resolveLivePrice(siblingCalls, o.ticker)} />;
    }
    case 'getCompanyProfile':
    case 'getLiveCompanyProfile': {
      const o = output as Partial<CompanyProfileOutput>;
      if (!o.name) return null;
      return <CompanyProfileResultCard output={o as CompanyProfileOutput} />;
    }
    case 'getCompanyFinancials': {
      if (!Array.isArray(output)) return null;
      return <CompanyFinancialsResultCard output={output as CompanyFinancialsRow[]} />;
    }
    case 'getEarningsData': {
      // A bare array in chats saved before the result carried its ticker.
      if (Array.isArray(output)) return <EarningsResultCard output={output as EarningsRow[]} />;
      const o = output as { ticker?: string; history?: EarningsRow[] };
      if (!Array.isArray(o.history)) return null;
      return <EarningsResultCard output={o.history} ticker={o.ticker} />;
    }
    case 'getCompanyMetrics': {
      const o = output as Partial<CompanyMetricsOutput>;
      if (!Array.isArray(o.rows) || o.rows.length === 0) return null;
      return <CompanyMetricsResultCard output={o as CompanyMetricsOutput} />;
    }
    case 'compareCompanies': {
      const o = output as Partial<ComparisonOutput>;
      if (!Array.isArray(o.comparison) || o.comparison.length === 0) return null;
      return <ComparisonResultCard output={o as ComparisonOutput} />;
    }
    case 'getInsiderActivity': {
      const o = output as Partial<InsiderActivityOutput>;
      if (!o.tradeCount) return null;
      return <InsiderActivityResultCard output={o as InsiderActivityOutput} />;
    }
    case 'screenStocks': {
      const o = output as Partial<ScreenStocksOutput>;
      if (!Array.isArray(o.results) || o.results.length === 0) return null;
      return <ScreenStocksResultCard output={o as ScreenStocksOutput} />;
    }
    default:
      return null;
  }
}
