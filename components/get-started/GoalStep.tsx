'use client';

import { CheckIcon } from '@/components/icons/check';
import { GOALS, MAX_GOALS, type GoalId } from '@/lib/path/paths';
import { StepHeadline, StepShell } from './StepShell';

/**
 * "What brings you here?" The first screen: the easiest, most personal
 * answer, and it frames the rest. Up to 2, in pick order. The first sets the
 * path on Home (lib/path/paths.ts), the second becomes the path offered after
 * it. Skippable: with no goal the path follows the experience answer.
 *
 * Goals are uses of BullPen, never investment objectives, so this is not a
 * suitability question (learning-path plan, section 5).
 */
export function GoalStep({
  value,
  onChange,
  onContinue,
  stepIndex,
  totalSteps,
}: {
  value: GoalId[];
  onChange: (goals: GoalId[]) => void;
  onContinue: () => void;
  stepIndex: number;
  totalSteps: number;
}) {
  const full = value.length >= MAX_GOALS;
  const toggle = (id: GoalId) => {
    if (value.includes(id)) onChange(value.filter((g) => g !== id));
    else if (!full) onChange([...value, id]);
  };

  return (
    <StepShell stepIndex={stepIndex} totalSteps={totalSteps}>
      <div className="step-ask">
      <StepHeadline text="What brings you to BullPen?" />
      <p style={{ margin: '0 0 28px', textAlign: 'center', fontSize: 15, color: 'var(--fg-muted)', textWrap: 'balance' }}>
        Pick up to two. Your first pick becomes your path on Home.
      </p>
      </div>
      <div className="step-answer">
      <div role="group" aria-label="Goals" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {GOALS.map((goal) => {
          const order = value.indexOf(goal.id);
          const selected = order >= 0;
          const blocked = full && !selected;
          return (
            <button
              key={goal.id}
              type="button"
              onClick={() => toggle(goal.id)}
              aria-pressed={selected}
              aria-disabled={blocked || undefined}
              style={{
                display: 'flex', alignItems: 'center', gap: 14, width: '100%', textAlign: 'left',
                padding: '16px 20px', borderRadius: 14, cursor: blocked ? 'default' : 'pointer', color: 'var(--fg)',
                border: `1px solid ${selected ? 'var(--accent)' : 'var(--border)'}`,
                background: selected ? 'var(--accent-soft)' : 'var(--surface)',
                opacity: blocked ? 0.55 : 1,
                transition: 'border-color 180ms cubic-bezier(0.22,1,0.36,1), background 180ms cubic-bezier(0.22,1,0.36,1), opacity 180ms cubic-bezier(0.22,1,0.36,1)',
              }}
            >
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ fontSize: 17, fontWeight: 600 }}>{goal.label}</span>
                <span style={{ fontSize: 13, color: 'var(--fg-dim)', lineHeight: 1.5 }}>{goal.sub}</span>
              </span>
              <span
                aria-hidden
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                  width: 24, height: 24, borderRadius: 999, fontSize: 12, fontWeight: 700,
                  border: `1px solid ${selected ? 'var(--accent)' : 'var(--border-strong)'}`,
                  background: selected ? 'var(--accent)' : 'transparent',
                  color: selected ? 'var(--accent-ink)' : 'transparent',
                }}
              >
                {/* The number says which one sets the path; a single pick needs no number. */}
                {selected && (value.length > 1 ? order + 1 : <CheckIcon size={14} />)}
              </span>
            </button>
          );
        })}
      </div>
      <p role="status" style={{ minHeight: 18, margin: '12px 0 0', fontSize: 13, color: 'var(--fg-dim)', textAlign: 'center' }}>
        {full ? "That's two. Tap one again to change it." : ''}
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, marginTop: 16 }}>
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
