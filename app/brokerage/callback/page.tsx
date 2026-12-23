'use client';

// SnapTrade OAuth callback page.
// SnapTrade redirects here after the user connects (or cancels) a brokerage.
// We auto-trigger a sync, show status, then redirect back to /holdings.

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { SuccessIcon } from '@/components/icons/success';
import { ErrorIcon } from '@/components/icons/error';
import { SpinnerIcon } from '@/components/icons/spinner';
import { RefreshIcon } from '@/components/icons/refresh';
import { motion } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { syncNote } from '@/lib/snaptrade/sync-note';

type Status = 'syncing' | 'success' | 'error' | 'cancelled' | 'failed' | 'waiting';

const WAITING = 'Your broker is still sending your positions. Wait a minute, then try again.';

// Inner component uses useSearchParams — must be inside <Suspense>
function BrokerageCallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<Status>('syncing');
  const [message, setMessage] = useState('Syncing your positions…');
  const [syncedCount, setSyncedCount] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    // SnapTrade returns ?status=SUCCESS, ERROR (with error_code) or ABANDONED.
    const outcome = searchParams.get('status');
    if (outcome === 'ABANDONED') {
      setStatus('cancelled');
      setMessage('Nothing was connected. You can try again from My Holdings.');
      return;
    }
    if (outcome === 'ERROR') {
      setStatus('failed');
      setMessage('Your broker did not accept the connection, so nothing was imported. You can try again from My Holdings.');
      return;
    }

    // Auto-sync positions from the newly connected account
    async function syncPositions() {
      try {
        const res = await fetch('/api/brokerage/sync', { method: 'POST' });
        const json = await res.json();

        if (json.pending) {
          setStatus('waiting');
          setMessage(WAITING);
          return;
        }
        if (!res.ok || !json.success) {
          throw new Error(json.error ?? 'Sync failed');
        }

        const extra = syncNote(json);
        setNote(extra);
        setSyncedCount(json.synced ?? 0);
        setStatus('success');
        setMessage(
          json.synced > 0
            ? `Successfully imported ${json.synced} position${json.synced === 1 ? '' : 's'} from ${json.accounts} account${json.accounts === 1 ? '' : 's'}.`
            : extra
              ? 'Brokerage connected. No new positions were imported.'
              : 'Brokerage connected. No equity positions were found in your account.'
        );

        // Redirect to holdings after 3 s, unless there is a note to read first.
        if (!extra) setTimeout(() => router.push('/holdings'), 3000);
      } catch (err) {
        setStatus('error');
        setMessage(err instanceof Error ? err.message : 'Something went wrong during sync.');
      }
    }

    syncPositions();
  }, [searchParams, router]);

  return (
    <div className="note-page min-h-screen flex items-center justify-center bg-background p-4">
      <motion.div
        key={status}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="max-w-md w-full space-y-6 text-center"
      >
        {/* Icon */}
        <div className="flex justify-center">
          {status === 'syncing' && (
            <SpinnerIcon className="h-16 w-16 text-muted-foreground animate-spin" />
          )}
          {(status === 'success' || status === 'waiting') && (
            <SuccessIcon className="h-16 w-16 text-primary" />
          )}
          {(status === 'error' || status === 'cancelled' || status === 'failed') && (
            <ErrorIcon className="h-16 w-16 text-destructive" />
          )}
        </div>

        {/* Heading */}
        <div>
          <h1 className="text-2xl font-bold">
            {status === 'syncing'  && 'Connecting brokerage…'}
            {(status === 'success' || status === 'waiting') && 'Brokerage connected!'}
            {status === 'error'    && 'Something went wrong'}
            {status === 'cancelled' && 'Connection cancelled'}
            {status === 'failed' && 'Could not connect your broker'}
          </h1>
          <p className="mt-2 text-muted-foreground text-sm">{message}</p>
        </div>

        {/* Sync count badge */}
        {status === 'success' && syncedCount != null && syncedCount > 0 && (
          <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-sm font-medium text-primary">
            <RefreshIcon className="h-3.5 w-3.5" />
            {syncedCount} position{syncedCount === 1 ? '' : 's'} imported
          </div>
        )}

        {/* Redirect notice or action buttons */}
        {status === 'success' && note && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{note}</p>
            <Button variant="outline" onClick={() => router.push('/holdings')}>Go to Holdings</Button>
          </div>
        )}

        {status === 'success' && !note && (
          <p className="text-xs text-muted-foreground">
            Redirecting you to My Holdings in a moment…
          </p>
        )}

        {status !== 'syncing' && status !== 'success' && (
          <div className="flex gap-3 justify-center">
            <Button variant="outline" onClick={() => router.push('/holdings')}>
              Go to Holdings
            </Button>
            {(status === 'error' || status === 'waiting') && (
              <Button onClick={() => {
                setStatus('syncing');
                setMessage('Retrying sync…');
                fetch('/api/brokerage/sync', { method: 'POST' })
                  .then((r) => r.json())
                  .then((json) => {
                    if (json.success) {
                      const extra = syncNote(json);
                      setNote(extra);
                      setSyncedCount(json.synced ?? 0);
                      setStatus('success');
                      setMessage(`Imported ${json.synced} position${json.synced === 1 ? '' : 's'}.`);
                      if (!extra) setTimeout(() => router.push('/holdings'), 2500);
                    } else {
                      setStatus(json.pending ? 'waiting' : 'error');
                      setMessage(json.pending ? WAITING : json.error ?? 'Retry failed');
                    }
                  })
                  .catch(() => {
                    setStatus('error');
                    setMessage('Network error. Please try again.');
                  });
              }}>
                Retry Sync
              </Button>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
}

// Page export — wraps the content in Suspense so useSearchParams() is safe
export default function BrokerageCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center">
          <SpinnerIcon className="h-10 w-10 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <BrokerageCallbackContent />
    </Suspense>
  );
}
