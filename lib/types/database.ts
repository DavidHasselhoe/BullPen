// BullPen Database Types
// Auto-generated types matching Supabase schema
// Keep in sync with migrations in supabase/migrations/

export type MetricType = 
  | 'revenue'
  | 'cost_of_revenue'
  | 'gross_profit'
  | 'operating_income'
  | 'net_income'
  | 'eps_basic'
  | 'eps_diluted'
  | 'total_assets'
  | 'total_liabilities'
  | 'shareholders_equity'
  | 'operating_cash_flow'
  | 'free_cash_flow'
  | 'capital_expenditures'
  | 'shares_outstanding'
  | 'other';

export type PeriodType = 'annual' | 'quarterly' | 'ttm' | 'ytd';

export type TrendType =
  | 'sustained_growth'
  | 'sustained_decline'
  | 'acceleration'
  | 'deceleration'
  | 'volatility_increase'
  | 'divergence';

export type TrendDirection = 'positive' | 'negative' | 'neutral';


// =====================================================
// TABLE TYPES
// =====================================================

export interface Company {
  id: string;
  ticker: string;
  name: string;
  cik: string;
  sector: string | null;
  industry: string | null;
  description: string | null;
  sic_code: string | null;
  incorporation_location: string | null;
  fiscal_year_end: string | null;
  fiscal_year_end_month: number | null;
  fiscal_year_end_day: number | null;
  employee_count: number | null;
  employee_count_is_estimated: boolean | null;
  shares_outstanding: number | null;
  logo_url: string | null;
  logo_source: 'brand' | 'wikipedia' | 'manual' | null;
  logo_updated_at: string | null;
  fundamentals_last_change: string | null;
  fundamentals_checked_at: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface User {
  id: string;
  email: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
  role: string;
  bio: string | null;
  experience_level: 'beginner' | 'intermediate' | 'advanced' | null;
  market_focus: 'US' | 'EU' | 'BOTH' | null;
  risk_profile: 'conservative' | 'balanced' | 'aggressive' | null;
  // INTEGER in DB (migration 026): 1 = free, 2 = admin, 3 = paid Pro.
  // Use `tierFromUser()` / `isPro()` from `lib/billing/tier.ts` instead of comparing directly.
  account_tier: number | null;
  // Referral-reward bonus Pro access (migrations 114/115) — independent of account_tier.
  pro_bonus_until: string | null;
  settings: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
  last_login_at: string | null;
}

export interface UserHolding {
  id: string;
  user_id: string;
  symbol: string;
  company_name: string;
  quantity: number | null;
  avg_price: number | null;
  date_purchased: string | null;
  source: 'manual' | 'snaptrade';
  brokerage_account_id: string | null;
  alerts_enabled: boolean;
  asset_type: 'stock' | 'crypto' | 'commodity' | 'forex' | 'etf' | null;
  /** ISO 4217 home currency at purchase time (e.g. 'NOK') */
  purchase_currency: string | null;
  /** 1 USD = X purchase_currency on date_purchased */
  purchase_fx_rate: number | null;
  /** ISO 4217 currency the asset trades in (e.g. 'USD', 'NOK', 'EUR') — the currency avg_price is in. NULL = unknown. */
  trading_currency: string | null;
  /** ISO 10383 market identifier code for the specific listing this holding
   *  was resolved to (e.g. 'XNGS', 'XSTU'). NULL = no specific listing
   *  pinned; quote fetches fall back to an ambiguous bare-symbol lookup. */
  mic_code: string | null;
  /** Human-readable exchange name paired with mic_code, display only. */
  exchange: string | null;
  created_at: string;
  updated_at: string;
  /** Not a real `user_holdings` column — attached by getHoldings() from `companies.logo_url` so the first fetch already carries it, instead of a second client-side query. */
  logo_url?: string | null;
  /** Not a real column either: the short, properly cased name ("Amazon", not "AMAZON COM INC"), attached by getHoldings(). */
  display_name?: string | null;
}

export interface HoldingSale {
  id: string;
  user_id: string;
  original_holding_id: string | null;
  symbol: string;
  company_name: string;
  quantity_sold: number;
  avg_cost_basis: number;
  sale_price: number;
  realized_pl: number;
  sale_date: string;
  trading_currency: string | null;
  asset_type: string | null;
  created_at: string;
}

export type InsertHoldingSale = Omit<HoldingSale, 'id' | 'created_at'> & {
  id?: string;
};

export interface HoldingPurchase {
  id: string;
  user_id: string;
  holding_id: string;
  symbol: string;
  company_name: string;
  quantity: number;
  price: number;
  purchase_date: string;
  purchase_currency: string | null;
  purchase_fx_rate: number | null;
  trading_currency: string | null;
  asset_type: string | null;
  created_at: string;
}

export type InsertHoldingPurchase = Omit<HoldingPurchase, 'id' | 'created_at'> & {
  id?: string;
};

export interface PortfolioActivity {
  id: string;
  user_id: string;
  symbol: string;
  company_name: string;
  action: 'opened' | 'increased' | 'trimmed' | 'closed';
  percent_change: number | null;
  created_at: string;
}

export interface WatchlistItem {
  id: string;
  user_id: string;
  symbol: string;
  company_name: string;
  alerts_enabled: boolean;
  added_at: string;
}

export interface BrokerageConnection {
  id: string;
  user_id: string;
  snaptrade_account_id: string;
  authorization_id: string | null;
  account_name: string | null;
  brokerage_name: string | null;
  brokerage_slug: string | null;
  account_number: string | null;
  account_type: string | null;
  is_active: boolean;
  last_synced_at: string | null;
  created_at: string;
}

export type InsertUserHolding = Omit<UserHolding, 'id' | 'created_at' | 'updated_at'> & {
  id?: string;
};

export type UpdateUserHolding = Partial<Omit<UserHolding, 'id' | 'created_at' | 'updated_at'>> & {
  id?: string;
};

export interface Trend {
  id: string;
  company_id: string;
  metric_type: string;
  period_type: PeriodType;
  trend_type: TrendType;
  direction: TrendDirection;
  strength: number;
  explanation: string;
  periods_analyzed: number;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface CompanyIndex {
  id: string;
  ticker: string;
  name: string;
  cik: string;
  normalized_ticker: string;
  normalized_name: string;
  created_at: string;
  updated_at: string;
}

export interface Exchange {
  code: string;
  name: string;
  country: string;
  timezone: string;
  open_time: string;
  close_time: string;
  /** For exchanges with a lunch trading halt (e.g. Tokyo, Shanghai) — local time the morning session ends. Null for continuously-trading exchanges. */
  midday_close_time: string | null;
  /** Local time the afternoon session resumes. Null for continuously-trading exchanges. */
  midday_open_time: string | null;
  created_at: string;
}

export interface ExchangeHoliday {
  id: string;
  exchange_code: string;
  date: string;
  type: 'closed' | 'early_close';
  early_close_time: string | null;
  description: string | null;
  created_at: string;
}

export interface MarketStatus {
  exchange: Exchange;
  isOpen: boolean;
  nextOpenTime: Date | null;
  nextCloseTime: Date | null;
  timeUntilOpen: number | null; // milliseconds
  timeUntilClose: number | null; // milliseconds
  currentTime: Date;
  isHoliday: boolean;
  /** Why the market keeps unusual hours: today's early-close name, or the
   *  full-closure holiday the wait for `nextOpenTime` spans ("Thanksgiving"). */
  holidayName: string | null;
  isEarlyClose: boolean;
  earlyCloseTime: Date | null;
}

// =====================================================
// INSERT TYPES (OMIT AUTO-GENERATED FIELDS)
// =====================================================

export type InsertTrend = Omit<Trend, 'id' | 'created_at' | 'updated_at'> & {
  id?: string;
  metadata?: Record<string, unknown>;
};
