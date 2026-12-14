'use client';

import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

/** A small underlined text button or link. */
export const textLink =
  'hn-hit text-[13px] font-medium text-foreground underline decoration-muted-foreground/50 underline-offset-[3px] transition-colors hover:decoration-foreground disabled:opacity-50';

/** The "?" beside a label. A popover, not the hover-only TermTooltip: this has to open on a tap too. */
export function Info({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  const { t } = useTranslation('holdings');
  return (
    <Popover>
      <PopoverTrigger
        aria-label={t('nextLedgerWhatIs', { label })}
        className="hn-hit flex h-4 w-4 shrink-0 cursor-help items-center justify-center rounded-full border border-border text-[10px] font-semibold leading-none text-muted-foreground transition-colors hover:border-muted-foreground hover:text-foreground"
      >
        ?
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className={cn('w-60 p-3 text-xs leading-relaxed', className)}>{children}</PopoverContent>
    </Popover>
  );
}

/** One card of "Your portfolio, up close": a title, one plain sentence, and the rest on a click. */
export function UpCard({ id, title, beside, action, className, children }: {
  /** Anchor, for notifications and links that land on the card. */
  id?: string;
  title: string;
  /** Right after the title: the "?" or the Pro pill. */
  beside?: ReactNode;
  /** At the far end of the title row. */
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <section id={id} aria-labelledby={titleId} className={cn('hn-card min-w-0 scroll-mt-24 p-5 sm:px-[26px] sm:py-6', className)}>
      <div className="flex min-h-7 items-center gap-2">
        <h3 id={titleId} className="font-(family-name:--font-display) text-[19px] font-medium leading-tight tracking-[-0.02em] sm:text-[21px] dark:font-semibold">{title}</h3>
        {beside}
        {action && <div className="ml-auto flex items-center gap-2">{action}</div>}
      </div>
      {children}
    </section>
  );
}
