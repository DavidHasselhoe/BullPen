'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/use-auth';
import { groupIntoChapters, findCurrentCourse, nodeOffset } from '@/lib/academy/path-chapters';
import { ChapterBanner } from './ChapterBanner';
import { PathNode } from './PathNode';
import { ComingSoonNode } from './ComingSoonNode';
import type { CourseWithProgress } from '@/types/academy';
import type { NextCourseCountdownResponse } from '@/app/api/academy/next-course-countdown/route';

interface Props {
  courses: CourseWithProgress[];
}

interface PathD {
  done: string;
  todo: string;
}

/**
 * The /academy course list rendered as a winding progression path instead of
 * a flat grid — courses grouped into chapters, gated sequentially exactly as
 * today (see app/api/academy/courses/route.ts), with the connector line
 * drawn from each node's actual rendered position rather than hand-plotted
 * coordinates, so it never drifts out of sync with the content.
 */
export function AcademyPath({ courses }: Props) {
  const shellRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [pathD, setPathD] = useState<PathD>({ done: '', todo: '' });
  const [svgSize, setSvgSize] = useState({ width: 0, height: 0 });

  const { isAuthenticated } = useAuth();
  const currentCourse = findCurrentCourse(courses);
  const chapters = groupIntoChapters(courses);

  // Authenticated-only endpoint — the countdown teaser just doesn't render for
  // the anonymous /academy preview rather than firing a fetch that 401s.
  const { data: countdown } = useQuery<NextCourseCountdownResponse>({
    queryKey: ['academy-next-course-countdown'],
    queryFn: () => fetch('/api/academy/next-course-countdown').then((r) => r.json()),
    staleTime: 60 * 60 * 1000, // an hour is plenty — this changes at most daily
    enabled: isAuthenticated,
  });
  // Below ~420px, a full-magnitude zigzag offset combined with a left-aligned
  // label can push text past the viewport edge — scale the offset down once
  // the measured shell (not the raw window) gets that narrow.
  const offsetScale = svgSize.width > 0 && svgSize.width < 420 ? 0.4 : 1;

  const registerNode = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) nodeRefs.current.set(id, el);
    else nodeRefs.current.delete(id);
  }, []);

  const measure = useCallback(() => {
    const shell = shellRef.current;
    if (!shell) return;
    const shellRect = shell.getBoundingClientRect();

    const points = courses
      .map((c) => {
        const el = nodeRefs.current.get(c.id);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return {
          x: r.left + r.width / 2 - shellRect.left,
          y: r.top + r.height / 2 - shellRect.top,
          done: c.isCompleted,
          unit: c.unitLabel,
        };
      })
      .filter((p): p is { x: number; y: number; done: boolean; unit: string | null } => p !== null);

    if (points.length < 2) {
      setPathD({ done: '', todo: '' });
      setSvgSize({ width: shellRect.width, height: shellRect.height });
      return;
    }

    let done = '';
    let todo = '';

    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      // Each unit's path starts fresh below its banner: no line crosses into
      // the next unit.
      if (a.unit !== b.unit) continue;
      // Every segment moves to its own start. Without it, a dark segment after
      // a gap curved from the last finished node, straight through the
      // unfinished ones in between.
      const midY = (a.y + b.y) / 2;
      const seg = ` M ${a.x} ${a.y} C ${a.x} ${midY}, ${b.x} ${midY}, ${b.x} ${b.y}`;
      if (a.done && b.done) done += seg;
      else todo += seg;
    }

    setPathD({ done, todo });
    setSvgSize({ width: shellRect.width, height: shellRect.height });
  }, [courses]);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    // ResizeObserver's callback fires once asynchronously right after
    // observe() with the initial size, so this covers first paint AND
    // subsequent resizes without a synchronous setState call in the effect
    // body itself.
    const ro = new ResizeObserver(() => measure());
    ro.observe(shell);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure]);

  useEffect(() => {
    // The entrance stagger (staggerChildren below) can still be sliding/
    // fading a node in when the ResizeObserver's initial measurement runs,
    // which bakes that node's mid-animation position into the connector
    // path — the line then stays visibly offset from the settled node even
    // though the node itself finishes fine. One extra measure, timed just
    // past the last node's animation, corrects it without depending on
    // framer-motion's own completion callback.
    const settleMs = 40 * Math.max(0, courses.length - 1) + 250 + 100;
    const id = setTimeout(measure, settleMs);
    return () => clearTimeout(id);
  }, [courses, measure]);

  return (
    <div ref={shellRef} className="relative">
      <svg
        className="pointer-events-none absolute inset-0"
        width={svgSize.width}
        height={svgSize.height}
        viewBox={`0 0 ${svgSize.width} ${svgSize.height}`}
        aria-hidden="true"
      >
        <path d={pathD.todo} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="text-border" />
        <path d={pathD.done} fill="none" stroke="currentColor" className="text-foreground" strokeWidth="2.5" strokeLinecap="round" opacity="0.45" />
      </svg>

      <motion.ol
        initial="hidden"
        animate="visible"
        variants={{ visible: { transition: { staggerChildren: 0.04 } } }}
        className="relative z-[1] flex list-none flex-col"
      >
        {chapters.map((chapter, ci) => (
          // part-N: where the new Academy's progress band jumps to.
          <li key={chapter.label ?? `chapter-${ci}`} id={`part-${ci + 1}`} className="scroll-mt-24">
            {chapter.label && (
              <ChapterBanner
                label={chapter.label}
                courseCount={chapter.courses.length}
                requiresPro={chapter.courses[0]?.requiresPro ?? false}
              />
            )}
            <ol className="list-none">
              {chapter.courses.map((course) => {
                const globalIndex = courses.findIndex((c) => c.id === course.id);
                return (
                  <motion.li
                    key={course.id}
                    variants={{
                      hidden: { opacity: 0, y: 10 },
                      visible: { opacity: 1, y: 0, transition: { duration: 0.25, ease: 'easeOut' } },
                    }}
                  >
                    <PathNode
                      course={course}
                      isCurrent={currentCourse?.id === course.id}
                      offset={nodeOffset(globalIndex) * offsetScale}
                      align={globalIndex % 2 === 0 ? 'right' : 'left'}
                      circleRef={(el) => registerNode(course.id, el)}
                    />
                  </motion.li>
                );
              })}
            </ol>
          </li>
        ))}
      </motion.ol>

      {countdown?.show && (
        <ComingSoonNode
          status={countdown.status ?? 'scheduled'}
          daysUntil={countdown.daysUntil}
          title={countdown.title}
          targetMonth={countdown.targetMonth}
        />
      )}
    </div>
  );
}
