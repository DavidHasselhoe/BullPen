'use client';

import Link from 'next/link';
import { ArrowLeftIcon } from '@/components/icons/arrow';
import { useTranslation } from 'react-i18next';
import { createContext, useContext, type ReactNode } from 'react';
import { ThemeButton } from '@/components/holdings-next/HeaderControls';
import { useAuth } from '@/hooks/use-auth';
import { cn } from '@/lib/utils';
import { useBackground } from '@/hooks/use-background';

/**
 * True inside a tool page's /next route (its layout wraps it in <ToolLookNext>):
 * the frame below then draws the Paper and Night look, so a page needs no copy
 * of its own to be previewed. Off everywhere else, so the live pages are unchanged.
 */
const NextLook = createContext(false);
/** Whether this render is inside a tool page's new look, for parts that pick their own colours. */
export const useToolLookNext = () => useContext(NextLook);
export function ToolLookNext({ children }: { children: ReactNode }) {
  return <NextLook.Provider value>{children}</NextLook.Provider>;
}

/**
 * The shared frame for every /tools page. Two widths only, so moving between
 * tools never shifts the back link or the title sideways: `narrow` for form and
 * AI tools (one column of inputs, a report), `wide` for data tools that need
 * the room (tables, grids, the heatmap).
 *
 * `maxWidth` (px) lets a page grow past `wide` when its content needs it: the
 * Screener with many columns turned on. It only ever widens.
 */
export function ToolPage({
  width = 'narrow',
  maxWidth,
  className,
  children,
}: {
  width?: 'narrow' | 'wide';
  maxWidth?: number;
  className?: string;
  children: ReactNode;
}) {
  const { hasAnimatedBackground } = useBackground();
  if (useContext(NextLook)) {
    return (
      // Same frame as the remade tools (components/tools-next/parts.tsx ToolFrame); narrow tools keep their one column.
      <main className="container isolate mx-auto max-w-6xl px-4 pb-24 pt-5 sm:px-6 sm:pt-8 lg:px-8" style={maxWidth ? { maxWidth } : undefined}>
        <div className={cn('[--font-geist-mono:var(--font-geist-sans)]', width === 'narrow' && 'max-w-4xl', className)}>{children}</div>
      </main>
    );
  }
  return (
    <div className={cn('min-h-screen', !hasAnimatedBackground && 'bg-background')}>
      <main
        className={cn(
          'container mx-auto px-4 pt-8 pb-16 sm:px-6 sm:pt-10 lg:px-8',
          width === 'wide' ? 'max-w-7xl' : 'max-w-4xl',
          className
        )}
        style={maxWidth ? { maxWidth } : undefined}
      >
        {children}
      </main>
    </div>
  );
}

interface ToolHeaderProps {
  /** A rendered icon element (`<Bell />`), not the component, so server pages can pass it too. */
  icon: ReactNode;
  title: ReactNode;
  description: ReactNode;
  actions?: ReactNode;
  /** The page's opening question, shown only in the new look above the description. */
  question?: ReactNode;
  /** The "All tools" link. Off only on /tools itself. */
  back?: boolean;
  className?: string;
}

/** "All tools". Exported alone for the Screener, whose toolbar-style header is its own. */
export function ToolBackLink({ href = '/tools', label }: { href?: string; label?: string }) {
  const { t } = useTranslation('tools');
  return (
    <Link
      href={href}
      className="group mb-5 inline-flex items-center gap-1.5 rounded text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ArrowLeftIcon className="h-3 w-3 transition-transform group-hover:-translate-x-0.5" aria-hidden />
      {label ?? t('allToolsLink', 'All tools')}
    </Link>
  );
}

export function ToolHeader({ icon, title, description, question, actions, back = true, className }: ToolHeaderProps) {
  const next = useContext(NextLook);
  const { user } = useAuth();
  if (next) {
    return (
      <div className={cn('mb-9 sm:mb-12', className)}>
        {back && <ToolBackLink />}
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
          <h1 className="text-[15px] font-semibold">{title}</h1>
          <div className="flex items-center gap-3">{actions}{user && <ThemeButton />}</div>
        </div>
        {question && <p className="hn-headline mt-7 max-w-[880px] text-balance sm:mt-10">{question}</p>}
        <p className={cn('max-w-[62ch] text-pretty text-[15px] leading-[1.55] text-(--body) sm:text-base', question ? 'mt-4' : 'mt-2')}>{description}</p>
      </div>
    );
  }
  return (
    <div className={cn('mb-8', className)}>
      {back && <ToolBackLink />}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary [&_svg]:h-5 [&_svg]:w-5" aria-hidden>
            {icon}
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-foreground text-balance">{title}</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
          </div>
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}

/** Section heading inside a tool page. Sentence case, no tracked-uppercase eyebrow. */
export function ToolSectionTitle({
  children,
  meta,
  className,
  as: Tag = 'h2',
}: {
  children: ReactNode;
  meta?: ReactNode;
  className?: string;
  as?: 'h2' | 'h3' | 'p';
}) {
  const next = useContext(NextLook);
  return (
    <div className={cn('mb-3 flex items-baseline gap-2', className)}>
      {/* The new look's section titles are the display face; small labels (h3, p) stay as they are. */}
      <Tag className={next && Tag === 'h2' ? 'font-(family-name:--font-display) text-xl font-medium tracking-[-0.01em] text-foreground sm:text-2xl' : 'text-sm font-semibold text-foreground'}>{children}</Tag>
      {meta != null && <span className="text-xs text-muted-foreground tabular-nums">{meta}</span>}
    </div>
  );
}
