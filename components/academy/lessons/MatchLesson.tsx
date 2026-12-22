'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckIcon } from '@/components/icons/check';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { actionClass, useLessonLookNext } from '@/components/academy/lesson-look';
import type { MatchContent } from '@/types/academy';

interface Props {
  content: MatchContent;
  onComplete: () => void;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

interface Pair {
  index: number;
  term: string;
  definition: string;
}

export function MatchLesson({ content, onComplete }: Props) {
  const { t } = useTranslation('academy');
  const look = useLessonLookNext();
  const pairs: Pair[] = useMemo(
    () => content.pairs.map((p, i) => ({ index: i, term: p.term, definition: p.definition })),
    [content.pairs]
  );

  const shuffledDefs = useMemo(() => shuffle(pairs), [pairs]);

  const [selectedTermIdx, setSelectedTermIdx] = useState<number | null>(null);
  const [matchedSet, setMatchedSet] = useState<Set<number>>(new Set());
  const [wrongPair, setWrongPair] = useState<{ termIdx: number; defIdx: number } | null>(null);
  // Screen readers get the result in words; sighted users get the shake and the check.
  const [announcement, setAnnouncement] = useState('');

  const allMatched = matchedSet.size === pairs.length;

  // Clear wrong-pair shake after the animation finishes
  useEffect(() => {
    if (!wrongPair) return;
    const t = setTimeout(() => setWrongPair(null), 320);
    return () => clearTimeout(t);
  }, [wrongPair]);

  function handleTermClick(idx: number) {
    if (matchedSet.has(idx)) return;
    setSelectedTermIdx(idx === selectedTermIdx ? null : idx);
  }

  function handleDefClick(defOriginalIdx: number) {
    if (matchedSet.has(defOriginalIdx)) return;
    if (selectedTermIdx === null) return;

    const term = pairs.find((p) => p.index === selectedTermIdx)?.term ?? '';
    if (selectedTermIdx === defOriginalIdx) {
      // Correct match
      setMatchedSet((s) => new Set(s).add(selectedTermIdx));
      setAnnouncement(t('matchLessonMatched', { term }));
      setSelectedTermIdx(null);
    } else {
      setWrongPair({ termIdx: selectedTermIdx, defIdx: defOriginalIdx });
      setAnnouncement(t('matchLessonNotAMatch', { term }));
      setSelectedTermIdx(null);
    }
  }

  const shakeAnim = (active: boolean) =>
    active ? { x: [0, -6, 6, -4, 4, 0], transition: { duration: 0.32 } } : {};

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        {t('matchLessonInstructions', { count: pairs.length })}
      </p>

      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        {/* Terms column */}
        <div className="space-y-2.5">
          {pairs.map((p) => {
            const isMatched = matchedSet.has(p.index);
            const isSelected = selectedTermIdx === p.index;
            const isWrong = wrongPair?.termIdx === p.index;
            return (
              <motion.button
                key={`t-${p.index}`}
                type="button"
                disabled={isMatched}
                aria-pressed={isSelected}
                onClick={() => handleTermClick(p.index)}
                whileTap={!isMatched ? { scale: 0.97 } : undefined}
                animate={shakeAnim(!!isWrong)}
                className={cn(
                  'w-full rounded-xl border px-3 py-3 text-sm font-medium text-left transition-colors',
                  isMatched
                    ? look ? 'cursor-default border-border text-muted-foreground' : 'border-emerald-500/40 bg-emerald-500/[0.08] text-emerald-500 cursor-default'
                    : isWrong
                      ? cn(look ? 'border-dashed border-foreground' : 'border-amber-500', 'bg-card text-foreground')
                      : isSelected
                        ? cn('border-foreground text-foreground', look ? 'bg-card shadow-[inset_0_0_0_1px_var(--foreground)]' : 'bg-muted')
                        : 'border-border bg-card hover:border-foreground/30 text-foreground'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span>{p.term}</span>
                  {isMatched && <CheckIcon className="h-3.5 w-3.5 shrink-0" aria-label={t('matchLessonMatchedShort')} />}
                </div>
              </motion.button>
            );
          })}
        </div>

        {/* Definitions column (shuffled) */}
        <div className="space-y-2.5">
          {shuffledDefs.map((p) => {
            const isMatched = matchedSet.has(p.index);
            const isWrong = wrongPair?.defIdx === p.index;
            return (
              <motion.button
                key={`d-${p.index}`}
                type="button"
                disabled={isMatched}
                onClick={() => handleDefClick(p.index)}
                whileTap={!isMatched ? { scale: 0.97 } : undefined}
                animate={shakeAnim(!!isWrong)}
                className={cn(
                  'w-full rounded-xl border px-3 py-3 text-xs sm:text-sm text-left transition-colors leading-relaxed',
                  isMatched
                    ? look ? 'cursor-default border-border text-muted-foreground' : 'border-emerald-500/40 bg-emerald-500/[0.08] text-muted-foreground cursor-default'
                    : isWrong
                      ? cn(look ? 'border-dashed border-foreground' : 'border-amber-500', 'bg-card text-foreground')
                      : selectedTermIdx !== null
                        ? 'border-border bg-card hover:border-foreground/30 text-foreground cursor-pointer'
                        : cn('border-border bg-card', look ? 'text-(--body)' : 'text-muted-foreground')
                )}
              >
                {p.definition}
              </motion.button>
            );
          })}
        </div>
      </div>

      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>

      <AnimatePresence>
        {allMatched && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
          >
            <Button autoFocus onClick={onComplete} size="lg" className={actionClass(look)}>
              {t('matchLessonAllMatched')}
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
