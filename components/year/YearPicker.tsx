'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { CheckIcon } from '@/components/icons/check';
import { PlusIcon } from '@/components/icons/plus';
import { SearchIcon } from '@/components/icons/search';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useHoldings } from '@/hooks/use-holdings';
import { useWatchlist } from '@/hooks/use-watchlist';
import { trackEvent } from '@/lib/analytics/track';
import { STARTER_STOCKS } from '@/lib/onboarding/starter-stocks';
import { cn } from '@/lib/utils';
import { MAX_PICKS, MIN_PICKS, picksSlug } from '@/lib/year/year-story';

type Company = { ticker: string; name: string };

/** /2026: pick 3 to 5 companies. What a signed-in person owns and follows is filled in. */
export function YearPicker({ companies }: { companies: Company[] }) {
  const { t } = useTranslation('year');
  const router = useRouter();
  const { data: holdings } = useHoldings();
  const { data: watchlist } = useWatchlist();
  const [edited, setEdited] = useState<string[] | null>(null);
  const [query, setQuery] = useState('');

  const byTicker = new Map(companies.map((c) => [c.ticker, c]));
  const covered = (tickers: string[]) => [...new Set(tickers)].filter((x) => byTicker.has(x));
  const mine = covered([...(holdings ?? []), ...(watchlist ?? [])].map((x) => x.symbol.toUpperCase()));
  const picks = edited ?? mine.slice(0, MAX_PICKS);
  const full = picks.length >= MAX_PICKS;

  // A fixed order, so a tile never moves when tapped. Only a pick found by search is added, in front.
  const base = covered([...mine, ...STARTER_STOCKS.map((s) => s.ticker)]).slice(0, 12);
  const q = query.trim().toLowerCase();
  const shown = q
    ? companies
        .filter((c) => c.ticker.toLowerCase().startsWith(q) || c.name.toLowerCase().includes(q))
        // "ko" means Coca-Cola before Kohl's.
        .sort((a, b) => Number(b.ticker.toLowerCase() === q) - Number(a.ticker.toLowerCase() === q))
        .slice(0, 10)
    : covered([...picks.filter((p) => !base.includes(p)), ...base]).map((x) => byTicker.get(x)!);

  const toggle = (ticker: string) => {
    setEdited(picks.includes(ticker) ? picks.filter((p) => p !== ticker) : [...picks, ticker]);
    setQuery('');
  };

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <h1 className="text-2xl font-bold tracking-tight text-balance sm:text-3xl">{t('pickTitle')}</h1>
      <p className="mt-2 text-base text-muted-foreground">{t('pickIntro')}</p>

      <label className="relative mt-6 block">
        <span className="sr-only">{t('searchLabel')}</span>
        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('searchLabel')} autoComplete="off" className="h-11 pl-9" />
      </label>

      <div className="mt-4 flex items-center justify-between gap-4">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {picks.length < MIN_PICKS ? t('pickMore', { picked: picks.length, min: MIN_PICKS }) : t('picked', { picked: picks.length, max: MAX_PICKS })}
        </p>
        <Button
          className="h-11 shrink-0"
          disabled={picks.length < MIN_PICKS}
          onClick={() => {
            trackEvent('year_story_created', { count: picks.length, prefilled: edited === null });
            router.push(`/2026/${picksSlug(picks)}`);
          }}
        >
          {t('seeYear')}
        </Button>
      </div>

      <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {shown.map((c) => {
          const on = picks.includes(c.ticker);
          return (
            <li key={c.ticker}>
              <button
                type="button"
                onClick={() => toggle(c.ticker)}
                aria-pressed={on}
                disabled={full && !on}
                className={cn(
                  'flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  on ? 'border-foreground/40 bg-muted/50' : 'border-border/60 enabled:hover:border-border enabled:hover:bg-muted/30',
                )}
              >
                <CompanyLogo ticker={c.ticker} name={c.name} size={28} decorative />
                <span className="min-w-0 flex-1">
                  {/* clamp-ok: a company name in a tile; the full name is in the title */}
                  <span className="block truncate text-sm font-semibold" title={c.name}>{c.name}</span>
                  <span className="block text-xs text-muted-foreground">{c.ticker}</span>
                </span>
                <span
                  aria-hidden
                  className={cn('flex size-6 shrink-0 items-center justify-center rounded-full border', on ? 'border-foreground bg-foreground text-background' : 'border-border text-muted-foreground')}
                >
                  {on ? <CheckIcon className="size-3.5" strokeWidth={3} /> : <PlusIcon className="size-3.5" />}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {q && shown.length === 0 && <p className="mt-3 text-sm text-muted-foreground">{t('noResults')}</p>}
    </main>
  );
}
