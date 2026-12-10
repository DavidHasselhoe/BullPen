import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/security/api-security';
import { createSessionClient } from '@/lib/auth/server-session';

/** PATCH /api/social/thesis/reply/[replyId] */
async function patchHandler(
  req: NextRequest,
  context: { params: Promise<{ replyId: string }> },
  session: { userId: string },
): Promise<NextResponse> {
  const { replyId } = await context.params;
  const body = await req.json().catch(() => ({}));
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  if (!content || content.length > 280) {
    return (
      NextResponse.json({ success: false, error: 'Content must be 1–280 characters' }, { status: 400 })
    );
  }

  const supabase = await createSessionClient();

  const { error } = await supabase
    .from('stock_thesis_replies')
    .update({ content })
    .eq('id', replyId)
    .eq('user_id', session.userId); // RLS + explicit author check

  if (error) {
    return (
      NextResponse.json({ success: false, error: 'Failed to update reply' }, { status: 500 })
    );
  }

  return NextResponse.json({ success: true });
}

/** DELETE /api/social/thesis/reply/[replyId] */
async function deleteHandler(
  _req: NextRequest,
  context: { params: Promise<{ replyId: string }> },
  session: { userId: string },
): Promise<NextResponse> {
  const { replyId } = await context.params;
  const supabase = await createSessionClient();

  const { error } = await supabase
    .from('stock_thesis_replies')
    .delete()
    .eq('id', replyId)
    .eq('user_id', session.userId); // RLS + explicit author check

  if (error) {
    return (
      NextResponse.json({ success: false, error: 'Failed to delete reply' }, { status: 500 })
    );
  }

  return NextResponse.json({ success: true });
}

export const PATCH = withAuth(patchHandler);
export const DELETE = withAuth(deleteHandler);
