'use client';

import type { ReactNode } from 'react';

/** The pieces the sentence's brackets share: the bracket itself, its chevron, and a choice in its menu. */
export const slot =
  'hn-hit inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-3 align-middle text-[17px] leading-tight text-foreground transition-colors hover:border-muted-foreground aria-expanded:border-foreground sm:text-lg';
export const chev = (
  <svg viewBox="0 0 16 16" aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4.5 6.5 8 10l3.5-3.5" /></svg>
);

export function Option({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className="flex min-h-10 items-center justify-between gap-3 rounded-lg px-3 text-left text-sm text-foreground transition-colors hover:bg-muted aria-pressed:font-medium"
    >
      {children}
      {on && <svg viewBox="0 0 16 16" aria-hidden className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m3.5 8.5 3 3 6-7" /></svg>}
    </button>
  );
}
