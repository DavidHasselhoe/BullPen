'use client';

/**
 * The frame for a few tap-through slides: progress segments, a header, one
 * slide at a time, Back and Next. Used by the earnings story and /2026.
 * No auto-advance: beginners read slowly. Tap the right or left of a slide,
 * swipe, use the arrow keys, or the buttons.
 */

import { useState, useRef, type ReactNode, type KeyboardEvent, type PointerEvent, type MouseEvent } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from '@/components/icons/chevron';
import { CloseIcon } from '@/components/icons/close';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** A slide with its own way forward (a question to answer) gets `next`. `className` colors the whole frame. */
export type StorySlide = { key: string; body: ReactNode | ((next: () => void) => ReactNode); className?: string };

interface StoryViewerProps {
  slides: StorySlide[];
  header: ReactNode;
  /** The last slide's button. */
  onEnd: () => void;
  endLabel: string;
  /** 'outline' when the last slide has its own main button. */
  endVariant?: 'default' | 'outline';
  /** Shows the close button. */
  onClose?: () => void;
  labels: { close?: string; prev: string; next: string; progress: (current: number, total: number) => string };
  id?: string;
  className?: string;
}

export function StoryViewer({ slides, header, onEnd, endLabel, endVariant = 'default', onClose, labels, id, className }: StoryViewerProps) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const swipe = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const at = Math.min(index, slides.length - 1);
  const last = at === slides.length - 1;

  const go = (step: 1 | -1) => {
    const next = at + step;
    if (next < 0 || next >= slides.length) return;
    setDirection(step);
    setIndex(next);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
  };
  const onPointerDown = (e: PointerEvent) => { swipe.current = { x: e.clientX, y: e.clientY, moved: false }; };
  const onPointerUp = (e: PointerEvent) => {
    const s = swipe.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - s.y)) {
      s.moved = true;
      go(dx < 0 ? 1 : -1);
    }
  };
  // Tap the left third to go back, anywhere else to go on; links and buttons keep their own click.
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if (swipe.current?.moved) { swipe.current = null; return; }
    if ((e.target as HTMLElement).closest('a,button')) return;
    const box = e.currentTarget.getBoundingClientRect();
    go(e.clientX - box.left < box.width / 3 ? -1 : 1);
  };

  const body = slides[at].body;
  return (
    <div id={id} tabIndex={-1} className={cn('flex min-h-0 flex-1 flex-col outline-none', className, slides[at].className)} onKeyDown={onKeyDown}>
      <div className="px-4 pt-3 sm:px-5" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}>
        <div className="flex gap-1" aria-hidden>
          {slides.map((s, i) => (
            <span key={s.key} className={cn('h-1 flex-1 rounded-full transition-colors duration-200', i <= at ? 'bg-foreground/80' : 'bg-foreground/15')} />
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between gap-3">
          {header}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="-mr-2 inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={labels.close}
            >
              <CloseIcon className="size-5" aria-hidden />
            </button>
          )}
        </div>
      </div>

      <div
        className="relative min-h-0 flex-1 touch-pan-y select-none overflow-y-auto overflow-x-hidden px-5 py-6 sm:px-6"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onClick={onClick}
      >
        <p className="sr-only" aria-live="polite">{labels.progress(at + 1, slides.length)}</p>
        <div
          key={slides[at].key}
          className={cn(
            // Top-aligned so the headline sits at the same height on every slide.
            'pt-2 sm:pt-4 animate-in fade-in duration-200',
            direction === 1 ? 'motion-safe:slide-in-from-right-6' : 'motion-safe:slide-in-from-left-6',
          )}
        >
          {typeof body === 'function' ? body(() => go(1)) : body}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-border/60 px-4 py-3" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
        <Button type="button" variant="ghost" size="sm" className="h-11 gap-1" onClick={() => go(-1)} disabled={at === 0} aria-label={labels.prev}>
          <ChevronLeftIcon className="size-4" aria-hidden /> <span className="hidden sm:inline">{labels.prev}</span>
        </Button>
        {last ? (
          <Button type="button" size="sm" variant={endVariant} className="h-11" onClick={onEnd}>{endLabel}</Button>
        ) : (
          <Button type="button" size="sm" className="h-11 gap-1" onClick={() => go(1)}>
            {labels.next} <ChevronRightIcon className="size-4" aria-hidden />
          </Button>
        )}
      </div>
    </div>
  );
}
