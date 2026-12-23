'use server';

import { after } from 'next/server';
import { createServerClient } from '@/lib/supabase/client';
import { createClient } from '@supabase/supabase-js';
import { getCurrentUserId } from '@/lib/auth/server-session';
import { getStripe } from '@/lib/billing/stripe';
import { fetchAllPages } from '@/lib/supabase/paging';
import { deletePostHogPerson } from '@/lib/analytics/delete-person';
import { getSnapTradeClient, isSnapTradeConfigured } from '@/lib/snaptrade/client';

/**
 * Deletes all user data from Supabase and then removes the auth user.
 * Must run server-side because deleting auth users requires the service role key.
 * Resolves the user from the session — never trusts client-provided userId.
 */
export async function deleteAccount(): Promise<{ success: boolean; error?: string }> {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return { success: false, error: 'Not authenticated' };
    }

    const supabase = createServerClient();

    // Cancel any live Stripe subscription FIRST. Deleting the account used to
    // leave it running: the user kept being billed with no account left to
    // cancel from. If Stripe can't cancel, stop here rather than delete.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: billing } = await (supabase as any)
      .from('users')
      .select('stripe_customer_id')
      .eq('id', userId)
      .maybeSingle();
    const customerId = (billing as { stripe_customer_id: string | null } | null)?.stripe_customer_id;
    if (customerId) {
      const stripe = getStripe();
      if (!stripe) return { success: false, error: 'Billing is unavailable right now, so your subscription could not be cancelled. Please try again later.' };
      const subs = await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 100 });
      for (const sub of subs.data) {
        if (sub.status !== 'canceled' && sub.status !== 'incomplete_expired') {
          await stripe.subscriptions.cancel(sub.id);
        }
      }
    }

    // Delete the user's avatar from Storage — not covered by the DB cascade below,
    // since it lives in `user-avatars`, not a table. Filename is `{userId}.{ext}`
    // (see lib/storage/avatar-upload.ts) and only one extension is ever present at
    // a time (upload always upserts), so try all three; Supabase Storage's remove()
    // is a no-op for paths that don't exist rather than erroring. Best-effort — a
    // storage hiccup must never block the user from deleting their account.
    const { error: avatarError } = await supabase.storage
      .from('user-avatars')
      .remove(['jpg', 'png', 'webp'].map((ext) => `${userId}.${ext}`));
    if (avatarError) {
      console.error(`[deleteAccount] avatar cleanup failed for ${userId}:`, avatarError.message);
    }

    // SnapTrade keeps its own copy of the broker connection until told to delete
    // the user. Must run before the cascade below drops the snaptrade_users row.
    // Best-effort like the avatar: a connection made under a rotated client key
    // rejects every call, and that must not trap someone in their account.
    const { data: snapUser } = await supabase
      .from('snaptrade_users')
      .select('snaptrade_user_id')
      .eq('user_id', userId)
      .maybeSingle();
    if (snapUser && isSnapTradeConfigured()) {
      try {
        await getSnapTradeClient().authentication.deleteSnapTradeUser({ userId: snapUser.snaptrade_user_id });
      } catch (err) {
        console.error(`[deleteAccount] SnapTrade cleanup failed for ${userId}:`, err instanceof Error ? err.message : err);
      }
    }

    // Delete user data (cascade handles related rows if FK is set up, but be explicit)
    const { error: holdingsError } = await supabase
      .from('user_holdings')
      .delete()
      .eq('user_id', userId);

    if (holdingsError) {
      return { success: false, error: `Failed to delete holdings: ${holdingsError.message}` };
    }

    const { error: userError } = await supabase
      .from('users')
      .delete()
      .eq('id', userId);

    if (userError) {
      return { success: false, error: `Failed to delete user profile: ${userError.message}` };
    }

    // Delete the auth user — requires service role key
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

    if (!serviceRoleKey || !supabaseUrl) {
      return { success: false, error: 'Server configuration error: missing service role key' };
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { error: authError } = await adminClient.auth.admin.deleteUser(userId);

    if (authError) {
      return { success: false, error: `Failed to delete auth user: ${authError.message}` };
    }

    // PostHog only deletes events it already has, and the browser sends its last
    // clicks in batches a few seconds late, so wait for those before asking.
    after(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10_000));
      await deletePostHogPerson(userId);
    });

    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unknown error during account deletion',
    };
  }
}

/**
 * Fetches all exportable data for the current user and returns it as a plain object.
 * Resolves the user from the session — never trusts client-provided userId.
 */
export async function exportUserData(): Promise<{
  success: boolean;
  data?: object;
  error?: string;
}> {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return { success: false, error: 'Not authenticated' };
    }

    const supabase = createServerClient();

    const [profileResult, holdingsResult, chatsResult] = await Promise.all([
      supabase.from('users').select('*').eq('id', userId).single(),
      // closed-ok: a data export includes sold positions.
      supabase.from('user_holdings').select('*').eq('user_id', userId),
      fetchAllPages(() =>
        supabase
          .from('ai_conversations')
          .select('id, title, messages, created_at, updated_at')
          .eq('user_id', userId)
          .order('created_at')
          .order('id')
      ),
    ]);

    if (profileResult.error) {
      return { success: false, error: profileResult.error.message };
    }
    if (chatsResult.error) {
      return { success: false, error: chatsResult.error };
    }

    return {
      success: true,
      data: {
        exportedAt: new Date().toISOString(),
        profile: profileResult.data,
        holdings: holdingsResult.data ?? [],
        bullChats: chatsResult.rows,
      },
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unknown error during data export',
    };
  }
}
