import { getCurrentUserId } from '@/lib/auth/server-session';
import { AcademySignInGate } from '@/components/academy/AcademySignInGate';
import { PublicCourseView } from '@/components/academy/PublicCourseView';
import { getPublicCourse } from '@/lib/academy/public-course';
import { getRequestLocale, getServerT } from '@/lib/i18n/server';
import CourseOverviewClient from './CourseOverviewClient';

/**
 * Signed in: the interactive course overview, as before. Signed out: a free
 * course renders on the server for visitors and search engines
 * (PublicCourseView); a Pro or unknown course shows the sign-in wall.
 */
export default async function CoursePage({ params }: { params: Promise<{ courseSlug: string }> }) {
  // A real session, not just an sb- cookie: an expired one left the player
  // waiting forever for progress it could not load (found 2026-11-30).
  if (await getCurrentUserId()) return <CourseOverviewClient />;
  const { courseSlug } = await params;
  const course = await getPublicCourse(courseSlug).catch(() => null);
  if (!course) return <AcademySignInGate />;
  const t = await getServerT(await getRequestLocale(), `/academy/${courseSlug}`);
  return <PublicCourseView course={course} t={t} />;
}
