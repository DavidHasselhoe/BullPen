'use client';

import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { BullAiIcon } from '@/components/ai/BullAiIcon';
import { CloseIcon } from '@/components/icons/close';
import { RangeFilter, SectorFilter, getRanges, type ScreenerFilterValues } from '@/components/screener/ScreenerFilters';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { SORTS, conditions, sortKeyOf, type Cond, type CondId } from '@/lib/screener/sentence';
import { cn } from '@/lib/utils';

export type Sort = [string, 'asc' | 'desc'];

const slot =
  'hn-hit inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-3 align-middle text-[17px] leading-tight text-foreground transition-colors hover:border-muted-foreground aria-expanded:border-foreground sm:text-lg';
const chev = (
  <svg viewBox="0 0 16 16" aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4.5 6.5 8 10l3.5-3.5" /></svg>
);
const pop = 'w-[min(20rem,calc(100vw-2rem))] p-4';
const GROUPS: CondId[] = ['sector', 'health', 'divYield', 'revenueGrowth', 'profitMargin', 'pe', 'pb', 'marketCap', 'beta', 'week52'];

interface Props {
  filters: ScreenerFilterValues;
  sectors: string[];
  industries: string[];
  onChange: (next: ScreenerFilterValues) => void;
  scope: string;
  scopes: string[];
  onScope: (scope: string) => void;
  sort: Sort;
  /** The column's name, for a sort picked from the table's own headers. */
  sortColumn: string;
  onSort: (sort: Sort) => void;
}

/** "Companies in [the S&P 500] that [pay at least 2.5% a year] and [are in good health] [+ Add], [highest pay first]." Every bracket is a button that opens its editor. */
export function Sentence({ filters, sectors, industries, onChange, scope, scopes, onScope, sort, sortColumn, onSort }: Props) {
  const { t } = useTranslation('tools');
  const conds = conditions(filters as unknown as Record<string, string>);
  const sortKey = sortKeyOf(sort);

  return (
    <p className="max-w-[960px] text-pretty text-lg leading-[2.6] text-(--body) sm:text-xl sm:leading-[2.4]">
      {t('scrNextSentenceStart')}{' '}
      <Pick label={t('scrNextScopeLabel')} text={t(`scrNextScope_${scope}`)}>
        {(close) => scopes.map((s) => (
          <Option key={s} on={s === scope} onClick={() => { onScope(s); close(); }}>{t(`scrNextScope_${s}`)}</Option>
        ))}
      </Pick>{' '}
      {conds.length > 0 && <>{t('scrNextThat')}{' '}</>}
      {conds.map((c, i) => (
        <span key={c.id}>
          {i > 0 && <>{t('scrNextAnd')}{' '}</>}
          <CondSlot cond={c} filters={filters} sectors={sectors} industries={industries} onChange={onChange} />{' '}
        </span>
      ))}
      <AddSlot active={conds.map((c) => c.id)} filters={filters} sectors={sectors} industries={industries} onChange={onChange} />
      {', '}
      <Pick label={t('scrNextSortLabel')} text={sortKey ? t(sortKey) : t('scrNextSortBy', { column: sortColumn })}>
        {(close) => SORTS.map((s) => (
          <Option key={s.join()} on={s[0] === sort[0] && s[1] === sort[1]} onClick={() => { onSort(s); close(); }}>{t(sortKeyOf(s)!)}</Option>
        ))}
      </Pick>
      .
    </p>
  );
}

/** A bracket with a list of choices: the scope and the order. */
function Pick({ label, text, children }: { label: string; text: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={slot} aria-label={`${label}: ${text}`}>{text}{chev}</PopoverTrigger>
      <PopoverContent align="start" className="w-[min(18rem,calc(100vw-2rem))] p-1.5">
        <div role="group" aria-label={label} className="flex flex-col">{children(() => setOpen(false))}</div>
      </PopoverContent>
    </Popover>
  );
}

function Option({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className="flex min-h-10 items-center justify-between gap-3 rounded-lg px-3 text-left text-sm text-foreground transition-colors hover:bg-muted aria-pressed:font-medium"
    >
      {children}
      {on && <svg viewBox="0 0 16 16" aria-hidden className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m3.5 8.5 3 3 6-7" /></svg>}
    </button>
  );
}

type EditorProps = { filters: ScreenerFilterValues; sectors: string[]; industries: string[]; onChange: (next: ScreenerFilterValues) => void };

/** The old sidebar's own control for one condition: its bands and the Min and Max boxes. */
function Editor({ id, filters, sectors, industries, onChange }: EditorProps & { id: CondId }) {
  const { t } = useTranslation('tools');
  if (id === 'sector' || id === 'industry') return <SectorFilter filters={filters} sectors={sectors} industries={industries} onChange={onChange} />;
  return <RangeFilter def={getRanges(t)[id]} filters={filters} onChange={onChange} />;
}

function CondSlot({ cond, ...rest }: EditorProps & { cond: Cond }) {
  const { t } = useTranslation('tools');
  const text = t(cond.key, cond.values);
  const clear = () => rest.onChange({ ...rest.filters, ...Object.fromEntries(cond.keys.map((k) => [k, ''])) });
  return (
    <Popover>
      <PopoverTrigger className={slot} aria-label={t('scrNextEditLabel', { label: text })}>{text}{chev}</PopoverTrigger>
      <PopoverContent align="start" className={pop}>
        <Editor id={cond.id} {...rest} />
        <button type="button" onClick={clear} className="hn-hit mt-4 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium text-foreground transition-colors hover:border-muted-foreground">
          <CloseIcon className="h-3 w-3" aria-hidden />
          {t('scrNextRemove')}
        </button>
      </PopoverContent>
    </Popover>
  );
}

/** "+ Add": the kinds of condition not in the sentence yet, then that kind's editor. */
function AddSlot({ active, ...rest }: EditorProps & { active: CondId[] }) {
  const { t } = useTranslation('tools');
  const { open: openBull } = useAIPanel();
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState<CondId | null>(null);
  const left = GROUPS.filter((g) => !active.includes(g));
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setGroup(null); }}>
      <PopoverTrigger className={cn(slot, 'border-dashed text-muted-foreground hover:text-foreground')} aria-label={t('scrNextAddLabel')}>
        <svg viewBox="0 0 16 16" aria-hidden className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M8 3.5v9M3.5 8h9" /></svg>
        {t('scrNextAdd')}
      </PopoverTrigger>
      <PopoverContent align="start" className={cn(pop, !group && 'w-[min(34rem,calc(100vw-2rem))] p-2')}>
        {group ? (
          <>
            <button type="button" onClick={() => setGroup(null)} className="hn-hit mb-3 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
              <svg viewBox="0 0 16 16" aria-hidden className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 3.5 5.5 8l4.5 4.5" /></svg>
              {t('scrNextBack')}
            </button>
            <Editor id={group} {...rest} />
          </>
        ) : (
          <div className="grid gap-0.5 sm:grid-cols-2" role="group" aria-label={t('scrNextAddLabel')}>
            {left.map((g) => (
              <button key={g} type="button" onClick={() => setGroup(g)} className="flex flex-col rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-muted">
                <span className="text-sm font-medium text-foreground">{t(`scrNextGroup_${g}`)}</span>
                <span className="text-xs text-muted-foreground">{t(`scrNextGroupHint_${g}`)}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => { setOpen(false); openBull({ hint: t('screenerDescribePlaceholder') }); }}
              className="flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-left text-sm text-foreground transition-colors hover:bg-muted sm:col-span-2"
            >
              <BullAiIcon pose="wave" size={22} />
              {t('scrNextDescribe')}
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

