/**
 * What the new landing page's Academy and Daily Brief cards show: the real
 * course list and the latest brief, so neither can go stale (the drawn path
 * said 25 courses after the 26th was published). No AI, no market-data credits.
 */

import { listCoursesWithProgress } from '@/lib/academy/course-list';
import { groupIntoChapters } from '@/lib/academy/path-chapters';
import { toTeaser } from '@/lib/briefs/teaser';
import { rget, rset } from '@/lib/cache/redis-cache';
import { createServerClient } from '@/lib/supabase/client';

export interface LandingAcademy {
  parts: { label: string; courses: number; lessons: number; pro: boolean }[];
  /** The first courses of part one, the ones a new member meets. */
  first: { slug: string; title: string; lessons: number }[];
}

export interface LandingBrief {
  title: string;
  /** The TL;DR in one paragraph, **bold** and $TICKER marks kept. */
  text: string;
  /** YYYY-MM-DD */
  date: string;
}

const ACADEMY_KEY = 'landing:academy:v1';

export async function getLandingAcademy(): Promise<LandingAcademy | null> {
  try {
    const cached = await rget<LandingAcademy>(ACADEMY_KEY);
    if (cached) return cached;
    const chapters = groupIntoChapters(await listCoursesWithProgress(null));
    if (chapters.length === 0) return null;
    const academy: LandingAcademy = {
      parts: chapters.map((c) => ({
        label: c.label ?? '',
        courses: c.courses.length,
        lessons: c.courses.reduce((n, x) => n + x.totalLessons, 0),
        pro: c.courses.every((x) => x.requiresPro),
      })),
      first: chapters[0].courses.slice(0, 4).map((c) => ({ slug: c.slug, title: c.title, lessons: c.totalLessons })),
    };
    void rset(ACADEMY_KEY, academy, 6 * 60 * 60);
    return academy;
  } catch {
    return null;
  }
}

/** The latest brief that has a short version. Only the part free accounts read on Home (toTeaser). */
export async function getLandingBrief(): Promise<LandingBrief | null> {
  try {
    const { data } = await createServerClient().from('daily_briefs').select('title, content, published_date')
      .order('published_date', { ascending: false }).limit(5);
    for (const b of data ?? []) {
      const text = toTeaser(b).content.replace(/^## TL;DR\s*/, '').replace(/\s*\n+\s*/g, ' ');
      if (text) return { title: b.title, text, date: b.published_date };
    }
  } catch { /* the card falls back to its example */ }
  return null;
}
