import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/security/api-security';
import { createSessionClient } from '@/lib/auth/server-session';

/** DELETE /api/social/thesis/delete/[id] — delete own thesis */
async function handler(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
  session: { userId: string }
): Promise<NextResponse> {
  const { id } = await context.params;
  const supabase = await createSessionClient();

  // RLS enforces ownership, but double-check user_id to return proper 403
  const { data: existing } = await supabase
    .from('stock_theses')
    .select('user_id')
    .eq('id', id)
    .single();

  if (!existing) {
    return (
      NextResponse.json({ success: false, error: 'Thesis not found' }, { status: 404 })
    );
  }
  if ((existing as { user_id: string }).user_id !== session.userId) {
    return (
      NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    );
  }

  await supabase.from('stock_theses').delete().eq('id', id);

  return NextResponse.json({ success: true });
}

export const DELETE = withAuth(handler);
