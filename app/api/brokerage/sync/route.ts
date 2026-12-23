// POST /api/brokerage/sync
// Reads every connected account's positions from SnapTrade and saves them into
// user_holdings, one row per symbol. What to write is decided in planSync.

import { NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/client';
import { getCurrentUserId } from '@/lib/auth/server-session';
import { withRateLimit } from '@/lib/security/api-security';
import { getSnapTradeClient, isSnapTradeConfigured } from '@/lib/snaptrade/client';
import { planSync, type AccountPositions } from '@/lib/snaptrade/plan-sync';

async function handler() {
  const userId = await getCurrentUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!isSnapTradeConfigured()) {
    return NextResponse.json({ error: 'Brokerage integration not configured' }, { status: 503 });
  }

  const supabase = createServerClient();

  // Fetch stored SnapTrade credentials
  const { data: snapUser } = await supabase
    .from('snaptrade_users')
    .select('snaptrade_user_id, user_secret')
    .eq('user_id', userId)
    .maybeSingle();

  if (!snapUser) {
    return NextResponse.json({ error: 'No brokerage connection found. Connect first.' }, { status: 400 });
  }

  try {
    const snaptrade = getSnapTradeClient();

    const auth = { userId: snapUser.snaptrade_user_id, userSecret: snapUser.user_secret };
    const { data: accountList } = await snaptrade.accountInformation.listUserAccounts(auth);
    const live = Array.isArray(accountList) ? accountList : [];

    // One call per account: getAllUserHoldings returns 410 Gone for customers
    // who signed up after 2026-04-25, and it can't say which account failed.
    const accounts: AccountPositions[] = await Promise.all(live.map(async (a) => {
      // Before the first sync finishes, an empty list means "not yet", not "nothing".
      if (a.sync_status?.holdings?.initial_sync_completed === false) return { id: a.id, positions: null };
      try {
        const { data } = await snaptrade.accountInformation.getUserAccountPositions({ ...auth, accountId: a.id });
        return { id: a.id, positions: Array.isArray(data) ? data : null };
      } catch (err) {
        console.error('[brokerage/sync] account failed:', err instanceof Error ? err.message : err);
        return { id: a.id, positions: null };
      }
    }));

    const readIds = accounts.filter((a) => a.positions !== null).map((a) => a.id);
    if (live.length > 0 && readIds.length === 0) {
      // `pending`: the connection is fine, the broker's first sync just isn't done.
      const pending = live.some((a) => a.sync_status?.holdings?.initial_sync_completed === false);
      return NextResponse.json({ error: 'Your broker is not ready yet. Try syncing again in a few minutes.', pending }, { status: 502 });
    }

    // closed-ok: planSync needs sold rows too, a broker holding may reopen one.
    const { data: existing, error: existingError } = await supabase
      .from('user_holdings')
      .select('symbol, quantity, source, brokerage_account_id')
      .eq('user_id', userId);
    if (existingError) throw new Error(`Failed to read holdings: ${existingError.message}`);

    const { rows, sold, kept } = planSync(accounts, existing ?? []);

    if (rows.length > 0) {
      const { error } = await supabase
        .from('user_holdings')
        .upsert(rows.map((r) => ({ ...r, user_id: userId, source: 'snaptrade' })), { onConflict: 'user_id,symbol' });
      if (error) throw new Error(`Failed to save positions: ${error.message}`);
    }

    // Quantity 0 is how a sold position is stored: hidden everywhere, history kept.
    if (sold.length > 0) {
      const { error } = await supabase
        .from('user_holdings')
        .update({ quantity: 0 })
        .eq('user_id', userId)
        .eq('source', 'snaptrade')
        .in('symbol', sold);
      if (error) throw new Error(`Failed to mark sold positions: ${error.message}`);
    }

    if (readIds.length > 0) {
      await supabase
        .from('brokerage_connections')
        .update({ last_synced_at: new Date().toISOString(), is_active: true })
        .eq('user_id', userId)
        .in('snaptrade_account_id', readIds);
    }

    return NextResponse.json({
      success: true,
      synced: rows.length,
      accounts: live.length,
      sold,
      kept,
      failedAccounts: live.length - readIds.length,
    });
  } catch (err) {
    console.error('[brokerage/sync]', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'Could not sync with your broker. Please try again.' }, { status: 500 });
  }
}

// Each call reaches SnapTrade, which bills and limits per call.
export const POST = withRateLimit(handler, { windowMs: 60_000, maxRequests: 6 });
