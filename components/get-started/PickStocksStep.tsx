'use client';

import { useState } from 'react';
import { CheckIcon } from '@/components/icons/check';
import { PlusIcon } from '@/components/icons/plus';
import { SearchIcon } from '@/components/icons/search';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { useInstantSearch } from '@/hooks/use-symbol-index';
import { STARTER_STOCKS } from '@/lib/onboarding/starter-stocks';
import { INTEREST_BY_ID } from '@/lib/onboarding/interests';
import type { StockPick } from '@/lib/onboarding/pending-onboarding';
import { StepHeadline, StepShell, StockLabel } from './StepShell';

const MAX_PICKS = 20;

export function PickStocksStep({
  picks,
  interests = [],
  onChange,
  onContinue,
  onBack,
  stepIndex,
  totalSteps,
}: {
  picks: StockPick[];
  /** Chips from the step before: each adds a "Popular in ..." list above the general one. */
  interests?: string[];
  onChange: (picks: StockPick[]) => void;
  onContinue: () => void;
  onBack: () => void;
  stepIndex: number;
  totalSteps: number;
}) {
  const [query, setQuery] = useState('');
  const { results } = useInstantSearch(query, 6);
  const picked = new Set(picks.map((p) => p.ticker));

  const toggle = (pick: StockPick) => {
    if (picked.has(pick.ticker)) onChange(picks.filter((p) => p.ticker !== pick.ticker));
    else if (picks.length < MAX_PICKS) onChange([...picks, pick]);
  };

  const searching = query.trim().length > 0;
  // One list per interest chip, then the general starting points. A name
  // shows once, in the first list that has it.
  const seen = new Set<string>();
  const once = (items: StockPick[]) => items.filter((s) => !seen.has(s.ticker) && seen.add(s.ticker));
  const suggested = [
    ...interests.flatMap((id) => {
      const interest = INTEREST_BY_ID.get(id);
      return interest ? [{ label: interest.listLabel, items: interest.picks }] : [];
    }),
    { label: interests.length > 0 ? 'More popular names' : 'Popular starting points', items: STARTER_STOCKS },
  ];
  const allSuggested = new Set(suggested.flatMap((g) => g.items.map((s) => s.ticker)));
  // Stocks picked through search aren't in the suggestions, so they lead once
  // the search is cleared. Otherwise a pick would vanish from view with no way
  // to see or undo it.
  const extraPicks = picks.filter((p) => !allSuggested.has(p.ticker));
  const groups: { label: string; items: StockPick[] }[] = searching
    ? [{ label: 'Results', items: results.map((r) => ({ ticker: r.ticker, name: r.name })) }]
    : [{ label: 'Your picks', items: extraPicks }, ...suggested]
        .map((g) => ({ ...g, items: once(g.items) }))
        .filter((g) => g.items.length > 0);

  return (
    <StepShell stepIndex={stepIndex} totalSteps={totalSteps} onBack={onBack}>
      <div className="step-ask">
      <StepHeadline text="Pick stocks you own or follow" />
      <p style={{ margin: '0 0 24px', textAlign: 'center', fontSize: 15, color: 'var(--fg-muted)' }}>
        We&apos;ll add them to your watchlist. Pick a few: the more you follow, the more Home and your alerts have to tell you.
      </p>
      </div>
      <div className="step-answer">

      <label style={{ position: 'relative', display: 'block' }}>
        <span className="sr-only">Search for a stock or ETF</span>
        <SearchIcon size={16} aria-hidden style={{ position: 'absolute', left: 14, top: 14, color: 'var(--fg-dim)' }} />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search for a company or fund, like Apple"
          autoComplete="off"
          style={{
            width: '100%', height: 44, padding: '0 14px 0 40px', borderRadius: 12, fontSize: 15,
            border: '1px solid var(--border-strong)', background: 'var(--surface)', color: 'var(--fg)',
          }}
        />
      </label>

      {picks.length >= MAX_PICKS && (
        <p role="status" style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--fg-muted)' }}>
          That&apos;s {MAX_PICKS}, the most for now. You can add more from your watchlist later.
        </p>
      )}
      {searching && results.length === 0 && (
        <p role="status" style={{ margin: '0 0 10px', fontSize: 14, color: 'var(--fg-muted)' }}>
          No match for &ldquo;{query.trim()}&rdquo;. Try the company&apos;s name, like Apple or Coca-Cola.
        </p>
      )}
      {groups.map((group) => (
      <section key={group.label} aria-label={group.label}>
      <h2 style={{ margin: '20px 0 10px', fontSize: 13, fontWeight: 600, color: 'var(--fg-dim)' }}>{group.label}</h2>
      <div className="pick-grid" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {group.items.map((s) => {
          const isPicked = picked.has(s.ticker);
          return (
            <button
              key={s.ticker}
              type="button"
              onClick={() => toggle(s)}
              aria-pressed={isPicked}
              style={{
                display: 'flex', alignItems: 'center', gap: 12, width: '100%', minHeight: 52, padding: '8px 14px',
                borderRadius: 12, textAlign: 'left', cursor: 'pointer', color: 'var(--fg)',
                border: `1px solid ${isPicked ? 'var(--accent)' : 'var(--border)'}`,
                background: isPicked ? 'var(--accent-soft)' : 'var(--surface)',
                transition: 'border-color 180ms cubic-bezier(0.22,1,0.36,1), background 180ms cubic-bezier(0.22,1,0.36,1)',
              }}
            >
              <CompanyLogo name={s.name} ticker={s.ticker} size={28} decorative />
              {/* Name first: beginners know Apple, not AAPL (DESIGN.md Name-First Rule). */}
              <StockLabel name={s.name} ticker={s.ticker} />
              {isPicked
                ? <CheckIcon size={16} aria-hidden style={{ color: 'var(--accent)' }} />
                : <PlusIcon size={16} aria-hidden style={{ color: 'var(--fg-dim)' }} />}
            </button>
          );
        })}
      </div>
      </section>
      ))}

      {/* Pinned to the bottom of the screen: below eleven suggestions it sat
          ~320px under the fold on a phone, so its live count was the one
          piece of feedback a pick produced and nobody could see it. */}
      <div
        style={{
          position: 'sticky', bottom: 0, marginTop: 8, paddingTop: 24,
          paddingBottom: 'max(16px, env(safe-area-inset-bottom))',
          background: 'linear-gradient(to bottom, transparent, var(--bg) 40%)',
        }}
      >
        {/* No skip: with an empty watchlist the morning email has nothing
            personal to say, and the email is what brings people back. */}
        <button
          type="button"
          className="btn btn-primary"
          onClick={onContinue}
          disabled={picks.length === 0}
          style={{ width: '100%', justifyContent: 'center' }}
        >
          {picks.length > 0 ? `Continue with ${picks.length} ${picks.length === 1 ? 'stock' : 'stocks'}` : 'Pick at least one stock'}
        </button>
      </div>
      </div>
    </StepShell>
  );
}
