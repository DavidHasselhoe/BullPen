import { cache } from 'react';
import { createServerClient } from '@/lib/supabase/client';
import type { LessonType } from '@/types/academy';

/**
 * A free course as a signed-out visitor (and a search engine) reads it: the
 * course and every lesson's content. Null for a Pro course or an unpublished
 * slug: Pro content never leaves the server without an account, the same rule
 * GET /api/academy/courses/[slug] applies. Per request (React cache), since the
 * layout's metadata and the page both ask.
 */
export interface PublicLesson {
  slug: string;
  title: string;
  type: LessonType;
  content: unknown;
}

export interface PublicCourse {
  slug: string;
  title: string;
  description: string | null;
  difficulty: 'beginner' | 'intermediate' | 'advanced' | null;
  lessons: PublicLesson[];
}

export const getPublicCourse = cache(async (slug: string): Promise<PublicCourse | null> => {
  const supabase = createServerClient();
  const { data: course } = await supabase
    .from('academy_courses')
    .select('id, slug, title, description, difficulty, requires_pro')
    .eq('slug', slug)
    .eq('is_published', true)
    .maybeSingle<{ id: string; slug: string; title: string; description: string | null; difficulty: PublicCourse['difficulty']; requires_pro: boolean }>();
  if (!course || course.requires_pro) return null;

  const { data: lessons, error } = await supabase
    .from('academy_lessons')
    .select('slug, title, type, content')
    .eq('course_id', course.id)
    .order('order_index')
    .returns<PublicLesson[]>();
  if (error || !lessons?.length) return null;

  return { slug: course.slug, title: course.title, description: course.description, difficulty: course.difficulty, lessons };
});

/** Every free course page and its text lessons (the ones indexed, see the lesson layout), for the sitemap. */
export async function listPublicLessonPaths(): Promise<string[]> {
  const supabase = createServerClient();
  const { data: courses } = await supabase
    .from('academy_courses')
    .select('id, slug')
    .eq('is_published', true)
    .eq('requires_pro', false)
    .returns<Array<{ id: string; slug: string }>>();
  if (!courses?.length) return [];
  const { data: lessons } = await supabase
    .from('academy_lessons')
    .select('course_id, slug')
    .in('course_id', courses.map((c) => c.id))
    .in('type', ['read', 'match'])
    .returns<Array<{ course_id: string; slug: string }>>();
  const slugById = new Map(courses.map((c) => [c.id, c.slug]));
  return [
    ...courses.map((c) => `/academy/${c.slug}`),
    ...(lessons ?? []).flatMap((l) => (slugById.has(l.course_id) ? [`/academy/${slugById.get(l.course_id)}/${l.slug}`] : [])),
  ];
}
