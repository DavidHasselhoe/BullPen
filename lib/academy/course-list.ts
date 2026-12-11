/**
 * Published Academy courses with one user's progress and lock state, or the
 * signed-out view (zero progress) when session is null. Shared by
 * GET /api/academy/courses and the server-rendered /academy catalog, so the
 * page a crawler reads and the list the client refetches cannot disagree.
 */

import { isProgressionLocked } from '@/lib/academy/unlock';
import { createServerClient } from '@/lib/supabase/client';
import { getTier, isPro } from '@/lib/billing/tier';
import { assignPath, PATH_BY_ID, readStoredPath, sanitizeGoals } from '@/lib/path/paths';
import type { CourseWithProgress } from '@/types/academy';

interface CourseRow {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  icon: string | null;
  color: string | null;
  order_index: number;
  difficulty: 'beginner' | 'intermediate' | 'advanced' | null;
  requires_pro: boolean;
  is_optional: boolean;
  unit_label: string | null;
}

export async function listCoursesWithProgress(session: { userId: string } | null): Promise<CourseWithProgress[]> {
  const supabase = createServerClient();

  const [coursesRes, lessonsRes, lessonProgressRes, courseProgressRes, tier, quizzesRes, userRes] = await Promise.all([
    supabase
      .from('academy_courses')
      .select('id, slug, title, description, icon, color, order_index, difficulty, requires_pro, is_optional, unit_label')
      .eq('is_published', true)
      .order('order_index'),
    supabase
      .from('academy_lessons')
      .select('id, course_id'),
    session
      ? supabase.from('academy_user_lesson_progress').select('lesson_id').eq('user_id', session.userId)
      : Promise.resolve({ data: [] }),
    session
      ? supabase.from('academy_user_course_progress').select('course_id, completed_at').eq('user_id', session.userId)
      : Promise.resolve({ data: [] }),
    session ? getTier(session.userId) : Promise.resolve(null),
    supabase
      .from('academy_course_quizzes')
      .select('course_id'),
    session
      ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (supabase as any).from('users').select('settings, experience_level').eq('id', session.userId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  // The Home path's first course is never locked by order: the path links
  // straight to it, and a lock there would contradict the link.
  const userRow = userRes.data as { settings?: Record<string, unknown> | null; experience_level?: string | null } | null;
  const pathCourse = userRow
    ? PATH_BY_ID.get(
        readStoredPath(userRow.settings?.path)?.id ??
          assignPath(sanitizeGoals(userRow.settings?.goals), userRow.experience_level).id,
      )?.course
    : undefined;

  const userIsPro = tier ? isPro(tier) : false;

  const courses = (coursesRes.data ?? []) as CourseRow[];
  const lessons = (lessonsRes.data ?? []) as Array<{ id: string; course_id: string }>;
  const completedLessonIds = new Set(
    (lessonProgressRes.data ?? []).map((r: { lesson_id: string }) => r.lesson_id)
  );
  const completedCourseIds = new Set(
    (courseProgressRes.data ?? [])
      .filter((r: { completed_at: string | null }) => r.completed_at !== null)
      .map((r: { course_id: string }) => r.course_id)
  );

  // Tally lessons per course
  const lessonsByCourse = new Map<string, string[]>();
  for (const l of lessons) {
    const arr = lessonsByCourse.get(l.course_id) ?? [];
    arr.push(l.id);
    lessonsByCourse.set(l.course_id, arr);
  }

  const quizGatedCourseIds = new Set(
    (quizzesRes.data ?? []).map((r: { course_id: string }) => r.course_id)
  );

  const result: CourseWithProgress[] = courses.map((c, idx) => {
    const courseLessonIds = lessonsByCourse.get(c.id) ?? [];
    const total = courseLessonIds.length;
    const done = courseLessonIds.filter((id) => completedLessonIds.has(id)).length;
    const percentComplete = total > 0 ? Math.round((done / total) * 100) : 0;

    // Order locks chain within a chapter, not across the whole path (lib/academy/unlock.ts).
    const isPathCourse = c.slug === pathCourse;
    const progressionLocked = !isPathCourse && isProgressionLocked(courses, idx, completedCourseIds, done);
    const proLocked = c.requires_pro && !userIsPro;
    // 'pro' wins the messaging even if progression would also lock it — upgrading
    // is the action that actually unblocks the user, so that's what we tell them.
    const lockedReason: 'progression' | 'pro' | null = proLocked
      ? 'pro'
      : progressionLocked
        ? 'progression'
        : null;

    const hasFinalQuiz = quizGatedCourseIds.has(c.id);
    const isCompleted = completedCourseIds.has(c.id);

    return {
      id: c.id,
      slug: c.slug,
      title: c.title,
      description: c.description ?? '',
      icon: c.icon ?? 'BookOpen',
      color: c.color ?? 'emerald',
      orderIndex: c.order_index,
      difficulty: c.difficulty,
      requiresPro: c.requires_pro,
      isOptional: c.is_optional,
      unitLabel: c.unit_label,
      totalLessons: total,
      completedLessons: done,
      percentComplete,
      isLocked: lockedReason !== null,
      lockedReason,
      isCompleted,
      hasFinalQuiz,
      skipped: isCompleted && done < total,
      ...(isPathCourse && { isPathCourse }),
    };
  });

  return result;
}
