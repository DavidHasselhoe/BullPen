'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { WarningIcon } from '@/components/icons/warning';
import { HomeIcon } from '@/components/icons/home';
import { Button } from '@/components/ui/button';
import { loadedPostHog } from '@/lib/analytics/track';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Unhandled error:', error);
    // A render error React caught here never reaches window.onerror, so
    // exception autocapture can't see it. Null before analytics consent. A
    // digest means it came from the server, where instrumentation.ts already
    // reported the real error; the browser only gets a generic message.
    if (!error.digest) loadedPostHog()?.captureException(error);
  }, [error]);

  return (
    <div className="note-page min-h-[60vh] flex flex-col items-center justify-center px-4">
      <div className="note-badge rounded-full bg-destructive/10 p-4 mb-4">
        <WarningIcon className="h-10 w-10 text-destructive" />
      </div>
      <h1 className="text-xl font-semibold text-foreground mb-2">
        Something went wrong
      </h1>
      <p className="text-sm text-muted-foreground text-center max-w-md mb-6">
        An unexpected error occurred. Please try again or return to the home page.
      </p>
      <div className="flex gap-3">
        <Button onClick={reset} variant="default">
          Try again
        </Button>
        <Button asChild variant="outline">
          <Link href="/dashboard" className="flex items-center gap-2">
            <HomeIcon className="h-4 w-4" />
            Go home
          </Link>
        </Button>
      </div>
    </div>
  );
}
