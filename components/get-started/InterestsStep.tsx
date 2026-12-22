'use client';

import { CheckIcon } from '@/components/icons/check';
import { INTERESTS } from '@/lib/onboarding/interests';
import { StepHeadline, StepShell } from './StepShell';

/**
 * "What are you into?" Optional chips, right before the pick step they shape:
 * each one adds a list of well-known names in that area to the next screen,
 * so the payoff is visible one tap later. Skip keeps today's single list.
 */
export function InterestsStep({
  value,
  onChange,
  onContinue,
  onBack,
  stepIndex,
  totalSteps,
}: {
  value: string[];
  onChange: (interests: string[]) => void;
  onContinue: () => void;
  onBack: () => void;
  stepIndex: number;
  totalSteps: number;
}) {
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);

  return (
    <StepShell stepIndex={stepIndex} totalSteps={totalSteps} onBack={onBack}>
      <div className="step-ask">
      <StepHeadline text="What are you into?" />
      <p style={{ margin: '0 0 28px', textAlign: 'center', fontSize: 15, color: 'var(--fg-muted)', textWrap: 'balance' }}>
        Pick any. Next, you&apos;ll see well-known names from each to choose from.
      </p>
      </div>
      <div className="step-answer">
      <div role="group" aria-label="Interests" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 10 }}>
        {INTERESTS.map((interest) => {
          const selected = value.includes(interest.id);
          return (
            <button
              key={interest.id}
              type="button"
              onClick={() => toggle(interest.id)}
              aria-pressed={selected}
              style={{
                // Unpicked chips pad for the check (14px + 8px gap) so picking one never reflows the row.
                display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44, padding: selected ? '0 18px' : '0 29px',
                borderRadius: 999, cursor: 'pointer', fontSize: 15, fontWeight: 500, color: 'var(--fg)',
                border: `1px solid ${selected ? 'var(--accent)' : 'var(--border)'}`,
                background: selected ? 'var(--accent-soft)' : 'var(--surface)',
                transition: 'border-color 180ms cubic-bezier(0.22,1,0.36,1), background 180ms cubic-bezier(0.22,1,0.36,1)',
              }}
            >
              {selected && <CheckIcon size={14} aria-hidden style={{ color: 'var(--accent)' }} />}
              {interest.label}
            </button>
          );
        })}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, marginTop: 32 }}>
        <button
          type="button"
          className="btn btn-primary"
          onClick={onContinue}
          disabled={value.length === 0}
          style={{ width: '100%', justifyContent: 'center' }}
        >
          {value.length === 0 ? 'Pick at least one' : 'Continue'}
        </button>
        <button type="button" className="onboarding-skip" onClick={() => { onChange([]); onContinue(); }}>
          Skip for now
        </button>
      </div>
      </div>
    </StepShell>
  );
}
