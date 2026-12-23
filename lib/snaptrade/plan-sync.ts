import { isOpenPosition } from '@/lib/holdings/open-position';

/** One connected account. `positions` is null when we could not read it, which is not the same as empty. */
export interface AccountPositions {
  id: string;
  positions: BrokerPosition[] | null;
}

export interface BrokerPosition {
  symbol?: { symbol?: { symbol?: string; description?: string | null } };
  units?: number | null;
  fractional_units?: number | null;
  average_purchase_price?: number | null;
}

export interface ExistingHolding {
  symbol: string;
  quantity: number | null;
  source: string;
  brokerage_account_id: string | null;
}

export interface SyncRow {
  symbol: string;
  company_name: string;
  quantity: number;
  avg_price: number | null;
  brokerage_account_id: string;
}

export interface SyncPlan {
  rows: SyncRow[];
  /** Synced holdings the broker no longer has: their quantity goes to 0. */
  sold: string[];
  /** Symbols the user typed in themselves. One row per symbol, so theirs stays and the broker's is skipped. */
  kept: string[];
}

/** What a sync writes, from what each account returned and what is saved now. Pure, so it can be tested. */
export function planSync(accounts: AccountPositions[], existing: ExistingHolding[]): SyncPlan {
  const totals = new Map<string, SyncRow & { cost: number }>();
  for (const { id, positions } of accounts) {
    for (const p of positions ?? []) {
      const symbol = p.symbol?.symbol?.symbol?.toUpperCase();
      // `units` already includes the fraction; adding the deprecated fractional_units counted it twice.
      const quantity = p.units ?? p.fractional_units ?? 0;
      if (!symbol || quantity <= 0) continue;
      const price = p.average_purchase_price ?? null;

      const t = totals.get(symbol) ?? {
        symbol,
        company_name: p.symbol?.symbol?.description || symbol,
        quantity: 0,
        avg_price: null,
        brokerage_account_id: id,
        cost: 0,
      };
      // Average over all shares only when every account gave a price: a missing one is unknown, not $0.
      const priced = price != null && (t.quantity === 0 || t.avg_price != null);
      t.cost += (price ?? 0) * quantity;
      t.quantity += quantity;
      t.avg_price = priced ? t.cost / t.quantity : null;
      totals.set(symbol, t);
    }
  }

  const saved = new Map(existing.map((h) => [h.symbol.toUpperCase(), h]));
  // An account we could not read may hold the missing shares, so nothing is removed or lowered until all are in.
  const complete = accounts.every((a) => a.positions !== null);
  const rows: SyncRow[] = [];
  const kept: string[] = [];
  for (const { cost: _cost, ...row } of totals.values()) {
    const h = saved.get(row.symbol);
    if (h && isOpenPosition(h) && h.source !== 'snaptrade') kept.push(row.symbol);
    else if (complete || !h || row.quantity >= (h.quantity ?? 0)) rows.push(row);
  }

  // Holdings from a disconnected broker stay: only accounts we just read can say a stock is gone.
  const connected = new Set(accounts.map((a) => a.id));
  const sold = !complete ? [] : existing
    .filter((h) => h.source === 'snaptrade' && isOpenPosition(h) && !totals.has(h.symbol.toUpperCase())
      && h.brokerage_account_id != null && connected.has(h.brokerage_account_id))
    .map((h) => h.symbol);

  return { rows, sold, kept };
}
