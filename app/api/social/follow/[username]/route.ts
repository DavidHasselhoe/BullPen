import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/security/api-security';
import { createSessionClient } from '@/lib/auth/server-session';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Match /api/users/[username]: username first, then UUID → id (for members without a username). */
async function resolveTargetUserId(
  supabase: Awaited<ReturnType<typeof createSessionClient>>,
  slug: string
): Promise<string | null> {
  if (!slug || slug.length < 1 || slug.length > 60) return null;

  const { data: byUsername } = await supabase
    .from('users')
    .select('id')
    .eq('username', slug)
    .maybeSingle();

  if (byUsername?.id) return byUsername.id as string;

  if (UUID_RE.test(slug)) {
    const { data: byId } = await supabase.from('users').select('id').eq('id', slug).maybeSingle();
    if (byId?.id) return byId.id as string;
  }

  return null;
}

/** GET /api/social/follow/[username] — follow stats + isFollowing for current user */
async function getHandler(
  _req: NextRequest,
  context: { params: Promise<{ username: string }> },
  session: { userId: string }
): Promise<NextResponse> {
  const { username: slug } = await context.params;
  const supabase = await createSessionClient();

  const targetId = await resolveTargetUserId(supabase, slug);
  if (!targetId) {
    return (
      NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
    );
  }

  const [followersRes, followingRes, isFollowingRes] = await Promise.all([
    supabase.from('user_follows').select('follower_id', { count: 'exact', head: true }).eq('following_id', targetId),
    supabase.from('user_follows').select('following_id', { count: 'exact', head: true }).eq('follower_id', targetId),
    supabase.from('user_follows').select('follower_id').eq('follower_id', session.userId).eq('following_id', targetId).maybeSingle(),
  ]);

  return (
    NextResponse.json({
      success: true,
      followers: followersRes.count ?? 0,
      following: followingRes.count ?? 0,
      isFollowing: !!isFollowingRes.data,
    })
  );
}

/** POST /api/social/follow/[username] — follow */
async function postHandler(
  _req: NextRequest,
  context: { params: Promise<{ username: string }> },
  session: { userId: string }
): Promise<NextResponse> {
  const { username: slug } = await context.params;
  const supabase = await createSessionClient();

  const targetId = await resolveTargetUserId(supabase, slug);
  if (!targetId) {
    return (
      NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
    );
  }

  if (targetId === session.userId) {
    return (
      NextResponse.json({ success: false, error: 'Cannot follow yourself' }, { status: 400 })
    );
  }

  const { error } = await supabase
    .from('user_follows')
    .upsert({ follower_id: session.userId, following_id: targetId }, { onConflict: 'follower_id,following_id', ignoreDuplicates: true });

  if (error) {
    return (
      NextResponse.json({ success: false, error: 'Failed to follow' }, { status: 500 })
    );
  }

  return NextResponse.json({ success: true });
}

/** DELETE /api/social/follow/[username] — unfollow */
async function deleteHandler(
  _req: NextRequest,
  context: { params: Promise<{ username: string }> },
  session: { userId: string }
): Promise<NextResponse> {
  const { username: slug } = await context.params;
  const supabase = await createSessionClient();

  const targetId = await resolveTargetUserId(supabase, slug);
  if (!targetId) {
    return (
      NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
    );
  }

  await supabase
    .from('user_follows')
    .delete()
    .eq('follower_id', session.userId)
    .eq('following_id', targetId);

  return NextResponse.json({ success: true });
}

export const GET = withAuth(getHandler);
export const POST = withAuth(postHandler);
export const DELETE = withAuth(deleteHandler);
