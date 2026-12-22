import { AcademySignInGate } from '@/components/academy/AcademySignInGate';
import { PublicLessonView } from '@/components/academy/PublicLessonView';
import { getPublicCourse } from '@/lib/academy/public-course';
import { getCurrentUserId } from '@/lib/auth/server-session';
import { getRequestLocale, getServerT } from '@/lib/i18n/server';
import LessonPageClient from '../LessonPageClient';

/** The same page as ../page.tsx, in the new look. Metadata comes from ../layout.tsx. */
export default async function LessonNextPage({ params }: { params: Promise<{ courseSlug: string; lessonSlug: string }> }) {
  if (await getCurrentUserId()) return <LessonPageClient />;
  const { courseSlug, lessonSlug } = await params;
  const course = await getPublicCourse(courseSlug).catch(() => null);
  const index = course?.lessons.findIndex((l) => l.slug === lessonSlug) ?? -1;
  if (!course || index < 0) return <div className="mx-auto max-w-2xl px-4 pb-16 pt-6 sm:px-6"><AcademySignInGate /></div>;
  const t = await getServerT(await getRequestLocale(), `/academy/${courseSlug}/${lessonSlug}/next`);
  return <PublicLessonView course={course} index={index} t={t} look />;
}
