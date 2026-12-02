-- ---------------------------------------------------------------------------
-- Official daily closing prices for S&P 500 members, one row per stock per
-- trading day. Feeds the heatmap's 1W / 1M / YTD views.
--
-- Filled once from TwelveData /time_series (scripts/backfill-daily-closes.ts,
-- back to 2025-12-31 so YTD 2026 has its base), then every trading morning by
-- /api/cron/record-daily-closes from the quotes' previous_close.
--
-- Server-only: RLS on with no policies, read through the service role by
-- /api/tools/heatmap.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.daily_closes (
  ticker     text        NOT NULL,
  date       date        NOT NULL,
  close      numeric     NOT NULL CHECK (close > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (ticker, date)
);

-- The heatmap reads every ticker's close on one date at a time.
CREATE INDEX IF NOT EXISTS daily_closes_date_idx ON public.daily_closes (date);

ALTER TABLE public.daily_closes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.daily_closes FROM anon, authenticated;
