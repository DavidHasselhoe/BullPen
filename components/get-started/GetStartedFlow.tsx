'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { AnimatePresence } from 'framer-motion';
import { trackEvent } from '@/lib/analytics/track';
import { isDarkTheme } from '@/components/theme/theme-choice';
import {
  clearDraft,
  DEFAULT_ALERTS,
  readDraft,
  saveDraft,
  savePendingOnboarding,
  type OnboardingDraft,
} from '@/lib/onboarding/pending-onboarding';
import { GoalStep } from './GoalStep';
import { ExperienceStep } from './ExperienceStep';
import { InterestsStep } from './InterestsStep';
import { PickStocksStep } from './PickStocksStep';
import { InvestStep } from './InvestStep';
import { AlertsStep } from './AlertsStep';
import { PreviewStep } from './PreviewStep';

/** The screens here, in order. The trial offer at /get-started/trial is one more. */
const STEP_KEYS = ['goals', 'experience', 'interests', 'pick_stocks', 'invests', 'alerts', 'preview'] as const;
type StepKey = (typeof STEP_KEYS)[number];

/** Screens here plus the trial offer, for the progress bar. */
export const TOTAL_STEPS = STEP_KEYS.length + 1;

/**
 * Root class for the onboarding screens (here and /get-started/trial). Light,
 * like the landing page they come from, unless the account saved dark in
 * Settings (same rule as the app, isDarkTheme). landing-force-light keeps the
 * shared shadcn pieces (signup form, logos, trial timeline) light even if
 * <html> is still dark for a moment before ThemeProvider settles.
 */
export function onboardingRootClass(settings: unknown): string {
  return `bullpen-landing-root onboarding ${isDarkTheme(settings) ? 'dark' : 'landing-light-preview landing-force-light'}`;
}

const noopSubscribe = () => () => {};

/**
 * The steps restore a saved draft from sessionStorage, which the server can't
 * see. Since the server knows who is signed in, it renders this page's flow
 * for signed-in setup (?setup=1), so it drew step 1 while a reload mid-flow
 * restored step 3: a hydration mismatch. Rendering the steps only in the
 * browser keeps the draft read out of the server pass.
 */
export function GetStartedFlow(props: { signedIn?: boolean }) {
  const inBrowser = useSyncExternalStore(noopSubscribe, () => true, () => false);
  return inBrowser ? <Flow {...props} /> : null;
}

function Flow({ signedIn = false }: { signedIn?: boolean }) {
  const [step, setStep] = useState<number>(() => {
    const i = STEP_KEYS.indexOf(readDraft()?.stepKey as StepKey);
    return i >= 0 ? i : 0;
  });
  const [draft, setDraft] = useState<OnboardingDraft>(
    () => readDraft()?.draft ?? { picks: [], alerts: DEFAULT_ALERTS }
  );
  const go = (key: StepKey) => setStep(STEP_KEYS.indexOf(key));
  const answered = (key: StepKey, value: string) =>
    trackEvent('get_started_step_answered', { step_key: key, step_number: STEP_KEYS.indexOf(key) + 1, value });

  useEffect(() => {
    saveDraft(STEP_KEYS[step], draft);
  }, [step, draft]);

  useEffect(() => {
    trackEvent('get_started_step_viewed', { step_key: STEP_KEYS[step], step_number: step + 1 });
  }, [step]);

  // Reaching the preview means every choice is made: stage it for the
  // post-signup flush and drop the draft.
  useEffect(() => {
    if (STEP_KEYS[step] !== 'preview' || !draft.level) return;
    savePendingOnboarding({
      level: draft.level,
      picks: draft.picks,
      alerts: draft.alerts,
      invests: draft.invests,
      ...(draft.goals?.length && { goals: draft.goals }),
      ...(draft.interests?.length && { interests: draft.interests }),
    });
    clearDraft();
  }, [step, draft]);

  // A resumed draft can predate a required choice: no level can't render the
  // later screens, and no picks would preview an empty list.
  const at = (key: StepKey) => STEP_KEYS.indexOf(key);
  const safeStep =
    step > at('experience') && !draft.level ? at('experience')
    : step > at('pick_stocks') && draft.picks.length === 0 ? at('pick_stocks')
    : step;
  const key = STEP_KEYS[safeStep];
  const shared = { stepIndex: safeStep, totalSteps: TOTAL_STEPS };

  return (
    <div className="onboarding-body" style={{ padding: '80px 0' }}>
      <div className="wrap">
        {/* Fires only on a step change, after the old screen leaves. Without it
            the next screen opened at the old scroll offset (alerts arrived on
            its Continue button, its explanation off screen), and keyboard and
            screen-reader focus stayed on a button that no longer exists. */}
        <AnimatePresence
          mode="wait"
          onExitComplete={() => {
            document.querySelector('.app-scroll')?.scrollTo(0, 0);
            window.scrollTo(0, 0);
            requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-step-heading]')?.focus({ preventScroll: true }));
          }}
        >
          {key === 'goals' && (
            <GoalStep
              key="goals"
              {...shared}
              value={draft.goals ?? []}
              onChange={(goals) => setDraft((d) => ({ ...d, goals }))}
              onContinue={() => {
                answered('goals', (draft.goals ?? []).join(',') || 'skipped');
                go('experience');
              }}
            />
          )}
          {key === 'experience' && (
            <ExperienceStep
              key="experience"
              {...shared}
              value={draft.level}
              onBack={() => go('goals')}
              onSelect={(level) => {
                answered('experience', level);
                setDraft((d) => ({ ...d, level }));
                go('interests');
              }}
            />
          )}
          {key === 'interests' && (
            <InterestsStep
              key="interests"
              {...shared}
              value={draft.interests ?? []}
              onChange={(interests) => setDraft((d) => ({ ...d, interests }))}
              onBack={() => go('experience')}
              onContinue={() => {
                answered('interests', (draft.interests ?? []).join(',') || 'skipped');
                go('pick_stocks');
              }}
            />
          )}
          {key === 'pick_stocks' && (
            <PickStocksStep
              key="pick_stocks"
              {...shared}
              picks={draft.picks}
              interests={draft.interests}
              onChange={(picks) => setDraft((d) => ({ ...d, picks }))}
              onBack={() => go('interests')}
              onContinue={() => {
                trackEvent('stocks_picked', { count: draft.picks.length });
                go('invests');
              }}
            />
          )}
          {key === 'invests' && (
            <InvestStep
              key="invests"
              {...shared}
              value={draft.invests}
              onBack={() => go('pick_stocks')}
              onSelect={(invests) => {
                answered('invests', invests);
                setDraft((d) => ({ ...d, invests }));
                go('alerts');
              }}
            />
          )}
          {key === 'alerts' && (
            <AlertsStep
              key="alerts"
              {...shared}
              alerts={draft.alerts}
              onChange={(alerts) => setDraft((d) => ({ ...d, alerts }))}
              onBack={() => go('invests')}
              onContinue={() => {
                trackEvent('alerts_chosen', { ...draft.alerts });
                go('preview');
              }}
            />
          )}
          {key === 'preview' && draft.level && (
            <PreviewStep
              key="preview"
              {...shared}
              picks={draft.picks}
              alerts={draft.alerts}
              invests={draft.invests}
              goals={draft.goals}
              level={draft.level}
              onBack={() => go('alerts')}
              signedIn={signedIn}
            />
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
