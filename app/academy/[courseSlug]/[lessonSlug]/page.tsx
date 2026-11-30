import { getCurrentUserId } from '@/lib/auth/server-session';
import { AcademySignInGate } from '@/components/academy/AcademySignInGate';
import { PublicLessonView } from '@/components/academy/PublicLessonView';
import { getPublicCourse } from '@/lib/academy/public-course';
import { getRequestLocale, getServerT } from '@/lib/i18n/server';
import LessonPageClient from './LessonPageClient';

/**
 * Signed in: the lesson player, as before. Signed out: a free course's lesson
 * renders on the server (PublicLessonView), so its text can be read and
 * indexed; anything else shows the sign-in wall.
 */
export default async function LessonPage({ params }: { params: Promise<{ courseSlug: string; lessonSlug: string }> }) {
  // A real session, not just an sb- cookie: an expired one left the player
  // waiting forever for progress it could not load (found 2026-11-30).
  if (await getCurrentUserId()) return <LessonPageClient />;
  const { courseSlug, lessonSlug } = await params;
  const course = await getPublicCourse(courseSlug).catch(() => null);
  const index = course?.lessons.findIndex((l) => l.slug === lessonSlug) ?? -1;
  if (!course || index < 0) return <AcademySignInGate />;
  const t = await getServerT(await getRequestLocale(), `/academy/${courseSlug}/${lessonSlug}`);
  return <PublicLessonView course={course} index={index} t={t} />;
}
