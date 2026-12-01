'use client';

import { useLayoutEffect, useRef, useState } from 'react';

/** Matches `loading-appear` in app/globals.css: spinners and skeletons show after this long. */
const APPEAR_MS = 300;
const MIN_SHOW_MS = 350;

/**
 * The second half of calm loading (app/globals.css "Calm loading"): CSS keeps
 * a loader invisible for its first 300ms, and this keeps one that did become
 * visible on screen for at least 350ms, so it never blinks off a moment after
 * appearing. Returns whether to keep rendering the loader in place of content.
 *
 *   const showSkeleton = useLoadingHold(isLoading);
 *
 * A wait under 300ms never showed anything and is released at once.
 */
export function useLoadingHold(loading: boolean): boolean {
  const startedAt = useRef<number | null>(null);
  const [held, setHeld] = useState(false);

  // Layout effect: the hold must start before the browser paints the content
  // it replaces, or the content flashes for a frame first.
  useLayoutEffect(() => {
    if (loading) {
      startedAt.current = performance.now();
      return;
    }
    if (startedAt.current == null) return;
    const shownFor = performance.now() - startedAt.current - APPEAR_MS;
    startedAt.current = null;
    if (shownFor <= 0 || shownFor >= MIN_SHOW_MS) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the hold has to begin in this same commit, before paint
    setHeld(true);
    const id = setTimeout(() => setHeld(false), MIN_SHOW_MS - shownFor);
    // Loading again mid-hold: release it, `loading` covers the loader from here.
    return () => { clearTimeout(id); setHeld(false); };
  }, [loading]);

  return loading || held;
}
