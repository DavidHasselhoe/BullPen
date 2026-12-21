'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { chev, slot } from '@/components/screener-next/parts';
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useInstantSearch } from '@/hooks/use-symbol-index';
import { compareHref } from '@/lib/compare/popular-pairs';
import { displayCompanyName } from '@/lib/market-data/company-name';
import { cn } from '@/lib/utils';

export interface Picked { ticker: string; name: string; logo_url?: string | null }

export const MIN_COMPANIES = 2;
const MAX_COMPANIES = 5;

/**
 * "Compare [Coca-Cola] with [PepsiCo] [Add another]". Every bracket is a button
 * that opens the company search, and a pick goes straight to the new answer:
 * the address holds who is compared, so back and share both work.
 */
export function CompareSentence({ companies }: { companies: Picked[] }) {
  const { t } = useTranslation('tools');
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (tickers: string[]) => start(() => router.push(compareHref(tickers)));
  const tickers = companies.map((c) => c.ticker);
  const empty = Math.max(0, MIN_COMPANIES - companies.length);

  return (
    <div
      className={cn('mt-5 flex flex-wrap items-center gap-2.5 text-[17px] text-(--body) transition-opacity duration-150 sm:mt-7 sm:text-lg', pending && 'opacity-60')}
      aria-busy={pending}
    >
      <span>{t('cmpNextCompare')}</span>
      {companies.map((c, i) => (
        <Bracket
          key={c.ticker}
          before={i === 1 ? t('cmpNextWith') : i > 1 ? t('cmpNextAnd') : null}
          label={t('cmpNextChange', { name: c.name })}
          taken={tickers}
          onPick={(ticker) => go(tickers.map((x) => (x === c.ticker ? ticker : x)))}
          onRemove={companies.length > MIN_COMPANIES ? () => go(tickers.filter((x) => x !== c.ticker)) : undefined}
          removeLabel={t('cmpNextRemove', { name: c.name })}
        >
          <CompanyLogo name={c.name} ticker={c.ticker} logoUrl={c.logo_url ?? null} size={24} className="shrink-0" />
          {c.name}
          {chev}
        </Bracket>
      ))}
      {Array.from({ length: empty }, (_, i) => (
        <Bracket
          key={`empty-${i}`}
          before={companies.length + i === 1 ? t('cmpNextWith') : null}
          taken={tickers}
          // The second bracket waits for the first: one pick at a time.
          disabled={i > 0}
          onPick={(ticker) => go([...tickers, ticker])}
        >
          {t(companies.length + i > 0 ? 'cmpNextPickSecond' : 'cmpNextPick')}
          {chev}
        </Bracket>
      ))}
      {empty === 0 && companies.length < MAX_COMPANIES && (
        <Bracket dashed taken={tickers} onPick={(ticker) => go([...tickers, ticker])}>{t('cmpNextAdd')}</Bracket>
      )}
    </div>
  );
}

/** One bracket and the company search it opens. Also Deep Dive's "What should I know about [a company]". */
export function Bracket({ before, label, taken, dashed, disabled, onPick, onRemove, removeLabel, children }: {
  before?: ReactNode;
  label?: string;
  taken: string[];
  dashed?: boolean;
  disabled?: boolean;
  onPick: (ticker: string) => void;
  onRemove?: () => void;
  removeLabel?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation('tools');
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const { results, isLoading } = useInstantSearch(query, 8);
  const found = results.filter((r) => !taken.includes(r.ticker));
  const typed = query.trim().length > 0;
  const close = () => { setOpen(false); setQuery(''); };

  return (
    <span className="inline-flex max-w-full items-center gap-2.5">
      {before && <span>{before}</span>}
      <Popover open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
        <PopoverTrigger
          aria-label={label}
          disabled={disabled}
          className={cn(slot, 'min-h-11 min-w-0 gap-2 text-left disabled:opacity-60', dashed && 'border-dashed bg-transparent text-[15px] sm:text-[15px]')}
        >
          {children}
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[min(22rem,calc(100vw-2rem))] p-0">
          {/* shouldFilter={false}: the results arrive ranked, and cmdk's own sort buried NVIDIA under its ETFs. */}
          <Command shouldFilter={false}>
            <CommandInput placeholder={t('compareSearchPlaceholder')} value={query} onValueChange={setQuery} />
            <CommandList>
              {typed && found.length > 0 && (
                <CommandGroup>
                  {found.map((r) => (
                    <CommandItem key={r.ticker} value={r.ticker} onSelect={() => { close(); onPick(r.ticker); }} className="flex min-h-11 items-center gap-3">
                      <CompanyLogo name={r.name} ticker={r.ticker} logoUrl={r.logo_url ?? null} size={28} className="shrink-0" />
                      <span className="min-w-0 flex-1">
                        {/* clamp-ok: a company name in a search list */}
                        <span className="block truncate text-sm font-medium" title={r.name}>{displayCompanyName(r.name, r.ticker)}</span>
                        <span className="block text-xs text-muted-foreground">{r.ticker}</span>
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {(!typed || found.length === 0) && (
                <p className="px-4 py-5 text-sm text-muted-foreground" role="status">
                  {!typed ? t('cmpNextSearchHint') : isLoading ? t('compareSearching') : results.length ? t('compareAllSelected') : t('compareNoCompaniesFound')}
                </p>
              )}
            </CommandList>
          </Command>
          {onRemove && (
            <div className="border-t border-border p-1.5">
              <button type="button" onClick={() => { close(); onRemove(); }} className="flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm transition-colors hover:bg-muted">
                {removeLabel}
              </button>
            </div>
          )}
        </PopoverContent>
      </Popover>
    </span>
  );
}
