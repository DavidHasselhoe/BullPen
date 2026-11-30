import type { Metadata } from 'next';
import { createServerClient } from '@/lib/supabase/client';

const NOINDEX: Metadata['robots'] = { index: false, follow: true };

/**
 * A lesson's metadata. Since 2026-11-30 a free course's lessons render for
 * signed-out visitors and crawlers (page.tsx, PublicLessonView), so its text
 * lessons are indexed; everything else stays noindex,follow.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ courseSlug: string; lessonSlug: string }>;
}): Promise<Metadata> {
  const { courseSlug, lessonSlug } = await params;
  const supabase = createServerClient();

  const { data: course } = await supabase
    .from('academy_courses')
    .select('id, title, requires_pro')
    .eq('slug', courseSlug)
    .eq('is_published', true)
    .maybeSingle<{ id: string; title: string; requires_pro: boolean }>();

  if (!course) return { robots: NOINDEX };

  const { data: lesson } = await supabase
    .from('academy_lessons')
    .select('title, type')
    .eq('course_id', course.id)
    .eq('slug', lessonSlug)
    .maybeSingle<{ title: string; type: string }>();

  if (!lesson) return { robots: NOINDEX };
  // Indexed: a free course's text lessons, which signed-out visitors read in
  // full (PublicLessonView). Quizzes, scenarios and demos are a title and a
  // sign-up prompt to a crawler, and Pro lessons are the sign-in wall.
  const indexable = !course.requires_pro && (lesson.type === 'read' || lesson.type === 'match');

  return {
    ...(indexable ? {} : { robots: NOINDEX }),
    alternates: { canonical: `/academy/${courseSlug}/${lessonSlug}` },
    // Root layout's title.template ("%s | BullPen") doesn't reliably chain
    // through two levels of nested segment layouts — verified live: the
    // course layout one level up gets the suffix, this one didn't. Spelling
    // it out here instead of depending on that inheritance.
    title: `${lesson.title} | BullPen`,
    description: `Part of the ${course.title} course on BullPen Academy. Learn investing fundamentals for free.`,
  };
}

export default function LessonLayout({ children }: { children: React.ReactNode }) {
  return children;
}
