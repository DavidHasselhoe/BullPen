import { Suspense } from 'react';
import { CalendarNext } from '@/components/tools-next/calendar/CalendarNext';

// View and day live in the URL, so the page reads useSearchParams and sits behind a Suspense boundary.
export const dynamic = 'force-dynamic';

export default function CalendarNextPage() {
  return (
    <Suspense>
      <CalendarNext />
    </Suspense>
  );
}
