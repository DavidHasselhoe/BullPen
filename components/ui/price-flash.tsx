'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * A live price tick, made visible: when `value` rises the price gets a brief
 * Signal Emerald background tint, when it falls Signal Red, fading out over
 * ~400ms. The one shared helper for every live price (screener, stock header,
 * holdings, watchlist, Discover cards). Nothing on mount or on an unchanged
 * tick, and nothing at all under prefers-reduced-motion. It adds no sign or
 * arrow of its own: the number it wraps keeps carrying those, so direction
 * never rests on color alone. Background and an outline-like box-shadow only,
 * so the price never moves.
 */
export function PriceFlash({ value, children, className }: { value: number | null | undefined; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(value);

  useEffect(() => {
    const before = prev.current;
    prev.current = value;
    const el = ref.current;
    if (!el || before == null || value == null || value === before) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const tint = `color-mix(in oklab, ${value > before ? 'var(--gain)' : 'var(--loss)'} 22%, transparent)`;
    // A tick inside the last flash restarts it rather than stacking a second one.
    el.getAnimations().forEach((a) => a.cancel());
    // Holds the tint ~120ms so it registers, then fades; the end keyframe is
    // left implicit so it lands on whatever the element had.
    el.animate(
      [
        { backgroundColor: tint, boxShadow: `0 0 0 3px ${tint}`, offset: 0 },
        { backgroundColor: tint, boxShadow: `0 0 0 3px ${tint}`, offset: 0.3 },
      ],
      { duration: 400, easing: 'ease-out' },
    );
  }, [value]);

  return <span ref={ref} className={cn('rounded-sm', className)}>{children}</span>;
}
