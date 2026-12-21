'use client';

import { useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ThemeButton } from '@/components/holdings-next/HeaderControls';
import { ChevronDownIcon } from '@/components/icons/chevron';
import { TrashIcon } from '@/components/icons/trash';
import { ToolBackLink } from '@/components/tools/ToolHeader';
import { useAuth } from '@/hooks/use-auth';
import { cn } from '@/lib/utils';

/** A section's title on a tool page. */
export const sectionTitle = 'pb-3 font-(family-name:--font-display) text-2xl font-medium tracking-[-0.015em] sm:text-[28px]';

/** The new look's frame for every tool page: "All tools" (or the link in `back`), the page's name, then the opening. */
export function ToolFrame({ title, note, aside, back = true, children }: { title: string; note?: string; aside?: ReactNode; back?: ReactNode; children: ReactNode }) {
  const { user } = useAuth();
  return (
    // Bottom room on phones for the floating Ask Bull button.
    <main className="container isolate mx-auto max-w-6xl px-4 pb-24 pt-5 sm:px-6 sm:pt-8 lg:px-8">
      {back === true ? <ToolBackLink /> : back}
      <div className="flex min-h-9 items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-2.5">
          <h1 className="text-[15px] font-semibold">{title}</h1>
          {note && <p className="text-[13px] text-muted-foreground">{note}</p>}
        </div>
        <div className="flex items-center gap-3">{aside}{user && <ThemeButton />}</div>
      </div>
      {children}
    </main>
  );
}

export function BullBadge() {
  return (
    <span className="hn-badge" aria-hidden>
      <svg viewBox="0 0 16 16" className="h-[13px] w-[13px]" fill="currentColor">
        <path d="M8 1.5l1.6 4.2 4.4 1.3-4.4 1.3L8 12.5 6.4 8.3 2 7l4.4-1.3z" />
        <path d="M13 11l.6 1.5 1.4.5-1.4.5L13 15l-.6-1.5L11 13l1.4-.5z" opacity=".7" />
      </svg>
    </span>
  );
}

/** One figure in the ruled line under an answer. Goes inside a <dl>. */
export function Figure({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  return (
    <div className="hn-cell">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className="mt-1">
        <span className="hn-figure block text-foreground" style={{ '--n': value.length } as CSSProperties}>{value}</span>
        {children && <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{children}</span>}
      </dd>
    </div>
  );
}

const rowButton = 'hn-hit inline-flex h-9 items-center rounded-lg px-2.5 text-[13px] font-medium transition-colors hover:bg-muted';

/** A saved row's bin, which asks once before it deletes. */
export function RowDelete({ label, onDelete }: { label: string; onDelete: () => void }) {
  const { t } = useTranslation('tools');
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" aria-label={label} onClick={() => setAsking(true)} className={cn(rowButton, 'text-muted-foreground hover:text-foreground')}>
        <TrashIcon className="h-4 w-4" aria-hidden />
      </button>
    );
  }
  return (
    <span className="flex items-center gap-1">
      <button type="button" autoFocus onClick={() => { setAsking(false); onDelete(); }} className={cn(rowButton, 'text-destructive')}>{t('deepDiveDeleteButton')}</button>
      <button type="button" onClick={() => setAsking(false)} className={cn(rowButton, 'text-muted-foreground hover:text-foreground')}>{t('deepDiveCancelButton')}</button>
    </span>
  );
}

/** One line that opens to the detail behind it. In the HTML either way, so search engines read it closed. */
export function Fold({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <details className="an-part group/fold border-b border-border">
      <summary className="flex min-h-[60px] cursor-pointer list-none items-center justify-between gap-4 py-4 transition-colors duration-150 hover:text-foreground/80 [&::-webkit-details-marker]:hidden">
        <h2 className="text-base font-medium sm:text-[17px]">{title}</h2>
        <span className="flex min-w-0 items-center gap-3 text-[13px] text-muted-foreground">
          {hint && <span className="hidden sm:inline">{hint}</span>}
          <ChevronDownIcon className="h-4 w-4 shrink-0 transition-transform duration-200 group-open/fold:rotate-180 motion-reduce:transition-none" aria-hidden />
        </span>
      </summary>
      <div className="pb-8 pt-2">{children}</div>
    </details>
  );
}
