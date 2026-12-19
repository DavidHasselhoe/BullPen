import { CourseNext } from '@/components/academy-next/CourseNext';
import { AcademySignInGate } from '@/components/academy/AcademySignInGate';
import { PublicCourseView } from '@/components/academy/PublicCourseView';
import { getPublicCourse } from '@/lib/academy/public-course';
import { getCurrentUserId } from '@/lib/auth/server-session';
import { getRequestLocale, getServerT } from '@/lib/i18n/server';

/**
 * The new course page, signed in. Signed out it is the old page's public view
 * (free courses) or the sign-in wall (Pro), in the new page's width, until
 * phase 3 remakes them. Metadata comes from ../layout.tsx.
 */
export default async function CourseNextPage({ params }: { params: Promise<{ courseSlug: string }> }) {
  const { courseSlug } = await params;
  if (await getCurrentUserId()) return <CourseNext slug={courseSlug} />;
  const course = await getPublicCourse(courseSlug).catch(() => null);
  const t = await getServerT(await getRequestLocale(), `/academy/${courseSlug}`);
  return (
    <div className="mx-auto max-w-2xl px-4 pb-16 pt-6 sm:px-6">
      {course ? <PublicCourseView course={course} t={t} /> : <AcademySignInGate />}
    </div>
  );
}
