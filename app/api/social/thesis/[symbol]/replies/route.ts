import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/security/api-security';
import { createSessionClient } from '@/lib/auth/server-session';
import { loadAuthorLabels, canPost } from '@/lib/social/authors';

export interface ThesisReply {
  id: string;
  thesis_id: string;
  user_id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
  content: string;
  created_at: string;
  is_own: boolean;
}

/** GET /api/social/thesis/[symbol]/replies */
async function getHandler(
  _req: NextRequest,
  context: { params: Promise<{ symbol: string }> },
  session: { userId: string },
): Promise<NextResponse> {
  const { symbol: thesisId } = await context.params;
  const supabase = await createSessionClient();

  const { data: rows, error } = await supabase
    .from('stock_thesis_replies')
    .select('id, thesis_id, user_id, content, created_at')
    .eq('thesis_id', thesisId)
    .order('created_at', { ascending: true })
    .limit(100);

  if (error) {
    return (
      NextResponse.json({ success: false, error: 'Failed to fetch replies' }, { status: 500 })
    );
  }

  if (!rows || rows.length === 0) {
    return NextResponse.json({ success: true, replies: [] });
  }

  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const profileMap = await loadAuthorLabels(userIds);

  // An author who went private drops out for everyone but themselves.
  const visible = rows.filter((r) => r.user_id === session.userId || profileMap.get(r.user_id)?.is_public);

  const replies: ThesisReply[] = visible.map((r) => {
    const p = profileMap.get(r.user_id) ?? { username: null, full_name: null, avatar_url: null };
    return { ...r, username: p.username ?? null, full_name: p.full_name ?? null, avatar_url: p.avatar_url ?? null, is_own: r.user_id === session.userId };
  });

  return NextResponse.json({ success: true, replies });
}

/** POST /api/social/thesis/[symbol]/replies */
async function postHandler(
  req: NextRequest,
  context: { params: Promise<{ symbol: string }> },
  session: { userId: string },
): Promise<NextResponse> {
  const { symbol: thesisId } = await context.params;

  const body = await req.json().catch(() => null);
  const content = (body?.content as string | undefined)?.trim();

  if (!content || content.length < 1 || content.length > 280) {
    return (
      NextResponse.json({ success: false, error: 'Content must be 1–280 characters' }, { status: 400 })
    );
  }
  if (!(await canPost(session.userId))) {
    return (
      NextResponse.json({ success: false, error: 'profile_private' }, { status: 403 })
    );
  }

  const supabase = await createSessionClient();

  // Verify the parent thesis exists
  const { data: thesis } = await supabase
    .from('stock_theses')
    .select('id')
    .eq('id', thesisId)
    .single();

  if (!thesis) {
    return (
      NextResponse.json({ success: false, error: 'Thesis not found' }, { status: 404 })
    );
  }

  const { data, error } = await supabase
    .from('stock_thesis_replies')
    .insert({ thesis_id: thesisId, user_id: session.userId, content })
    .select()
    .single();

  if (error) {
    return (
      NextResponse.json({ success: false, error: 'Failed to post reply' }, { status: 500 })
    );
  }

  return NextResponse.json({ success: true, reply: data });
}

export const GET  = withAuth(getHandler);
export const POST = withAuth(postHandler);
