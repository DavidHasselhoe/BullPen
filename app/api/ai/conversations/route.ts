/**
 * GET /api/ai/conversations
 * Lists the current user's "Ask Bull" chat history — id, title, and last-updated
 * time only (not the full message list, kept light for the history dropdown).
 * Every chat, with no cap: one that isn't listed can't be opened or deleted.
 */

import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/security/api-security';
import { createServerClient } from '@/lib/supabase/client';
import { fetchAllPages } from '@/lib/supabase/paging';

async function handler(
  _request: NextRequest,
  _ctx: unknown,
  session: { userId: string }
): Promise<NextResponse> {
  const supabase = createServerClient();

  const { rows: conversations, error } = await fetchAllPages(() =>
    supabase
      .from('ai_conversations')
      .select('id, title, updated_at')
      .eq('user_id', session.userId)
      .order('updated_at', { ascending: false })
      .order('id')
  );

  if (error) {
    return (
      NextResponse.json({ success: false, error: 'Database error' }, { status: 500 })
    );
  }

  return (
    NextResponse.json({ success: true, conversations })
  );
}

export const GET = withAuth(handler);
