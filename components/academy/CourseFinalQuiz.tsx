'use client';

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { ReadIcon } from '@/components/icons/read';
import { UndoIcon } from '@/components/icons/undo';
import { ArrowRightIcon } from '@/components/icons/arrow';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { QuizLesson } from '@/components/academy/lessons/QuizLesson';
import { LessonFrame, lessonTitle, useLessonLookNext } from '@/components/academy/lesson-look';
import { primaryButton, secondaryButton } from '@/components/academy-next/shared';
import { cn } from '@/lib/utils';
import { ACADEMY_STATS_QUERY_KEY } from '@/hooks/use-academy-stats';
import { trackEvent } from '@/lib/analytics/track';
import type { AcademyStats, CourseFinalQuiz as CourseFinalQuizType, QuizContent } from '@/types/academy';

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

interface ShuffledQuiz {
  content: QuizContent;
  /** originalIndexes[i] = the index into quiz.questions that shuffled.content.questions[i] came from. */
  originalIndexes: number[];
}

/** Reshuffles question order AND each question's option order (remapping correctIndex), so retrying isn't just "remember which button was right last time." */
function shuffleQuiz(quiz: CourseFinalQuizType): ShuffledQuiz {
  const originalIndexes = shuffle(quiz.questions.map((_, i) => i));
  const questions = originalIndexes.map((origIdx) => {
    const q = quiz.questions[origIdx];
    const optionOrder = shuffle(q.options.map((_, i) => i));
    return {
      question: q.question,
      options: optionOrder.map((i) => q.options[i]),
      correctIndex: optionOrder.indexOf(q.correctIndex),
      explanation: q.explanation,
    };
  });
  return { content: { questions }, originalIndexes };
}

interface SubmitResponse {
  success: boolean;
  passed: boolean;
  score: number;
  nextCourseSlug: string | null;
  stats: AcademyStats;
}

interface Props {
  quiz: CourseFinalQuizType;
  courseSlug: string;
  courseTitle: string;
}

export function CourseFinalQuiz({ quiz, courseSlug, courseTitle }: Props) {
  const { t } = useTranslation('academy');
  const look = useLessonLookNext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<SubmitResponse | null>(null);
  // attempt isn't read inside shuffleQuiz — it's included purely to force a
  // fresh shuffle on each retry (shuffleQuiz(quiz) alone would memoize forever).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const shuffled = useMemo(() => shuffleQuiz(quiz), [quiz, attempt]);

  const submitMutation = useMutation<SubmitResponse, Error, number[]>({
    mutationFn: async (answers) => {
      const res = await fetch(`/api/academy/courses/${courseSlug}/quiz/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers }),
      });
      if (!res.ok) throw new Error('Failed to submit quiz');
      return res.json();
    },
    onSuccess: (data) => {
      setResult(data);
      trackEvent('academy_final_quiz_submitted', { course_slug: courseSlug, passed: data.passed, score: data.score, attempt: attempt + 1 });
      // The quiz is only offered until the course is complete, so a pass here finishes it.
      if (data.passed) trackEvent('academy_course_completed', { course_slug: courseSlug, via: 'final_quiz' });
      queryClient.setQueryData<AcademyStats>(ACADEMY_STATS_QUERY_KEY, data.stats);
      queryClient.invalidateQueries({ queryKey: ['academy-courses'] });
      queryClient.invalidateQueries({ queryKey: ['academy-progress', courseSlug] });
    },
  });

  // shuffleQuiz reorders both the questions and each question's options, but
  // the server grades against the *original* question order — map picked
  // indices back through originalIndexes (question position) and option text
  // (option position) before submitting.
  function handleComplete(_score: number, pickedInShuffledOrder: number[]) {
    const answersInOriginalOrder = new Array<number>(quiz.questions.length).fill(-1);
    shuffled.content.questions.forEach((q, shuffledIdx) => {
      const origIdx = shuffled.originalIndexes[shuffledIdx];
      const pickedOptionText = q.options[pickedInShuffledOrder[shuffledIdx]];
      answersInOriginalOrder[origIdx] = quiz.questions[origIdx].options.indexOf(pickedOptionText);
    });
    if (!submitMutation.isPending) submitMutation.mutate(answersInOriginalOrder);
  }

  function handleRetry() {
    setResult(null);
    setAttempt((a) => a + 1);
  }

  const back = { href: `/academy/${courseSlug}`, label: courseTitle };

  if (result && look) {
    const score = Math.round(result.score * 100);
    return (
      <LessonFrame
        back={back}
        title={<h1 className={lessonTitle} aria-live="polite">{result.passed ? t('courseFinalQuizNiceWork') : t('courseFinalQuizNotQuite')}</h1>}
        meta={t('courseFinalQuizLabel')}
      >
        <p className="max-w-[26ch] text-pretty font-(family-name:--font-display) text-2xl leading-snug tracking-[-0.01em] sm:text-[30px]">
          {t(result.passed ? 'courseFinalQuizPassedMessage' : 'courseFinalQuizFailedMessage', { score })}
        </p>
        <div className="mt-8 flex flex-wrap gap-2.5">
          {result.passed ? (
            <Link href={result.nextCourseSlug ? `/academy/${result.nextCourseSlug}` : '/academy'} className={cn(primaryButton, 'gap-2')}>
              {t('pathNodeContinue')}
              <ArrowRightIcon className="h-4 w-4" aria-hidden />
            </Link>
          ) : (
            <>
              <button type="button" onClick={handleRetry} className={cn(primaryButton, 'gap-2')}>
                <UndoIcon className="h-4 w-4" aria-hidden />
                {t('courseFinalQuizTryAgain')}
              </button>
              <Link href={back.href} className={secondaryButton}>{t('courseFinalQuizReviewLessons')}</Link>
            </>
          )}
        </div>
      </LessonFrame>
    );
  }

  if (result) {
    return (
      <AnimatePresence mode="wait">
        <motion.div
          key={result.passed ? 'pass' : 'fail'}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className={`rounded-2xl border p-6 text-center space-y-4 ${
            result.passed
              ? 'border-emerald-500/30 bg-emerald-500/[0.06]'
              : 'border-amber-400/30 bg-amber-400/[0.06]'
          }`}
        >
          <div
            className={`text-[11px] font-bold uppercase tracking-[0.22em] ${
              result.passed ? 'text-emerald-500' : 'text-amber-400'
            }`}
          >
            {result.passed ? t('courseFinalQuizNiceWork') : t('courseFinalQuizNotQuite')}
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {result.passed
              ? t('courseFinalQuizPassedMessage', { score: Math.round(result.score * 100) })
              : t('courseFinalQuizFailedMessage', { score: Math.round(result.score * 100) })}
          </p>
          <div className="flex flex-col gap-2 pt-1">
            {result.passed ? (
              <Button
                size="lg"
                onClick={() =>
                  router.push(result.nextCourseSlug ? `/academy/${result.nextCourseSlug}` : '/academy')
                }
                className="w-full gap-1.5 font-semibold"
              >
                {t('pathNodeContinue')}
                <ArrowRightIcon className="h-4 w-4" />
              </Button>
            ) : (
              <>
                <Button
                  size="lg"
                  onClick={handleRetry}
                  className="w-full gap-1.5 font-semibold"
                >
                  <UndoIcon className="h-4 w-4" />
                  {t('courseFinalQuizTryAgain')}
                </Button>
                <Link href={`/academy/${courseSlug}`}>
                  <Button size="lg" variant="ghost" className="w-full gap-1.5 text-muted-foreground">
                    <ReadIcon className="h-4 w-4" />
                    {t('courseFinalQuizReviewLessons')}
                  </Button>
                </Link>
              </>
            )}
          </div>
        </motion.div>
      </AnimatePresence>
    );
  }

  // The questions stay on their last answer, so Finish sends the same answers again.
  const quizBody = (
    <>
      <QuizLesson key={attempt} content={shuffled.content} onComplete={handleComplete} />
      {submitMutation.isError && <p role="alert" className="mt-3 text-sm text-destructive">{t('courseFinalQuizSaveFailed')}</p>}
    </>
  );

  if (look) {
    return (
      <LessonFrame
        back={back}
        title={<h1 className={lessonTitle}>{t('academyNextQuizTitle', { course: courseTitle })}</h1>}
        meta={t('courseFinalQuizIntro')}
      >
        {quizBody}
      </LessonFrame>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-muted-foreground mb-1.5">
          {t('courseFinalQuizLabel')}
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight">{courseTitle}</h1>
        <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
          {t('courseFinalQuizIntro')}
        </p>
      </div>
      {quizBody}
    </div>
  );
}
