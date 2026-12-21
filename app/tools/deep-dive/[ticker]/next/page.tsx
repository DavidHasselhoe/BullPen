import { Suspense } from 'react';
import { DeepDivePageNext } from '@/components/tools-next/deep-dive/DeepDivePageNext';

// ?new=1 says the reader came to write a report, so the page reads useSearchParams and sits behind a Suspense boundary.
export const dynamic = 'force-dynamic';

export default function DeepDiveTickerNextPage() {
  return (
    <Suspense>
      <DeepDivePageNext />
    </Suspense>
  );
}
