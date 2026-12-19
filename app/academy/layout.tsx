'use client';

import { usePathname, useSelectedLayoutSegments } from 'next/navigation';
import { useAuth } from '@/hooks/use-auth';
import { useBackground } from '@/hooks/use-background';
import { AcademySignInGate } from '@/components/academy/AcademySignInGate';
import { XPBar } from '@/components/academy/XPBar';
import { isAcademyLessonRoute, isPublicAcademyRoute } from '@/lib/academy/routes';

export default function AcademyLayout({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  const { hasAnimatedBackground } = useBackground();
  const pathname = usePathname();
  // The Paper and Night remake (app/academy/next) brings its own width and drops
  // the XP bar. The preview serves it at /academy, so the pathname can't tell;
  // the matched segment can.
  const segments = useSelectedLayoutSegments();
  // Public to signed-out visitors: the catalog, and a course or lesson page,
  // whose server page decides (free course: a readable copy for visitors and
  // search engines; Pro course: AcademySignInGate). Final quizzes and the
  // leaderboard stay gated here.
  const isPublicCatalog = pathname === '/academy' || isPublicAcademyRoute(pathname);

  // The catalog renders its signed-out shape while auth resolves. On the server
  // a signed-out visitor is always "loading", and this blank div was the whole
  // page a search engine got for /academy.
  if (isLoading && !isPublicCatalog) {
    return <div className="min-h-screen" />;
  }

  if (!isAuthenticated && !isPublicCatalog) {
    return <AcademySignInGate />;
  }

  // After the sign-in checks, which read the address the reader sees, so the
  // remade leaderboard stays signed-in only like the old one.
  if (segments[segments.length - 1] === 'next') return <main className="min-h-screen">{children}</main>;

  if (!isAuthenticated) {
    return <main className="min-h-screen"><div className="mx-auto max-w-2xl px-4 py-6 sm:px-6 lg:py-8">{children}</div></main>;
  }

  const inLesson = isAcademyLessonRoute(pathname);
  return (
    <main className={`min-h-screen ${hasAnimatedBackground ? '' : 'bg-background'}`}>
      <div className="mx-auto max-w-2xl px-4 py-6 sm:px-6 lg:py-8">
        {!inLesson && (
          <div className="sticky top-16 z-10 -mx-4 sm:-mx-6 px-4 sm:px-6 pb-3">
            <XPBar />
          </div>
        )}
        <div className={inLesson ? '' : 'mt-2'}>{children}</div>
      </div>
    </main>
  );
}
