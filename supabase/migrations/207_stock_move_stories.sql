-- ---------------------------------------------------------------------------
-- Each day's Why Today answer, kept after its Redis copy expires, so the stock
-- page's chart can tell what happened on a big-move day ("Tap a number to see
-- what happened"). One row per stock per ET session per language: the last
-- answer written that day wins, the same one the page showed at the time.
--
-- Written by lib/ai/why-today.ts (keepWhyStory) whenever an answer is cached.
-- Filled from 2026-12-16 on; days before that have no story.
--
-- Server-only: RLS on with no policies, read through the service role by
-- /api/stock/[ticker]/move-stories.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.stock_move_stories (
  ticker       text        NOT NULL,
  session_date date        NOT NULL,
  language     text        NOT NULL,
  change_pct   numeric     NOT NULL,
  text         text        NOT NULL,
  generated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (ticker, session_date, language)
);

ALTER TABLE public.stock_move_stories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stock_move_stories FROM anon, authenticated;
