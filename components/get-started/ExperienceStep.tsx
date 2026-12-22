'use client';

import { getGlossaryEntry } from '@/lib/finance/glossary';
import type { OnboardingLevel } from '@/lib/onboarding/pending-onboarding';
import { StepHeadline, StepShell } from './StepShell';

/**
 * The experience question, and the one that visibly changes the app. Each card
 * says who it is for, then how a metric will read at that level: the same
 * glossary entry TermTooltip uses, so it can't drift from the real UI.
 * Beginner and intermediate both get the plain label (useExperienceLevel);
 * they differ in how much Bull explains. No example number is shown: a
 * figure that belongs to no company would be a synthetic number.
 */
export function ExperienceStep({
  value,
  onSelect,
  onBack,
  stepIndex,
  totalSteps,
}: {
  value?: OnboardingLevel;
  onSelect: (level: OnboardingLevel) => void;
  onBack?: () => void;
  stepIndex: number;
  totalSteps: number;
}) {
  const plain = getGlossaryEntry('P/E')?.plainLabel ?? 'Price vs Earnings';
  const options: { level: OnboardingLevel; title: string; who: string; sample: string; note: string }[] = [
    {
      level: 'beginner',
      title: 'New to investing',
      who: "I'm just getting started.",
      sample: plain,
      note: 'Plain English, and Bull explains every term.',
    },
    {
      level: 'intermediate',
      title: 'I know the basics',
      who: "I've bought a few stocks or funds.",
      sample: plain,
      note: 'Plain English, with fewer basics from Bull.',
    },
    {
      level: 'advanced',
      title: 'Experienced',
      who: 'I read financial statements and know my ratios.',
      sample: 'P/E (TTM)',
      note: 'Market terms, every metric and chart indicator.',
    },
  ];

  return (
    <StepShell stepIndex={stepIndex} totalSteps={totalSteps} onBack={onBack}>
      <div className="step-ask">
      <StepHeadline text="How much investing experience do you have?" />
      <p style={{ margin: '0 0 28px', textAlign: 'center', fontSize: 15, color: 'var(--fg-muted)', textWrap: 'balance' }}>
        BullPen matches its wording to you. Here is how one number will read.
      </p>
      </div>
      <div className="step-answer">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {options.map((opt) => {
          const selected = value === opt.level;
          return (
            <button
              key={opt.level}
              type="button"
              onClick={() => onSelect(opt.level)}
              aria-pressed={selected}
              style={{
                display: 'flex', flexDirection: 'column', gap: 4, width: '100%', textAlign: 'left',
                padding: '16px 20px', borderRadius: 14, cursor: 'pointer', color: 'var(--fg)',
                border: `1px solid ${selected ? 'var(--accent)' : 'var(--border)'}`,
                background: selected ? 'var(--accent-soft)' : 'var(--surface)',
                transition: 'border-color 180ms cubic-bezier(0.22,1,0.36,1), background 180ms cubic-bezier(0.22,1,0.36,1)',
              }}
            >
              <span style={{ fontSize: 17, fontWeight: 600 }}>{opt.title}</span>
              <span style={{ fontSize: 13, color: 'var(--fg-dim)', lineHeight: 1.5 }}>{opt.who}</span>
              <span style={{ marginTop: 6, fontSize: 13, color: 'var(--fg-muted)', lineHeight: 1.5 }}>
                You&apos;ll see <span style={{ fontWeight: 600, color: 'var(--fg)' }}>{opt.sample}</span>. {opt.note}
              </span>
            </button>
          );
        })}
      </div>
      <p style={{ marginTop: 16, fontSize: 12, color: 'var(--fg-dim)', textAlign: 'center' }}>
        You can change this anytime in Settings.
      </p>
      </div>
    </StepShell>
  );
}
