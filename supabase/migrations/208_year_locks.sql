-- What each person owned and followed at the end of 2026, so /2026 stays their
-- 2026 when they buy, sell or follow something in January. A copy, because many
-- positions (broker syncs) have no purchase date to work it out from later.
-- Refreshed every December night by /api/cron/lock-year; read from January 1
-- (lib/year/year-lock.ts). Can be dropped once /2026 is retired.

create table if not exists public.year_locks (
  user_id uuid primary key references public.users(id) on delete cascade,
  holdings jsonb not null,
  ever_owned text[] not null,
  watchlist jsonb not null,
  bull integer not null,
  taken_at timestamptz not null default now()
);

-- No policy: only the service role reads or writes it.
alter table public.year_locks enable row level security;
revoke all on public.year_locks from anon, authenticated;

-- Returns how many people were copied. Does nothing once the year is over.
create or replace function public.take_year_locks() returns integer
language plpgsql set search_path = '' as $$
declare n integer;
begin
  if now() >= '2027-01-01T00:00:00Z' then return 0; end if;
  insert into public.year_locks (user_id, holdings, ever_owned, watchlist, bull, taken_at)
  select u.id,
    -- The open positions only, the same rule as OPEN_POSITION_FILTER.
    coalesce((select jsonb_agg(jsonb_build_object('symbol', h.symbol, 'quantity', h.quantity, 'avg_price', h.avg_price, 'trading_currency', h.trading_currency))
      from public.user_holdings h where h.user_id = u.id and (h.quantity is null or h.quantity > 0.000000001)), '[]'),
    array(select upper(symbol) from public.user_holdings where user_id = u.id
      union select upper(symbol) from public.holding_purchases where user_id = u.id
      union select upper(symbol) from public.holding_sales where user_id = u.id),
    coalesce((select jsonb_agg(jsonb_build_object('symbol', w.symbol, 'added_at', w.added_at) order by w.added_at)
      from public.user_watchlist w where w.user_id = u.id), '[]'),
    (select count(*) from public.ai_conversations c
      cross join lateral jsonb_array_elements(case when jsonb_typeof(c.messages) = 'array' then c.messages else '[]' end) m
      where c.user_id = u.id and c.created_at >= '2026-01-01T00:00:00Z' and c.created_at < '2027-01-01T00:00:00Z' and m->>'role' = 'user'),
    now()
  from public.users u
  on conflict (user_id) do update set holdings = excluded.holdings, ever_owned = excluded.ever_owned,
    watchlist = excluded.watchlist, bull = excluded.bull, taken_at = excluded.taken_at;
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.take_year_locks() from public, anon, authenticated;
grant execute on function public.take_year_locks() to service_role;
