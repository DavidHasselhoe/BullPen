'use client';

import { useState } from 'react';
import { CheckIcon } from '@/components/icons/check';
import { PlusIcon } from '@/components/icons/plus';
import { SearchIcon } from '@/components/icons/search';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { useInstantSearch } from '@/hooks/use-symbol-index';
import { STARTER_STOCKS } from '@/lib/onboarding/starter-stocks';
import type { StockPick } from '@/lib/onboarding/pending-onboarding';
import { StepHeadline, StepShell, StockLabel } from './StepShell';

const MAX_PICKS = 20;

export function PickStocksStep({
  picks,
  onChange,
  onContinue,
  onBack,
  stepIndex,
  totalSteps,
}: {
  picks: StockPick[];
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
  // Stocks picked through search aren't in the suggestions, so they lead the
  // list once the search is cleared. Otherwise a pick would vanish from view
  // with no way to see or undo it.
  const extraPicks = picks.filter((p) => !STARTER_STOCKS.some((s) => s.ticker === p.ticker));
  const list: StockPick[] = searching
    ? results.map((r) => ({ ticker: r.ticker, name: r.name }))
    : [...extraPicks, ...STARTER_STOCKS];
  const listLabel = searching ? 'Results' : extraPicks.length > 0 ? 'Your picks and popular choices' : 'Popular starting points';

  return (
    <StepShell stepIndex={stepIndex} totalSteps={totalSteps} onBack={onBack}>
      <StepHeadline text="Pick stocks you own or follow" />
      <p style={{ margin: '0 0 24px', textAlign: 'center', fontSize: 15, color: 'var(--fg-muted)' }}>
        We&apos;ll add them to your watchlist. Pick a few: the more you follow, the more Home and your alerts have to tell you.
      </p>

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

      <p style={{ margin: '20px 0 10px', fontSize: 13, fontWeight: 600, color: 'var(--fg-dim)' }}>{listLabel}</p>
      {picks.length >= MAX_PICKS && (
        <p role="status" style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--fg-muted)' }}>
          That&apos;s {MAX_PICKS}, the most for now. You can add more from your watchlist later.
        </p>
      )}
      {searching && list.length === 0 && (
        <p role="status" style={{ margin: '0 0 10px', fontSize: 14, color: 'var(--fg-muted)' }}>
          No match for &ldquo;{query.trim()}&rdquo;. Try the company&apos;s name, like Apple or Coca-Cola.
        </p>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {list.map((s) => {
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
    </StepShell>
  );
}
