'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckIcon } from '@/components/icons/check';
import { CloseIcon } from '@/components/icons/close';
import { Skeleton } from '@/components/ui/skeleton';
import { useDailyChallenge, type DailySubmitResult } from '@/hooks/use-daily-challenge';
import { optionOrder } from '@/lib/academy/option-order';
import { trackEvent } from '@/lib/analytics/track';
import { cn } from '@/lib/utils';

/** Hours and minutes until the next New York midnight, when the question changes. */
function untilEtMidnight(): string {
  const now = new Date();
  const et = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' }));
  const next = new Date(et);
  next.setHours(24, 0, 0, 0);
  const mins = Math.max(0, Math.round((next.getTime() - et.getTime()) / 60_000));
  return mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
}

/**
 * Today's question, one card across the page. The server grades it, one
 * answer a day. A right answer is marked in ink, not emerald: green and red
 * are kept for money going up and down.
 */
export function DailyQuestion() {
  const { t } = useTranslation('academy');
  const { data, isLoading, submit } = useDailyChallenge();
  const [picked, setPicked] = useState<number | null>(null);
  const [result, setResult] = useState<DailySubmitResult | null>(null);
  const [failed, setFailed] = useState(false);

  if (isLoading) {
    return (
      <div role="status" aria-label={t('dailyChallengeLoading')} className="rounded-[20px] border border-border bg-card p-5 sm:p-7">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="mt-3 h-5 w-full max-w-[600px]" />
        <div className="mt-4 grid gap-2 sm:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-11 rounded-lg" />)}</div>
      </div>
    );
  }
  if (!data?.challenge) return null;

  const { challenge } = data;
  const answered = data.alreadyDoneToday && !result;
  const done = data.alreadyDoneToday || result !== null;
  const order = optionOrder(challenge.options.length, challenge.question);
  const short = challenge.options.every((o) => o.length <= 14);

  async function pick(i: number) {
    if (done || submit.isPending) return;
    setPicked(i);
    setFailed(false);
    try {
      const res = await submit.mutateAsync({ challengeId: challenge.id, choiceIndex: i });
      setResult(res);
      trackEvent('academy_daily_challenge_answered', { challenge_id: challenge.id, correct: res.wasCorrect });
    } catch {
      setPicked(null);
      setFailed(true);
    }
  }

  return (
    <section id="daily-question" aria-labelledby="an-daily" className="scroll-mt-24 rounded-[20px] border border-border bg-card p-5 sm:p-7">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="an-daily" className="font-(family-name:--font-display) text-lg tracking-[-0.01em] sm:text-xl">{t('academyNextLedgerQuestion')}</h2>
        <p className="text-xs text-muted-foreground">
          {done ? t('academyNextDailyNext', { time: untilEtMidnight() }) : t('academyNextDailyXp', { xp: challenge.xpReward })}
        </p>
      </div>
      <p className="mt-2 max-w-[70ch] text-pretty text-[15px] leading-[1.5] text-foreground sm:text-base">{challenge.question}</p>

      {answered ? (
        <p className="mt-4 flex items-center gap-2 text-sm text-(--body)">
          {data.wasCorrect ? <CheckIcon className="h-4 w-4 shrink-0" aria-hidden /> : <CloseIcon className="h-4 w-4 shrink-0" aria-hidden />}
          {data.wasCorrect ? t('academyNextDailyRight', { xp: data.xpEarned ?? 0 }) : t('academyNextDailyWrong', { xp: data.xpEarned ?? 0 })}
        </p>
      ) : (
        <div className={cn('mt-4 grid gap-2', short ? 'grid-cols-2 sm:grid-cols-4 sm:max-w-[560px]' : 'sm:grid-cols-2')}>
          {order.map((i) => {
            const right = result?.correctIndex === i;
            const wrong = result !== null && picked === i && !right;
            return (
              <button
                key={i}
                type="button"
                disabled={done || submit.isPending}
                onClick={() => pick(i)}
                className={cn(
                  'hn-hit flex min-h-11 items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors',
                  short && 'justify-center text-center',
                  right
                    ? 'border-foreground font-medium text-foreground'
                    : wrong
                      ? 'border-border text-muted-foreground'
                      : done
                        ? 'border-border text-muted-foreground'
                        : 'border-border hover:border-muted-foreground',
                )}
              >
                <span className="min-w-0 flex-1">{challenge.options[i]}</span>
                {right && <CheckIcon className="ml-auto h-4 w-4 shrink-0" aria-label={t('academyNextDailyCorrectMark')} />}
                {wrong && <CloseIcon className="ml-auto h-4 w-4 shrink-0" aria-label={t('academyNextDailyYourPick')} />}
              </button>
            );
          })}
        </div>
      )}

      {failed && <p role="alert" className="mt-3 text-sm text-destructive">{t('academyNextDailyFailed')}</p>}

      <div role="status" aria-live="polite">
        {result && (
          <div className="hn-after mt-4 border-t border-border pt-4" style={{ '--delay': '0ms' } as React.CSSProperties}>
            <p className="text-sm font-semibold">
              {result.wasCorrect ? t('academyNextDailyRight', { xp: result.xpAwarded }) : t('academyNextDailyWrong', { xp: result.xpAwarded })}
            </p>
            <p className="mt-1 max-w-[70ch] text-pretty text-sm leading-[1.55] text-(--body)">{result.explanation}</p>
          </div>
        )}
      </div>
    </section>
  );
}
