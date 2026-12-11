'use client';

import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/use-auth';
import type { Mark } from '@/lib/path/paths';

/** Marks already sent from this tab: the server keeps the first date, so one call per mark is enough. */
const sent = new Set<string>();

/**
 * Records a Home path step that leaves no row of its own (Compare loaded,
 * Health Score breakdown opened, dividend calculator run). Fire and forget:
 * nothing the person asked for waits on it. A failure is logged, the step
 * stays open, and the next try sends it again.
 */
export function useMarkPath() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useCallback(
    (mark: Mark) => {
      if (!user || sent.has(`${user.id}:${mark}`)) return;
      sent.add(`${user.id}:${mark}`);
      fetch('/api/path', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'mark', mark }),
      })
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return queryClient.invalidateQueries({ queryKey: ['path-progress'] });
        })
        .catch((err) => {
          sent.delete(`${user.id}:${mark}`);
          console.error('[path] mark failed', mark, err);
        });
    },
    [user, queryClient],
  );
}

/**
 * A ref callback that marks once a third of the element has been on screen for a
 * moment: "opened the Health Score" means it was actually looked at, not that
 * the page loaded with it far below the fold.
 */
export function useMarkWhenSeen(mark: Mark) {
  const markPath = useMarkPath();
  return useCallback(
    (el: HTMLElement | null) => {
      if (!el || typeof IntersectionObserver === 'undefined') return;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const observer = new IntersectionObserver(
        ([entry]) => {
          clearTimeout(timer);
          if (entry.isIntersecting) timer = setTimeout(() => { markPath(mark); observer.disconnect(); }, 1500);
        },
        { threshold: 0.3 },
      );
      observer.observe(el);
      return () => { clearTimeout(timer); observer.disconnect(); };
    },
    [markPath, mark],
  );
}
