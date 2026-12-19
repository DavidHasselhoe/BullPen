import type { Metadata } from 'next';
import { HydrationBoundary, QueryClient, dehydrate } from '@tanstack/react-query';
import { AcademyNext } from '@/components/academy-next/AcademyNext';
import { listCoursesWithProgress } from '@/lib/academy/course-list';
import { getCurrentUserId } from '@/lib/auth/server-session';

export const metadata: Metadata = {
  title: 'Academy',
  description: 'Learn to invest with free, bite-sized lessons on reading financial statements, valuation, portfolio risk, and more.',
  alternates: { canonical: '/academy' },
};

/** The new Academy (direction A plus B's progress band, from the Academy board, 2026-12-19): the same server prefetch as the old page. */
export default async function AcademyNextPage() {
  const queryClient = new QueryClient();
  await queryClient.prefetchQuery({
    queryKey: ['academy-courses'],
    queryFn: async () => {
      const userId = await getCurrentUserId();
      return listCoursesWithProgress(userId ? { userId } : null);
    },
  });
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <AcademyNext />
    </HydrationBoundary>
  );
}
