-- Supabase advisor fixes (2026-11-28).

-- 1. Pin search_path. The function only uses pg_catalog built-ins, which stay visible with an empty path.
ALTER FUNCTION public.norm_company_name(text) SET search_path = '';

-- 2. Evaluate auth.uid() once per query instead of once per row.
ALTER POLICY "Users can delete own push subscriptions" ON public.push_subscriptions
  USING (user_id = (select auth.uid()));
ALTER POLICY "Users can view own push subscriptions" ON public.push_subscriptions
  USING (user_id = (select auth.uid()));
ALTER POLICY "Users read own watchlist removals" ON public.watchlist_removals
  USING (user_id = (select auth.uid()));

-- 3. Cover the user_id foreign key, which the RLS policy above also filters on.
CREATE INDEX IF NOT EXISTS idx_watchlist_removals_user ON public.watchlist_removals (user_id);
