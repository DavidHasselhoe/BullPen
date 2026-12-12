/**
 * User Alerts — single-alert mutations.
 *
 *  PATCH  /api/alerts/[id]   → toggle pause/resume (body: { isActive: boolean })
 *  DELETE /api/alerts/[id]   → permanently remove
 *
 * These write with the service role, which skips RLS: the user_id filter is the
 * ownership check, and resuming has to check the free limit itself.
 */

import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/security/api-security';
import { createServerClient } from '@/lib/supabase/client';
import { ALERT_LIMIT_ERROR, canActivateAlert } from '@/lib/alerts/limit';
import { humanizeError } from '@/lib/errors/humanize';
import { PatchAlertPayloadSchema } from '@/types/alerts';

async function patchHandler(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
  session: { userId: string }
): Promise<NextResponse> {
  const { id } = await context.params;

  let payload;
  try {
    payload = PatchAlertPayloadSchema.parse(await req.json());
  } catch (err) {
    return (
      NextResponse.json({ success: false, error: humanizeError(err) }, { status: 400 })
    );
  }

  const supabase = createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;

  if (payload.isActive) {
    const { data: alert, error: readError } = await db
      .from('user_alerts')
      .select('symbol')
      .eq('id', id)
      .eq('user_id', session.userId)
      .maybeSingle();
    if (readError) return NextResponse.json({ success: false, error: humanizeError(readError) }, { status: 500 });
    if (!alert) return NextResponse.json({ success: false, error: 'This alert no longer exists.' }, { status: 404 });
    if (!(await canActivateAlert(session.userId, alert.symbol))) {
      return NextResponse.json(ALERT_LIMIT_ERROR, { status: 402 });
    }
  }

  const { error } = await db
    .from('user_alerts')
    // Resuming re-arms a level alert, so it can fire on the next check if the price is already past the level.
    .update(payload.isActive ? { is_active: true, armed: true } : { is_active: false })
    .eq('id', id)
    .eq('user_id', session.userId);

  if (error) {
    return (
      NextResponse.json({ success: false, error: humanizeError(error) }, { status: 500 })
    );
  }
  return NextResponse.json({ success: true });
}

async function deleteHandler(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
  session: { userId: string }
): Promise<NextResponse> {
  const { id } = await context.params;
  const supabase = createServerClient();
  const { error } = await supabase
    .from('user_alerts')
    .delete()
    .eq('id', id)
    .eq('user_id', session.userId);

  if (error) {
    return (
      NextResponse.json({ success: false, error: humanizeError(error) }, { status: 500 })
    );
  }
  return NextResponse.json({ success: true });
}

export const PATCH  = withAuth(patchHandler,  { rateLimit: { windowMs: 60_000, maxRequests: 60 } });
export const DELETE = withAuth(deleteHandler, { rateLimit: { windowMs: 60_000, maxRequests: 60 } });
