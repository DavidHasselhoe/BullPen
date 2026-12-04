/**
 * Deletes Bull chats 12 months after their last message.
 * GET /api/cron/purge-ai-conversations
 *
 * Daily 03:40 UTC (vercel.json). `updated_at` moves on every saved turn, so
 * continuing an old chat restarts its 12 months.
 *
 * The period is a promise made in three places: here, the Ask Bull consent
 * window (`termsGateDisclosureRetention`, all locales) and the Termly privacy
 * policy. Change all of them together, and bump AI_TERMS_VERSION.
 *
 * ?dryRun=1 counts what would be deleted and deletes nothing.
 */
import { NextRequest, NextResponse } from 'next/server';
import { withCronReport } from '@/lib/cron/report';
import { logSecurityEvent } from '@/lib/security/security-events';
import { createServerClient } from '@/lib/supabase/client';

const RETENTION_MONTHS = 12;

async function handleGET(request: NextRequest): Promise<NextResponse> {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    logSecurityEvent('cron_secret_mismatch', { path: '/api/cron/purge-ai-conversations' });
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const dryRun = request.nextUrl.searchParams.get('dryRun') === '1';
  const cutoff = new Date();
  cutoff.setUTCMonth(cutoff.getUTCMonth() - RETENTION_MONTHS);
  const before = cutoff.toISOString();

  const table = createServerClient().from('ai_conversations');
  const { count, error } = dryRun
    ? await table.select('id', { count: 'exact', head: true }).lt('updated_at', before)
    : await table.delete({ count: 'exact' }).lt('updated_at', before);

  if (error) {
    return NextResponse.json({ error: error.message, errors: [error.message] }, { status: 500 });
  }
  return NextResponse.json({ dryRun, before, [dryRun ? 'wouldDelete' : 'deleted']: count ?? 0 });
}

export const GET = withCronReport('purge-ai-conversations', handleGET);
