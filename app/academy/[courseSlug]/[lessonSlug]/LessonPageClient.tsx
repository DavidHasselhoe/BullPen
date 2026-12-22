'use client';

import { useParams, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { LessonPlayer } from '@/components/academy/LessonPlayer';
import { useUserProgress } from '@/hooks/use-user-progress';
import { Skeleton } from '@/components/ui/skeleton';
import { ProGate } from '@/components/billing/ProGate';
import { LessonFrame, lessonTitle, useLessonLookNext } from '@/components/academy/lesson-look';
import type { Lesson } from '@/types/academy';

export default function LessonPage() {
  const { t } = useTranslation('academy');
  const look = useLessonLookNext();
  const params = useParams<{ courseSlug: string; lessonSlug: string }>();
  const courseSlug = params?.courseSlug ?? null;
  const lessonSlug = params?.lessonSlug ?? null;
  const { data, isLoading, isError } = useUserProgress(courseSlug);
  const searchParams = useSearchParams();

  // A failed background refetch keeps the loaded lesson on screen, answers and reward included.
  if (isError && !data) {
    const failed = <p role="alert" className="text-base leading-relaxed text-foreground">{t('academyNextCourseFailed')}</p>;
    return look
      ? <LessonFrame back={{ href: '/academy', label: t('homePageTitle') }} title={null}>{failed}</LessonFrame>
      : failed;
  }

  if (isLoading || !data) {
    if (look) {
      return (
        <LessonFrame back={{ href: `/academy/${courseSlug ?? ''}`, label: t('lessonPlayerBack') }} title={<Skeleton className="h-20 w-full max-w-sm" />}>
          <Skeleton className="h-1 w-full" />
          <Skeleton className="mt-6 h-40 w-full rounded-xl" />
        </LessonFrame>
      );
    }
    return (
      <div className="space-y-4 pt-2">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-32 w-full rounded-2xl" />
      </div>
    );
  }

  const lessonRow = data.lessons.find((l) => l.slug === lessonSlug);
  if (!lessonRow || !courseSlug) {
    if (look) {
      return (
        <LessonFrame
          back={{ href: `/academy/${courseSlug ?? ''}`, label: data.course.title }}
          title={<h1 className={lessonTitle}>{t('lessonPageNotFound')}</h1>}
        >{null}</LessonFrame>
      );
    }
    return (
      <div className="rounded-2xl border border-border/40 bg-card p-6 text-center text-sm text-muted-foreground">
        {t('lessonPageNotFound')}
      </div>
    );
  }

  // Content is omitted by the API for Pro-gated courses viewed by non-Pro
  // users, except the first lesson (the free sample). The course overview page
  // already stops sequential navigation here, but direct URL access hits this
  // defensively too.
  if (!lessonRow.content) {
    const gate = (
      <ProGate
        feature="academy_pro"
        title={t('academyProGateTitle')}
        description={t('academyProGateDescriptionLesson')}
      />
    );
    return look ? (
      <LessonFrame back={{ href: `/academy/${courseSlug}`, label: data.course.title }} title={<h1 className={lessonTitle}>{lessonRow.title}</h1>}>
        {gate}
      </LessonFrame>
    ) : gate;
  }

  const lesson: Lesson = {
    id: lessonRow.id,
    courseId: lessonRow.courseId,
    slug: lessonRow.slug,
    title: lessonRow.title,
    type: lessonRow.type,
    orderIndex: lessonRow.orderIndex,
    xpReward: lessonRow.xpReward,
    content: lessonRow.content,
  };

  const index = data.lessons.indexOf(lessonRow);
  const next = data.lessons[index + 1];
  const isSample = data.locked && !!lessonRow.isSample;
  // A read and the check drafted from it ("<slug>-check") play as one unit.
  const pairedCheck = lesson.type === 'read' && next?.slug === `${lesson.slug}-check` && next.content ? next : null;
  const prev = data.lessons[index - 1];
  // ?carry is display-only (what the paired read just earned); XP itself is
  // always awarded server-side. Ignored unless this lesson really is that read's check.
  const carry = Number(searchParams.get('carry'));
  const carriedXp = prev && lesson.slug === `${prev.slug}-check` && Number.isFinite(carry) && carry > 0 ? Math.min(carry, prev.xpReward) : 0;
  const rest = data.lessons.slice(index + 1);
  return (
    <LessonPlayer
      // A new lesson is a fresh player: the reward screen must not carry over.
      key={lesson.id}
      lesson={lesson}
      courseSlug={courseSlug}
      courseTitle={data.course.title}
      // A free account's next lesson in a Pro course is behind the paywall.
      nextLesson={next && next.content ? { slug: next.slug, title: next.title } : null}
      isSample={isSample}
      position={{ current: index + 1, total: data.lessons.length }}
      continueInto={pairedCheck ? { slug: pairedCheck.slug } : null}
      carriedXp={carriedXp}
      courseUntouched={!data.lessons.some((l) => l.completed)}
      lockedAhead={
        isSample
          ? { remaining: rest.length, xp: rest.reduce((n, l) => n + l.xpReward, 0), lessons: rest.slice(0, 3).map((l) => ({ title: l.title })) }
          : null
      }
    />
  );
}
