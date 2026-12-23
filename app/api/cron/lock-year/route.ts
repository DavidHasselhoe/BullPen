/**
 * Copies what everyone owns and follows, for /2026
 * GET /api/cron/lock-year
 *
 * Every December night at 23:50 UTC, so a failed last night still leaves the
 * one before. The database function does nothing once the year is over.
 */

import { NextRequest, NextResponse } from 'next/server';
import { withCronReport } from '@/lib/cron/report';
import { logSecurityEvent } from '@/lib/security/security-events';
import { createServerClient } from '@/lib/supabase/client';

export const maxDuration = 60;

async function handleGET(request: NextRequest): Promise<NextResponse> {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    logSecurityEvent('cron_secret_mismatch', { path: '/api/cron/lock-year' });
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data, error } = await createServerClient().rpc('take_year_locks' as never);
  if (error) {
    console.error('[lock-year] failed', error);
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
  return NextResponse.json({ people: data });
}

export const GET = withCronReport('lock-year', handleGET);
