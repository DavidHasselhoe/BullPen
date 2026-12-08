-- "Today on your stocks" on Holdings (docs/research/holdings-ai-insights-2026-12-08.md).
-- One row per fact shown to a user: both the seen store (a key is never shown to
-- the same user twice, enforced by the unique index) and the day's card (rows
-- whose shown_at falls on today, New York time). `numbers` holds the fact's real
-- figures; the sentence is an i18n template rendered at view time, so no text is
-- stored. Written only by the API route with the service role.

create table if not exists public.holding_insights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  key text not null,
  type text not null,
  shown_at timestamptz not null default now(),
  numbers jsonb not null default '{}'::jsonb
);

create unique index if not exists holding_insights_user_key on public.holding_insights (user_id, key);
create index if not exists holding_insights_user_shown on public.holding_insights (user_id, shown_at desc);

alter table public.holding_insights enable row level security;

-- Users may read their own rows; nobody writes through the API key.
drop policy if exists holding_insights_select_own on public.holding_insights;
create policy holding_insights_select_own on public.holding_insights
  for select to authenticated
  using ((select auth.uid()) = user_id);
