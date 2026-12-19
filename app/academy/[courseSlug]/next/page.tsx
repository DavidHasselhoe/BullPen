import { CourseNext } from '@/components/academy-next/CourseNext';
import { PublicCourseNext } from '@/components/academy-next/PublicCourseNext';
import { AcademySignInGate } from '@/components/academy/AcademySignInGate';
import { getPublicCourse } from '@/lib/academy/public-course';
import { getCurrentUserId } from '@/lib/auth/server-session';
import { getRequestLocale, getServerT } from '@/lib/i18n/server';

/**
 * The new course page. Signed in: the interactive page. Signed out: a free
 * course renders on the server for visitors and search engines; a Pro or
 * unknown course shows the sign-in wall. Metadata comes from ../layout.tsx.
 */
export default async function CourseNextPage({ params }: { params: Promise<{ courseSlug: string }> }) {
  const { courseSlug } = await params;
  if (await getCurrentUserId()) return <CourseNext slug={courseSlug} />;
  const course = await getPublicCourse(courseSlug).catch(() => null);
  if (!course) return <div className="mx-auto max-w-2xl px-4 pb-16 pt-6 sm:px-6"><AcademySignInGate /></div>;
  const t = await getServerT(await getRequestLocale(), `/academy/${courseSlug}/next`);
  return <PublicCourseNext course={course} t={t} />;
}
