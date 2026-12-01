// lib/academy/course-outline-types.ts
// Shared between scripts/generate-academy-course.ts (manual CLI use) and
// app/api/cron/generate-academy-course/route.ts (automated weekly cron) —
// moved out of the script so both callers use one definition.

import type { ChartTourContent, DemoContent, LessonType } from '@/types/academy';

// Interactive lesson types (chart-tour, demo) are hand-authored, never
// AI-drafted — see generate-course-content.ts. A demo can sit in an outline as
// a DemoLessonSpec carrying its own content.
export type GeneratableLessonType = Extract<LessonType, 'read' | 'quiz' | 'match' | 'scenario'>;

export interface GeneratedLessonSpec {
  slug: string;
  title: string;
  type: GeneratableLessonType;
  /** What this lesson should teach — the prompt seed handed to Claude. */
  topic: string;
  xpReward: number;
}

/** A hand-written demo lesson: inserted as-is at its outline position, never sent to Claude. */
export interface DemoLessonSpec {
  slug: string;
  title: string;
  type: 'demo';
  content: DemoContent;
  xpReward: number;
}

/** A hand-written chart tour on the live advanced chart: inserted as-is, like a demo. */
export interface ChartTourLessonSpec {
  slug: string;
  title: string;
  type: 'chart-tour';
  content: ChartTourContent;
  xpReward: number;
}

export type LessonSpec = GeneratedLessonSpec | DemoLessonSpec | ChartTourLessonSpec;

export interface CourseOutline {
  slug: string;
  title: string;
  description: string;
  icon: string;
  color: string;
  orderIndex: number;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  /** Gate behind a Pro subscription. Defaults to false. */
  requiresPro?: boolean;
  /**
   * Chapter grouping label for the /academy path view (academy_courses.unit_label).
   * groupIntoChapters (lib/academy/path-chapters.ts) merges consecutive
   * order_index rows sharing this label into one banner — reusing a label
   * non-adjacently creates a second, duplicate-looking banner instead of
   * extending the first one, so every new unit needs its own label unless
   * it's genuinely adjacent to an existing run of the same label.
   */
  unitLabel: string | null;
  /** "YYYY-MM" the course is planned to go live (roadmap v2), shown in the /academy "Coming next" slot. */
  targetMonth?: string;
  lessons: LessonSpec[];
}
