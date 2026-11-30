import type { Metadata } from 'next';
import { createServerClient } from '@/lib/supabase/client';

// Pro courses: signed out, the page is the sign-in wall, so noindex keeps
// Google from filing it as an empty duplicate; follow lets it keep walking
// links. Free courses render for signed-out visitors (page.tsx) and are indexed
// (2026-11-30). Lesson layouts restate robots for their own lesson.
const NOINDEX: Metadata['robots'] = { index: false, follow: true };

/**
 * The course's metadata. Until 2026-11-30 every course page was an empty
 * shell to a signed-out visitor (the gate rendered in the browser). Free
 * courses now render on the server for them (page.tsx, PublicCourseView),
 * the public preview tier that was the open question here; Pro courses stay
 * behind the sign-in wall.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ courseSlug: string }>;
}): Promise<Metadata> {
  const { courseSlug } = await params;
  const supabase = createServerClient();

  const { data } = await supabase
    .from('academy_courses')
    .select('title, description, requires_pro')
    .eq('slug', courseSlug)
    .eq('is_published', true)
    .maybeSingle<{ title: string; description: string | null; requires_pro: boolean }>();

  if (!data) return { robots: NOINDEX };

  return {
    ...(data.requires_pro ? { robots: NOINDEX } : {}),
    alternates: { canonical: `/academy/${courseSlug}` },
    title: data.title,
    description:
      data.description ||
      `Learn ${data.title} in BullPen Academy, free investing courses for beginner-to-intermediate investors.`,
  };
}

export default function CourseLayout({ children }: { children: React.ReactNode }) {
  return children;
}
