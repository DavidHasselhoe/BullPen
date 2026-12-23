'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/use-auth';
import { flushPendingOnboardingData } from '@/lib/onboarding/flush';
import { fetchHoldingQuotes } from '@/lib/holdings/holding-quotes';
import { useTradingSession } from '@/hooks/use-trading-session';
import { trackEvent } from '@/lib/analytics/track';
import { motion, useReducedMotion } from 'framer-motion';
import { PriceAlertOnIcon } from '@/components/icons/price-alert-on';
import { PriceAlertIcon } from '@/components/icons/price-alert';
import { HoldingsIcon } from '@/components/icons/holdings';
import { CalendarIcon } from '@/components/icons/calendar';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { getRows } from '@/components/dashboard/ComingUp';
import { addDays, todayET } from '@/lib/dates/calendar-format';
import type { AlertChoices, InvestAnswer, OnboardingLevel, StockPick } from '@/lib/onboarding/pending-onboarding';
import { useTranslation } from 'react-i18next';
import { CheckIcon } from '@/components/icons/check';
import { assignPath, PATH_BY_ID, stepKeys, visibleSteps, type GoalId, type PathId } from '@/lib/path/paths';
import { GetStartedSignupForm } from './GetStartedSignupForm';
import { StepHeadline, StepShell, StockLabel } from './StepShell';

interface Quote { price: number; change: number; changePercent: number; stale?: boolean }

const MAX_SHOWN = 6;
const ALERT_WORDS: Record<Exclude<keyof AlertChoices, 'learning' | 'email_alerts'>, string> = {
  price_alerts: 'big price moves',
  upcoming_earnings: 'earnings',
  dividend_reminder: 'dividend dates',
};

function alertsSentence(alerts: AlertChoices): string {
  // Learning reminders are not part of the morning email, so they are not listed with the stock alerts.
  const on = (Object.keys(ALERT_WORDS) as (keyof typeof ALERT_WORDS)[]).filter((k) => alerts[k]).map((k) => ALERT_WORDS[k]);
  if (on.length === 0 && alerts.learning) return "We'll remind you about your learning streak and new courses.";
  if (on.length === 0) return 'Alerts are off. You can turn them on anytime in Settings.';
  const list = on.length === 1 ? on[0] : `${on.slice(0, -1).join(', ')} and ${on[on.length - 1]}`;
  return alerts.email_alerts
    // The email only goes to verified addresses (AlertsStep's note): Google accounts already are,
    // email signups (signed in here too, via setupOr) may not be. True for both.
    ? `We'll email you in the morning about ${list} for these stocks, once your email address is confirmed.`
    : `You'll see ${list} for these stocks in your notifications.`;
}

const MAX_EVENTS = 3;

type WeekEvent = { kind: 'earnings' | 'dividend'; date: string; ticker: string; estimated?: boolean };

/** "today", "tomorrow" or "on Thursday": the window is 7 days, so a weekday is never ambiguous. */
function whenWord(date: string, today: string): string {
  if (date === today) return 'today';
  if (date === addDays(today, 1)) return 'tomorrow';
  // Date-only value: noon UTC so no time zone shifts the day (onboarding copy is English only).
  return `on ${new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })}`;
}

function eventSentence(e: WeekEvent, name: string, today: string): string {
  const when = whenWord(e.date, today);
  if (e.kind === 'dividend') return `${name}'s dividend cutoff is ${when}.`;
  return e.estimated ? `${name} may report earnings ${when} (date not confirmed).` : `${name} reports earnings ${when}.`;
}

export function PreviewStep({
  picks,
  alerts,
  invests,
  goals,
  level,
  stepIndex,
  totalSteps,
  onBack,
  signedIn = false,
}: {
  picks: StockPick[];
  alerts: AlertChoices;
  invests?: InvestAnswer;
  goals?: GoalId[];
  level: OnboardingLevel;
  stepIndex: number;
  totalSteps: number;
  onBack: () => void;
  signedIn?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  // The pick step requires one stock, so picks is never empty here.
  const shown: StockPick[] = picks.slice(0, MAX_SHOWN);
  const hiddenCount = picks.length - shown.length;
  const tickers = shown.map((s) => s.ticker);
  const AlertIcon = Object.values(alerts).some(Boolean) ? PriceAlertOnIcon : PriceAlertIcon;

  // Home's pricing rule (pre- and after-hours moves outside the session), so
  // the number here is the one Home shows a minute later: without it NVIDIA
  // read +0.80% here and -2.31% on Home on 2026-11-30.
  const prepost = useTradingSession() !== 'regular';
  const { data: quotes, isPending: quotesPending } = useQuery({
    queryKey: ['onboarding-preview-quotes', tickers, prepost],
    queryFn: (): Promise<Record<string, Quote>> => fetchHoldingQuotes(tickers, [], prepost),
    staleTime: 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const { data: scores } = useQuery({
    queryKey: ['onboarding-preview-scores', tickers],
    queryFn: async (): Promise<Record<string, { score: number; grade: string }>> => {
      const res = await fetch(`/api/onboarding/health-scores?symbols=${encodeURIComponent(tickers.join(','))}`);
      if (!res.ok) return {};
      return (await res.json()).scores ?? {};
    },
    staleTime: 60 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  // The week ahead for every pick, from the same public calendar feeds as
  // Home's Coming up, so what this promises is what Home shows tomorrow. A
  // failed feed shows no lines rather than claiming nothing is scheduled.
  const today = todayET();
  const allTickers = picks.map((p) => p.ticker);
  const { data: events } = useQuery({
    queryKey: ['onboarding-preview-week', today, allTickers],
    queryFn: async (): Promise<WeekEvent[]> => {
      const q = `from=${today}&to=${addDays(today, 6)}&symbols=${encodeURIComponent(allTickers.join(','))}`;
      const [earnings, dividends] = await Promise.all([
        getRows<{ symbol: string; date: string; date_estimated?: boolean }>(`/api/calendar/earnings?${q}`),
        getRows<{ symbol: string; ex_dividend_date: string }>(`/api/calendar/dividends?${q}`),
      ]);
      return [
        ...earnings.map((e): WeekEvent => ({ kind: 'earnings', date: e.date, ticker: e.symbol, estimated: e.date_estimated })),
        ...dividends.map((d): WeekEvent => ({ kind: 'dividend', date: d.ex_dividend_date, ticker: d.symbol })),
      ]
        .filter((e) => allTickers.includes(e.ticker))
        .sort((a, b) => a.date.localeCompare(b.date) || (a.kind === 'earnings' ? -1 : 1))
        .slice(0, MAX_EVENTS);
    },
    staleTime: 60 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  const nameOf = (ticker: string) => picks.find((p) => p.ticker === ticker)?.name ?? ticker;

  return (
    <StepShell stepIndex={stepIndex} totalSteps={totalSteps} onBack={onBack} maxWidth={480}>
      <div className="step-ask">
      <StepHeadline text="Your BullPen is ready." />
      <p style={{ margin: '0 0 24px', textAlign: 'center', fontSize: 15, color: 'var(--fg-muted)' }}>
        Your watchlist, live.
      </p>

      {/* One container with divided rows reads as a watchlist, not a stack of
          separate cards. Rows arrive one after another, which is the one bit
          of motion on this screen: the list is the thing being handed over. */}
      <ul
        style={{
          listStyle: 'none', margin: 0, padding: 0, borderRadius: 18, overflow: 'hidden',
          border: '1px solid var(--border)', background: 'var(--surface)',
        }}
      >
        {shown.map((s, i) => {
          const q = quotes?.[s.ticker];
          const hs = scores?.[s.ticker];
          const up = (q?.changePercent ?? 0) >= 0;
          return (
            <motion.li
              key={s.ticker}
              initial={reduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.32, delay: 0.1 + i * 0.07, ease: [0.22, 1, 0.36, 1] }}
              style={{
                display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px',
                borderTop: i === 0 ? 'none' : '1px solid var(--border)',
              }}
            >
              <CompanyLogo name={s.name} ticker={s.ticker} size={32} decorative />
              {/* "Health 95 (A)" read as 95 of what; the scale goes in the words. */}
              <StockLabel name={s.name} ticker={s.ticker} detail={hs ? `Health score ${hs.score} of 100` : undefined} />
              {q ? (
                <span style={{ textAlign: 'right' }}>
                  <span className="mono" style={{ display: 'block', fontSize: 15, fontWeight: 600, color: 'var(--fg)' }}>${q.price.toFixed(2)}</span>
                  <span className={`mono ${up ? 'up' : 'down'}`} style={{ display: 'block', fontSize: 13 }}>
                    {up ? '▲ +' : '▼ −'}{Math.abs(q.changePercent).toFixed(2)}%{q.stale ? ' last close' : ''}
                  </span>
                </span>
              ) : quotesPending && (
                <span aria-hidden style={{ display: 'grid', gap: 6, justifyItems: 'end' }}>
                  <span style={{ width: 64, height: 14, borderRadius: 4, background: 'var(--border)' }} />
                  <span style={{ width: 44, height: 12, borderRadius: 4, background: 'var(--border)' }} />
                </span>
              )}
            </motion.li>
          );
        })}
        {hiddenCount > 0 && (
          <li style={{ padding: '12px 16px', borderTop: '1px solid var(--border)', fontSize: 13, color: 'var(--fg-dim)', textAlign: 'center' }}>
            +{hiddenCount} more in your watchlist
          </li>
        )}
      </ul>

      {/* What happens next, built from the answers: the alerts chosen, what
          to do first if they invest, and their stocks' real dates this week.
          Icons sit inline with the text so a wrapped line keeps its icon. */}
      <ul style={{ listStyle: 'none', margin: '20px 0 0', padding: 0, display: 'grid', gap: 10, fontSize: 14, lineHeight: 1.5, color: 'var(--fg-muted)' }}>
        <li>
          <AlertIcon size={15} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', marginRight: 8 }} />
          {alertsSentence(alerts)}
        </li>
        {invests === 'yes' && (
          <li>
            <HoldingsIcon size={15} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', marginRight: 8 }} />
            Next, add what you own, so Home follows your real portfolio.
          </li>
        )}
        {events?.map((e) => (
          <motion.li
            key={`${e.kind}-${e.ticker}-${e.date}`}
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          >
            <CalendarIcon size={15} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', marginRight: 8 }} />
            {eventSentence(e, nameOf(e.ticker), today)}
          </motion.li>
        ))}
      </ul>

      <PathPreview goals={goals} level={level} invests={invests} pickCount={picks.length} />
      </div>

      <div className="step-answer step-signup">{signedIn ? <SaveSetupButton /> : <GetStartedSignupForm />}</div>
    </StepShell>
  );
}

const PATH_NAME_KEY: Record<PathId, string> = {
  learn: 'pathNameLearn',
  keep_up: 'pathNameKeepUp',
  research: 'pathNameResearch',
  dividends: 'pathNameDividends',
};
const PREVIEW_STEPS = 2;

/**
 * The Home path this account will start with, from the same definitions and
 * strings as Home's card, so the promise matches what Home shows. English,
 * like every onboarding screen. A watchlist step the picks already cover shows
 * ticked: the first step done before the account even exists.
 */
function PathPreview({ goals, level, invests, pickCount }: { goals?: GoalId[]; level: OnboardingLevel; invests?: InvestAnswer; pickCount: number }) {
  const { t, ready } = useTranslation('discover', { lng: 'en' });
  if (!ready) return null;
  const path = PATH_BY_ID.get(assignPath(goals, level).id)!;
  const steps = visibleSteps(path, invests);
  return (
    <div style={{ marginTop: 20, padding: '14px 16px', borderRadius: 14, border: '1px solid var(--border)', background: 'var(--surface)' }}>
      <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: 'var(--fg)' }}>
        Your path: {t(PATH_NAME_KEY[path.id])}
      </p>
      <ul style={{ listStyle: 'none', margin: '10px 0 0', padding: 0, display: 'grid', gap: 8 }}>
        {steps.slice(0, PREVIEW_STEPS).map((s) => {
          const done = s.signal.kind === 'watchlist' && pickCount >= s.signal.min;
          return (
            <li key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, color: done ? 'var(--fg-dim)' : 'var(--fg-muted)' }}>
              <span
                aria-hidden
                style={{
                  display: 'grid', placeItems: 'center', flexShrink: 0, width: 18, height: 18, borderRadius: 999,
                  border: `1px solid ${done ? 'var(--accent)' : 'var(--border-strong)'}`,
                  background: done ? 'var(--accent)' : 'transparent', color: 'var(--accent-ink)',
                }}
              >
                {done && <CheckIcon size={11} />}
              </span>
              {t(stepKeys(s.id).label)}
              {done && <span className="sr-only"> (done)</span>}
            </li>
          );
        })}
      </ul>
      <p style={{ margin: '10px 0 0', fontSize: 13, color: 'var(--fg-dim)' }}>
        {steps.length} steps, at your own pace. It&apos;s on Home.
      </p>
    </div>
  );
}

/** The account already exists (see /auth/callback): save the choices now and go on to the trial offer. */
function SaveSetupButton() {
  const { user, refresh } = useAuth();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const save = async () => {
    if (!user) return;
    setSaving(true);
    setFailed(false);
    trackEvent('get_started_completed', { signed_in: true });
    // Never throws. On a failure the staged choices stay put, so the button
    // simply retries them; moving on would leave an empty watchlist.
    const ok = await flushPendingOnboardingData(user.id);
    if (!ok) {
      setSaving(false);
      setFailed(true);
      return;
    }
    await refresh();
    // Setup for an account made elsewhere ends where it was headed (setupOr).
    const next = new URLSearchParams(window.location.search).get('next');
    router.replace(next ? `/get-started/trial?next=${encodeURIComponent(next)}` : '/get-started/trial');
  };

  return (
    <div style={{ marginTop: 32 }}>
      {failed && (
        // Same treatment as the signup form's errors (GetStartedSignupForm).
        <div
          role="alert"
          style={{
            marginBottom: 12, padding: '10px 14px', borderRadius: 10, fontSize: 14,
            border: '1px solid oklch(from var(--down) l c h / 0.4)',
            background: 'oklch(from var(--down) l c h / 0.1)', color: 'var(--down)',
          }}
        >
          We couldn&apos;t save your stocks. Check your connection and try again.
        </div>
      )}
      <button type="button" className="btn btn-primary" onClick={save} disabled={saving || !user} aria-busy={saving} style={{ width: '100%', justifyContent: 'center' }}>
        {saving ? 'Saving…' : failed ? 'Try again' : 'Save and continue'}
      </button>
    </div>
  );
}
