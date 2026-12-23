'use client';

import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { ArrowLeftIcon } from '@/components/icons/arrow';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ProGate } from '@/components/billing/ProGate';
import { CourseFinalQuiz } from '@/components/academy/CourseFinalQuiz';
import { LessonFrame, lessonTitle, useLessonLookNext } from '@/components/academy/lesson-look';
import type { CourseFinalQuiz as CourseFinalQuizType } from '@/types/academy';

interface QuizResponse {
  success: boolean;
  quiz: CourseFinalQuizType;
  locked: boolean;
  /** The course's title, for a visit without ?title= (a bookmark or a shared link). */
  title?: string;
  error?: string;
}

export default function CourseQuizPage() {
  const { t } = useTranslation('academy');
  const look = useLessonLookNext();
  const params = useParams<{ courseSlug: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const courseSlug = params?.courseSlug ?? '';

  const { data, isLoading, isError } = useQuery<QuizResponse>({
    queryKey: ['academy-course-quiz', courseSlug],
    queryFn: async () => {
      const res = await fetch(`/api/academy/courses/${courseSlug}/quiz`);
      return res.json();
    },
    enabled: !!courseSlug,
    staleTime: 60 * 1000,
  });
  const courseTitle = searchParams.get('title') ?? data?.title ?? courseSlug;

  if (look) {
    if (data?.success && !data.locked) return <CourseFinalQuiz quiz={data.quiz} courseSlug={courseSlug} courseTitle={courseTitle} />;
    return (
      <LessonFrame
        back={{ href: `/academy/${courseSlug}`, label: courseTitle }}
        title={<h1 className={lessonTitle}>{t('academyNextQuizTitle', { course: courseTitle })}</h1>}
      >
        {data?.locked ? (
          <ProGate feature="academy_pro" title={t('academyProGateTitle')} description={t('academyProGateDescriptionQuiz')} />
        ) : isError || data ? (
          <p role="alert" className="text-lg leading-relaxed text-(--body)">{data?.error ?? t('quizPageNotAvailable')}</p>
        ) : (
          <div className="grid gap-3" aria-busy="true">
            <Skeleton className="h-8 w-4/5" />
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14 rounded-xl" />)}
          </div>
        )}
      </LessonFrame>
    );
  }

  return (
    <div className="space-y-6 pt-2">
      <Button
        variant="ghost"
        size="sm"
        onClick={() => router.push(`/academy/${courseSlug}`)}
        className="gap-1.5 -ml-2 text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="h-4 w-4" />
        {t('lessonPlayerBack')}
      </Button>

      {isError && !data ? (
        <p role="alert" className="text-sm text-destructive">{t('quizPageNotAvailable')}</p>
      ) : isLoading || !data ? (
        <div className="space-y-2.5">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-24 rounded-xl" />
        </div>
      ) : !data.success ? (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/[0.06] p-5">
          <p className="text-sm text-red-400">{data.error ?? t('quizPageNotAvailable')}</p>
        </div>
      ) : data.locked ? (
        <ProGate
          feature="academy_pro"
          title={t('academyProGateTitle')}
          description={t('academyProGateDescriptionQuiz')}
        />
      ) : (
        <CourseFinalQuiz quiz={data.quiz} courseSlug={courseSlug} courseTitle={courseTitle} />
      )}
    </div>
  );
}
