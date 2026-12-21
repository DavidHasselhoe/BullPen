import type { SavedGeneration } from '@/app/api/ai/portfolio-builder/history/route';
import { CompanyLogo } from '@/components/company/CompanyLogo';

/** The portfolio's five largest positions as overlapping logos. Decorative: the holdings count beside it says the same thing in words. */
export function HoldingLogoStack({ gen }: { gen: SavedGeneration }) {
  const top = [...gen.portfolio.holdings].sort((a, b) => b.allocation_pct - a.allocation_pct).slice(0, 5);
  if (top.length === 0) return null;
  return (
    <span className="flex shrink-0 items-center -space-x-2" aria-hidden>
      {top.map((h) => (
        <CompanyLogo
          key={h.ticker}
          ticker={h.ticker}
          name={h.company}
          logoUrl={gen.logoMap[h.ticker] ?? undefined}
          size={22}
          className="border border-border/60 bg-card ring-2 ring-card"
        />
      ))}
    </span>
  );
}
