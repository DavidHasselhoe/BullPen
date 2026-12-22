'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckIcon } from '@/components/icons/check';
import { UndoIcon } from '@/components/icons/undo';
import { CloseIcon } from '@/components/icons/close';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { actionClass, answerClass, feedbackClass, useLessonLookNext, verdictClass } from '@/components/academy/lesson-look';
import type { ScenarioContent } from '@/types/academy';
import { optionOrder } from '@/lib/academy/option-order';

interface Props {
  content: ScenarioContent;
  onComplete: (score: number) => void;
}

export function ScenarioLesson({ content, onComplete }: Props) {
  const { t } = useTranslation('academy');
  const look = useLessonLookNext();
  const [picked, setPicked] = useState<number | null>(null);
  // The first pick is what scores; trying again is for learning, not for XP.
  const [firstPickCorrect, setFirstPickCorrect] = useState<boolean | null>(null);
  const [tried, setTried] = useState<number[]>([]);
  const answered = picked !== null;
  const choice = picked !== null ? content.choices[picked] : null;
  const actionRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (answered) actionRef.current?.focus({ preventScroll: true });
  }, [answered]);

  function pick(i: number) {
    if (answered) return;
    setPicked(i);
    setTried((t) => [...t, i]);
    if (firstPickCorrect === null) setFirstPickCorrect(!!content.choices[i].isCorrect);
  }

  return (
    <div className="space-y-6">
      {content.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={content.image}
          alt=""
          className="max-h-72 w-full rounded-2xl border border-border/40 object-cover"
        />
      )}

      <p className={look ? 'max-w-[62ch] text-pretty text-lg leading-relaxed text-foreground sm:text-xl sm:leading-relaxed' : 'rounded-2xl bg-muted/40 p-5 text-base leading-relaxed text-foreground sm:p-6 sm:text-lg'}>{content.setup}</p>

      <div className="space-y-2.5">
        {/* Shown shuffled; i stays the choice's original index. */}
        {optionOrder(content.choices.length, content.setup).map((i) => {
          const c = content.choices[i];
          const isPicked = picked === i;
          const ruledOut = tried.includes(i) && !isPicked;
          return (
            <motion.button
              key={i}
              type="button"
              disabled={answered || ruledOut}
              onClick={() => pick(i)}
              whileTap={!answered ? { scale: 0.99 } : undefined}
              className={cn(
                'w-full rounded-xl border px-4 py-3.5 text-left text-sm transition-colors duration-200 sm:text-base',
                look && 'flex items-center justify-between gap-3',
                answerClass(look, isPicked ? (c.isCorrect ? 'right' : 'wrong') : answered || ruledOut ? 'out' : 'open'),
              )}
            >
              {c.label}
              {look && isPicked && (c.isCorrect
                ? <CheckIcon className="h-4 w-4 shrink-0" aria-hidden />
                : <CloseIcon className="h-4 w-4 shrink-0" aria-hidden />)}
            </motion.button>
          );
        })}
      </div>

      <div role="status" aria-live="polite">
        <AnimatePresence>
          {choice && (
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className={feedbackClass(look)}
            >
              <p className={cn('mb-2 flex items-center gap-1.5 text-sm font-semibold', verdictClass(look, !!choice.isCorrect))}>
                {choice.isCorrect ? <CheckIcon className="h-4 w-4" aria-hidden /> : <CloseIcon className="h-4 w-4" aria-hidden />}
                {choice.isCorrect ? t('scenarioLessonSolidCall') : t('scenarioLessonRethink')}
              </p>
              <p className={cn('text-sm leading-relaxed text-muted-foreground', look && 'max-w-[62ch] text-[15px] text-(--body)')}>{choice.feedback}</p>
              {choice.isCorrect ? (
                <Button ref={actionRef} onClick={() => onComplete(firstPickCorrect ? 1 : 0)} size="lg" className={cn('mt-4', actionClass(look))}>
                  {t('scenarioLessonContinue')}
                </Button>
              ) : (
                <div className={cn('mt-4 grid gap-2', look && 'sm:flex sm:items-center')}>
                  <Button ref={actionRef} onClick={() => setPicked(null)} size="lg" variant="outline" className={cn('gap-2', actionClass(look))}>
                    <UndoIcon className="h-4 w-4" aria-hidden />
                    {t('scenarioLessonTryAnother')}
                  </Button>
                  <Button onClick={() => onComplete(0)} size="sm" variant="ghost" className="text-muted-foreground">
                    {t('scenarioLessonContinue')}
                  </Button>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
