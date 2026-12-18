'use client';

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { textLink } from '@/components/holdings-next/UpCard';
import { cn } from '@/lib/utils';

/**
 * A slim bar under the site header once the sentence has scrolled away, so a
 * long list never loses what it is a list of. "Change" goes back to the
 * sentence. Hidden, and out of the tab order, while the sentence is on screen.
 */
export function SummaryBar({ targetId, text }: { targetId: string; text: string }) {
  const { t } = useTranslation('tools');
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = document.getElementById(targetId);
    if (!el) return;
    // 64px: the site header. Shown only once the sentence is above the screen, not below it.
    const io = new IntersectionObserver(([e]) => setShown(!e.isIntersecting && e.boundingClientRect.top < 64), { rootMargin: '-64px 0px 0px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [targetId]);

  const back = () => {
    const el = document.getElementById(targetId);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
    el?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  };

  return (
    <div
      inert={!shown}
      aria-hidden={!shown}
      className={cn(
        'fixed inset-x-0 top-16 z-40 border-b border-border bg-background/95 backdrop-blur transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none',
        shown ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-1.5 opacity-0',
      )}
    >
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-2.5 sm:px-6 lg:px-8">
        {/* clamp-ok: a reminder, not the sentence. Two lines on phones, one wider; "Change" goes back to the full sentence, and it is in the title */}
        <p className="line-clamp-2 min-w-0 flex-1 text-sm text-foreground sm:line-clamp-1" title={text}>{text}</p>
        <button type="button" onClick={back} className={cn(textLink, 'shrink-0')}>{t('scrNextChange')}</button>
      </div>
    </div>
  );
}
