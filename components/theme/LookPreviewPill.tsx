'use client';

import { usePathname, useSearchParams } from 'next/navigation';

/**
 * Shown on every page while the Paper and Night preview is on (DESIGN.md
 * section 8). English only: it goes away at the switch. A plain <a>, not
 * <Link>: the root layout has to render again to drop the look.
 */
export function LookPreviewPill() {
  const pathname = usePathname();
  // Kept so turning it off lands on the same view (?riskAnalysisId=, filters).
  const search = useSearchParams().toString();
  return (
    <div className="fixed left-1/2 -translate-x-1/2 z-40 bottom-5 max-md:[bottom:calc(3.5rem+1.25rem+env(safe-area-inset-bottom))] flex items-center gap-2 rounded-full border border-border bg-card/95 py-1 pl-3 pr-1 text-xs text-muted-foreground shadow-sm backdrop-blur">
      New look preview
      <a
        href={`/next/off${pathname === '/' ? '' : pathname}${search ? `?${search}` : ''}`}
        className="rounded-full px-2.5 py-1.5 font-medium text-foreground hover:bg-muted"
      >
        Turn off
      </a>
    </div>
  );
}
