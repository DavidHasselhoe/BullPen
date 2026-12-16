'use client';

import { useSyncExternalStore, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { OvernightNotice } from '@/components/market/OvernightNotice';
import { useAuth } from '@/hooks/use-auth';
import { useClock } from '@/hooks/use-clock';
import { useMinute } from '@/hooks/use-minute';
import type { TradingSession } from '@/hooks/use-trading-session';
import { GREETING_KEY, greetingForHour, greetingName } from '@/lib/dashboard/greeting';
import { addDays, todayET } from '@/lib/dates/calendar-format';
import { fmtClockDate, fmtClockTime, fmtTradingDate } from '@/lib/dates/clock';
import { direction, lightStrength, type DayMove } from '@/lib/holdings/day-move';
import { previousTradingDay } from '@/lib/market-data/trading-day';
import { cn } from '@/lib/utils';
import { glyph, toneClass } from './format';

/** What today's move is measured from. "Yesterday's close" is only true the day after a trading day: on a Monday it was Friday's. */
export function useSinceClose() {
  const { t } = useTranslation('holdings');
  const clock = useClock();
  const today = todayET();
  const prior = previousTradingDay(today);
  return prior === addDays(today, -1)
    ? t('nextSinceYesterday')
    : t('nextSinceWeekday', { weekday: fmtTradingDate(new Date(`${prior}T12:00:00-05:00`), { weekday: 'long' }, clock) });
}

/** ". The newest prices didn't load. These are from 4 minutes ago…" With no known time it claims none. */
function useDelayedNote(pricedAt: number | null): string {
  const { t } = useTranslation('holdings');
  const clock = useClock();
  const minute = useMinute();
  if (pricedAt === null) return t('nextSubDelayed');
  const mins = Math.max(1, Math.round((minute - pricedAt) / 60_000));
  if (mins < 60) return t('nextSubDelayedAgo', { count: mins });
  const at = new Date(pricedAt);
  const time = fmtClockTime(at, clock);
  const day = fmtClockDate(at, { weekday: 'long' }, clock);
  return t('nextSubDelayedAt', { time: day === fmtClockDate(new Date(minute), { weekday: 'long' }, clock) ? time : `${day} ${time}` });
}

/** Small status pill beside the page title. The dot carries the colour, the words carry the state. */
export function SessionPill({ session, overnight, live, delayed }: { session: TradingSession; overnight: boolean; live: boolean; delayed: boolean }) {
  const { t } = useTranslation('holdings');
  const { t: tCommon } = useTranslation('common');
  const [label, dot] = delayed
    ? [t('nextPillDelayed'), 'bg-(--neutral)']
    : overnight
      ? [tCommon('overnightBadge'), 'bg-(--info)']
      : session === 'regular'
        ? [t(live ? 'nextPillLive' : 'nextPillOpen'), 'bg-(--gain)']
        : session === 'pre-market'
          ? [t('nextPillPre'), 'bg-(--info)']
          : [t(session === 'after-hours' ? 'nextPillAfter' : 'nextPillClosed'), 'bg-muted-foreground'];
  return (
    <span className="inline-flex h-[26px] items-center gap-[7px] whitespace-nowrap rounded-full border border-border px-[9px] text-xs sm:px-[11px] font-medium text-(--body)">
      <span aria-hidden className={cn('h-[7px] w-[7px] rounded-full', dot)} />
      {label}
    </span>
  );
}

const noopSubscribe = () => () => {};

function Greeting() {
  const { t } = useTranslation('discover');
  const { user } = useAuth();
  const clock = useClock();
  // The server doesn't know the reader's hour, so the line fills in after hydration.
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (!hydrated || !user) return <p className="text-sm">&nbsp;</p>;
  const now = new Date();
  const hour = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: clock.timeZone }).format(now));
  return (
    <p className="text-sm text-(--body)">
      {t(GREETING_KEY[greetingForHour(hour)])}, {greetingName(user)}
      <span aria-hidden className="mx-1.5">·</span>
      <span className="whitespace-nowrap">{fmtClockDate(now, { weekday: 'long', month: 'long', day: 'numeric' }, clock)}</span>
    </p>
  );
}

/**
 * The day's percent as a counter: each digit is a column of 0 to 9 that slides
 * to its value, from 0 on mount (a CSS animation) and from the last value on a
 * price update (a transition). Keyed from the right, so 9.98 to 10.02 keeps the
 * decimals in place and adds a digit on the left.
 */
export function RollingPercent({ pct, digits }: { pct: number; digits: number }) {
  const dir = direction(pct, digits);
  const text = `${Math.abs(pct).toFixed(digits)}%`;
  return (
    // The drawn characters are CSS content (data-c, .hn-digit-col::before), so the
    // text a reader or a search engine gets is the number once, not ten digits a column.
    <span className={cn('hn-num', toneClass(dir))}>
      <span className="sr-only">{text}</span>
      {dir !== 'flat' && <span aria-hidden className="hn-arrow" data-c={glyph(dir)} />}
      {[...text].map((c, i) =>
        /\d/.test(c) ? (
          <span key={text.length - i} aria-hidden className="hn-digit">
            <span className="hn-digit-col" style={{ '--d': c } as CSSProperties} />
          </span>
        ) : (
          <span key={text.length - i} aria-hidden data-c={c} />
        ),
      )}
    </span>
  );
}

interface HeadlineProps {
  move: DayMove;
  session: TradingSession;
  lastSession: boolean;
  overnight: boolean;
  live: boolean;
  delayed: boolean;
  /** When the oldest price is from, while delayed. Null when one of them has no known time. */
  pricedAt: number | null;
  /** A later visit of the day: no counter roll, the light is simply there. */
  calm: boolean;
  isLoading: boolean;
  /** Prices never arrived. */
  failed: boolean;
  onRetry: () => void;
  roundNumbers: boolean;
}

/** The page's answer to "how am I doing": one sentence, with the light behind its number. */
export function Headline({ move, session, lastSession, overnight, live, delayed, pricedAt, calm, isLoading, failed, onRetry, roundNumbers }: HeadlineProps) {
  const { t } = useTranslation('holdings');
  const since = useSinceClose();
  const delayedNote = useDelayedNote(pricedAt);
  const digits = roundNumbers ? 1 : 2;

  if (failed) {
    return (
      <div>
        <Greeting />
        <div role="alert">
          <p className="hn-headline mt-3">{t('nextPricesFailed')}</p>
          <p className="mt-4 max-w-[60ch] text-sm leading-[1.55] text-(--body)">{t('nextPricesFailedBody')}</p>
        </div>
        <Button variant="outline" onClick={onRetry} className="mt-4 max-sm:min-h-11">{t('insightRetry')}</Button>
      </div>
    );
  }
  if (isLoading) {
    return (
      <div aria-busy>
        <Greeting />
        {/* The same text box as the sentence, so nothing moves when it arrives: two lines on a phone, one above. */}
        <div className="hn-headline mt-3"><Skeleton className="max-w-[300px] rounded-lg sm:max-w-[10em]">&nbsp;<br className="sm:hidden" />&nbsp;</Skeleton></div>
        <p className="mt-4 text-sm leading-[1.55] text-(--body) max-sm:min-h-[3.1em]">{t('nextSubLoading')}</p>
      </div>
    );
  }

  const dir = direction(move.pct, digits);
  const when = lastSession ? 'last' : session === 'pre-market' ? 'open' : 'today';
  const strength = lightStrength(move.pct);
  // The sentence around the counter, split where the number goes: word order differs per language.
  const [before, after] = t(`nextHeadline_${when}_${dir}`, { pct: '|' }).split('|');

  const source = delayed
    ? delayedNote
    : session === 'pre-market'
      ? t(live ? 'nextSubPreLive' : 'nextSubPre')
      : session === 'after-hours'
        ? t('nextSubAfter')
        : t(live ? 'nextSubLive' : 'nextSubPlain');

  return (
    <div>
      <Greeting />
      <p className={cn('hn-headline mt-3', calm && 'hn-still')}>
        {before}
        <span className="relative inline-block">
          {strength > 0 && (
            <span
              aria-hidden
              className={cn('hn-light', dir === 'down' && 'hn-light-down', delayed && 'hn-light-dim')}
              style={{ '--m': strength } as CSSProperties}
            />
          )}
          <RollingPercent pct={move.pct} digits={digits} />
        </span>
        {after}
      </p>
      {overnight ? (
        <OvernightNotice className="mt-4 max-w-[70ch] text-sm" />
      ) : (
        <p className="mt-4 max-w-[70ch] text-pretty text-sm leading-[1.55] text-(--body)">
          {lastSession ? t('nextSubClosed') : `${since}${source}`}
        </p>
      )}
    </div>
  );
}
