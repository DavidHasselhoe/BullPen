'use client';

/**
 * The fund's holdings as weighted bar rows rather than a spreadsheet. Bar
 * length is the position's share of the whole portfolio, on the same 0-100%
 * scale as the number beside it. Scaling to the largest holding drew a 22%
 * position as a full bar under a "% of portfolio" header. Each bar
 * of the top rows carries the same color as its wedge in the donut above
 * (both read from one buildAllocation() call), so the two visuals are one
 * connected system rather than two separate charts of the same numbers.
 *
 * Only the top holdings get a detail row. The tail collapses into a single
 * summary row — for a fund like Citadel that tail is 7000+ positions, so it
 * also expands in pages rather than mounting every row at once.
 */

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { BoughtIcon } from '@/components/icons/bought';
import { SoldIcon } from '@/components/icons/sold';
import { ChevronDownIcon } from '@/components/icons/chevron';
import { useTranslation } from 'react-i18next';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { StockRelationTag } from '@/components/company/StockMark';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { fmtShares, fmtUsd } from '@/lib/institutions/format';
import { useOwnedSymbols } from '@/hooks/use-owned-symbols';
import { buildStatusIndex, holdingKey } from '@/lib/institutions/compute-diff';
import { friendlyIssuerName, holdingName, type Allocation, type AllocationEntry } from '@/lib/institutions/allocation';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { ListSearch } from '@/components/congress/ListSearch';
import type { DiffableHolding, HoldingChange, HoldingsDiff, HoldingStatus } from '@/lib/institutions/compute-diff';

/** Rows revealed per "show more" step once the tail is expanded. */
const REST_PAGE_SIZE = 50;
/** Smallest bar width, so a rounding-error position is still visibly a bar. */
const MIN_BAR_PCT = 1.5;

interface QoqChange {
  status: HoldingStatus;
  change?: HoldingChange;
}

/**
 * What the fund did with this position since last quarter. Silent when there
 * is no prior filing to compare against -- `hasDiff` is false for the first
 * quarter we ever tracked for a fund, and a row with no badge is correct there
 * rather than one claiming "Unchanged" against nothing.
 *
 * The tooltip carries the value move alongside the share move. That is what
 * makes an uncorrected stock split legible: shares +300% beside value +2% is
 * obviously a split, not a conviction buy (see compute-diff.ts).
 */
function QoqBadge({ status, change, hasDiff }: QoqChange & { hasDiff: boolean }) {
  const { t } = useTranslation('discover');
  if (!hasDiff) return null;

  if (status === 'new') {
    return (
      <span className="shrink-0 rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
        {t('barNewBuy')}
      </span>
    );
  }

  // Silent when nothing changed: an "Unchanged" chip on most rows of a
  // buy-and-hold fund drowned out the few rows that did move.
  if (status === 'unchanged' || !change) return null;

  const up = status === 'increased';
  const Icon = up ? BoughtIcon : SoldIcon;
  const pct = change.sharesChangePct;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-0.5 font-mono text-xs tabular-nums ${
        up ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
      }`}
      title={t(up ? 'barChangeUpTitle' : 'barChangeDownTitle', {
        pct: Math.abs(pct).toFixed(1),
        value: `${change.valueChangePct >= 0 ? '+' : ''}${change.valueChangePct.toFixed(1)}`,
      })}
    >
      <Icon className="h-3 w-3" aria-hidden />
      {up ? '+' : ''}
      {pct.toFixed(1)}%
    </span>
  );
}

/** Put or Call, spelled out: the one fact that flips what an options row means. */
function PutCallTag({ putCall }: { putCall: DiffableHolding['putCall'] }) {
  const { t } = useTranslation('discover');
  if (!putCall) return null;
  const put = putCall === 'PUT';
  return (
    <span
      className="ml-2 shrink-0 rounded-full border border-border/60 px-1.5 py-0.5 align-middle text-xs font-semibold uppercase tracking-wide leading-none text-muted-foreground"
      title={put ? t('barPutTitle') : t('barCallTitle')}
    >
      {put ? t('barPut') : t('barCall')}
    </span>
  );
}

interface HoldingRowProps {
  entry: AllocationEntry;
  /** False for the first quarter tracked for a fund: no prior filing to
   *  compare against, so every row's badge stays silent. */
  hasDiff: boolean;
  /** The signed-in user holds this ticker too. Always false when logged out. */
  owned: boolean;
  change: QoqChange;
  /** Highlighted from the donut above. Marked by lighting this row up, never
   *  by dimming the others: with a list this long, a cursor drifting across it
   *  would otherwise strobe the whole page in and out. */
  highlighted: boolean;
  onHighlight: (key: string | null) => void;
}

function HoldingRow({ entry, hasDiff, owned, change, highlighted, onHighlight }: HoldingRowProps) {
  const barPct = Math.max(MIN_BAR_PCT, entry.pct);
  const name = friendlyIssuerName(entry.name);

  return (
    <li
      className={`px-4 py-3 transition-colors duration-150 hover:bg-muted/25 ${highlighted ? 'bg-muted/25' : ''}`}
      onMouseEnter={() => onHighlight(entry.key)}
      onMouseLeave={() => onHighlight(null)}
    >
      <div className="flex items-center gap-3">
        {entry.symbol ? (
          <CompanyLogo ticker={entry.symbol} name={name} size={28} />
        ) : (
          <span
            className="h-[28px] w-[28px] shrink-0 rounded-full"
            style={{ backgroundColor: entry.color, opacity: 0.35 }}
            aria-hidden
          />
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            {entry.symbol ? (
              <Link
                href={`/stock/${entry.symbol}`}
                className="sp-hit shrink-0 font-mono text-sm font-semibold text-foreground transition-colors hover:text-primary"
              >
                {entry.symbol}
              </Link>
            ) : (
              // clamp-ok: company name in a dense row
              <span className="shrink-0 truncate text-sm text-foreground">{name}</span>
            )}
            {owned && (
              <span className="flex shrink-0 self-center">
                <StockRelationTag relation="owned" compact />
              </span>
            )}
            {/* The issuer name is the first thing dropped as width tightens:
                the logo and ticker already say which company this is, while a
                dollar figure clipped mid-number ("$51.2…") is just wrong. */}
            <span className="hidden min-w-0 truncate text-xs text-muted-foreground sm:inline">
              {entry.symbol && name}
            </span>
            <span className="ml-auto shrink-0 pl-2 font-mono text-xs tabular-nums text-muted-foreground">
              {fmtUsd(entry.valueUsd)}
              <span className="hidden lg:inline"> &middot; {fmtShares(entry.shares)}</span>
            </span>
            <QoqBadge {...change} hasDiff={hasDiff} />
            <span className="w-[4.5rem] shrink-0 text-right font-mono text-sm font-semibold tabular-nums text-foreground">
              {entry.pct.toFixed(2)}%
            </span>
          </div>

          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted/40">
            <div
              className="h-full rounded-full"
              style={{ width: `${barPct}%`, backgroundColor: entry.color }}
            />
          </div>
        </div>
      </div>
    </li>
  );
}

interface HoldingsBarListProps {
  allocation: Allocation;
  /** Puts and calls, kept out of the allocation above. See optionPositions(). */
  options: DiffableHolding[];
  diff?: HoldingsDiff | null;
  highlightedKey: string | null;
  onHighlight: (key: string | null) => void;
}

export function HoldingsBarList({ allocation, options, diff, highlightedKey, onHighlight }: HoldingsBarListProps) {
  const { t } = useTranslation('discover');
  const locale = useIntlLocale();
  const [expanded, setExpanded] = useState(false);
  const [visibleRest, setVisibleRest] = useState(REST_PAGE_SIZE);
  const [visibleExited, setVisibleExited] = useState(REST_PAGE_SIZE);
  const [visibleOptions, setVisibleOptions] = useState(REST_PAGE_SIZE);
  const optionsValue = useMemo(() => options.reduce((sum, h) => sum + h.valueUsd, 0), [options]);

  // One index over the diff's arrays instead of three hand-built maps. The
  // status never travels over the wire -- see buildStatusIndex's comment.
  const { statusFor, changeFor: qoqChangeFor } = useMemo(() => buildStatusIndex(diff ?? null), [diff]);
  const hasDiff = !!diff;

  // Empty set for logged-out visitors and for anyone with no holdings, so no
  // row is marked and there is nothing to hide.
  const ownedSymbols = useOwnedSymbols();
  const isOwned = (symbol: string | null) => !!symbol && ownedSymbols.has(symbol.toUpperCase());

  const changeFor = (key: string): QoqChange => ({
    status: statusFor(key),
    change: qoqChangeFor(key),
  });

  // Search reaches every position, not just the rows expanded so far: on a
  // 1000-name book like Bridgewater's, paging to find one stock is hopeless.
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const searching = q.length > 0;
  const haystacks = useMemo(
    () => [...allocation.top, ...allocation.rest].map((e) => ({
      entry: e,
      text: `${e.symbol ?? ''} ${e.name} ${friendlyIssuerName(e.name)}`.toLowerCase(),
    })),
    [allocation]
  );
  const matchesHolding = (h: DiffableHolding) =>
    `${h.symbol ?? ''} ${h.nameOfIssuer} ${holdingName(h)}`.toLowerCase().includes(q);
  // Portfolio order, except an exact ticker goes first so "A" finds Agilent
  // ahead of every company with an "a" in its name.
  const found = searching
    ? haystacks
        .filter((h) => h.text.includes(q))
        .map((h) => h.entry)
        .sort((a, b) => Number(b.symbol?.toLowerCase() === q) - Number(a.symbol?.toLowerCase() === q))
    : [];

  const listed = searching ? found : allocation.rest;
  const shownRest = searching || expanded ? listed.slice(0, visibleRest) : [];
  const hiddenRestCount = listed.length - shownRest.length;
  const shownOptions = searching ? options.filter(matchesHolding) : options;
  const exited = searching ? (diff?.exited ?? []).filter(matchesHolding) : (diff?.exited ?? []);

  return (
    <div className="sp-card overflow-hidden rounded-xl border border-border/50">
      <div className="flex items-center justify-between gap-3 border-b border-border/50 px-4 py-2.5">
        {/* Only worth a box once there is a tail to hide a position in. */}
        {allocation.rest.length > 0 ? (
          <div className="min-w-0 flex-1 sm:flex-none">
          <ListSearch
            id="fund-holdings-search"
            value={query}
            onChange={(v) => {
              setQuery(v);
              setVisibleRest(REST_PAGE_SIZE);
            }}
            placeholder={t('memberFilterPlaceholder')}
            label={t('memberFilterPositionsLabel')}
          />
          </div>
        ) : (
          <span className="text-xs font-medium text-muted-foreground">{t('barHeaderHolding')}</span>
        )}
        <span className="shrink-0 text-xs font-medium text-muted-foreground">
          {t('barHeaderPct')}
        </span>
      </div>

      {searching && found.length === 0 && shownOptions.length === 0 && exited.length === 0 && (
        <p className="px-4 py-6 text-center text-sm text-muted-foreground" aria-live="polite">
          {t('memberNoPositionMatch', { query: query.trim() })}
        </p>
      )}

      <ul className="divide-y divide-border/30">
        {!searching && allocation.top.map((entry) => (
          <HoldingRow
            key={entry.key}
            entry={entry}
            hasDiff={hasDiff}
            owned={isOwned(entry.symbol)}
            change={changeFor(entry.key)}
            highlighted={highlightedKey === entry.key}
            onHighlight={onHighlight}
          />
        ))}

        {shownRest.map((entry) => (
          <HoldingRow
            key={entry.key}
            entry={entry}
            hasDiff={hasDiff}
            owned={isOwned(entry.symbol)}
            change={changeFor(entry.key)}
            highlighted={highlightedKey === entry.key}
            onHighlight={onHighlight}
          />
        ))}
      </ul>

      {searching ? (
        hiddenRestCount > 0 && (
          <div className="border-t border-border/30 px-4 py-3">
            <button
              type="button"
              onClick={() => setVisibleRest((n) => n + REST_PAGE_SIZE)}
              className="rounded-md text-sm font-medium text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t('barShowMore', { count: Math.min(REST_PAGE_SIZE, hiddenRestCount) })}
              <span className="ml-1.5 font-normal text-muted-foreground">
                {t('barLeft', { formatted: hiddenRestCount.toLocaleString(locale) })}
              </span>
            </button>
          </div>
        )
      ) : allocation.rest.length > 0 && (
        <div className="border-t border-border/30">
          {!expanded ? (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-150 hover:bg-muted/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <span className="flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-full bg-muted/60 text-muted-foreground">
                <ChevronDownIcon className="h-4 w-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1 text-sm text-foreground/85">
                {t('barMorePositions', { count: allocation.rest.length, formatted: allocation.rest.length.toLocaleString(locale) })}
                <span className="ml-2 text-xs text-muted-foreground">
                  <span className="font-mono tabular-nums">{fmtUsd(allocation.restValue)}</span>
                </span>
              </span>
              <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-muted-foreground">
                {allocation.restPct.toFixed(2)}%
              </span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <button
                type="button"
                onClick={() => {
                  setExpanded(false);
                  setVisibleRest(REST_PAGE_SIZE);
                }}
                className="rounded-md text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t('showLess')}
              </button>
              {hiddenRestCount > 0 && (
                <button
                  type="button"
                  onClick={() => setVisibleRest((n) => n + REST_PAGE_SIZE)}
                  className="rounded-md text-sm font-medium text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {t('barShowMore', { count: Math.min(REST_PAGE_SIZE, hiddenRestCount) })}
                  <span className="ml-1.5 font-normal text-muted-foreground">
                    {t('barLeft', { formatted: hiddenRestCount.toLocaleString(locale) })}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Collapsed unless the options outweigh the shares above, as they do
          for a fund whose 13F is mostly puts: there they are the picture. */}
      {shownOptions.length > 0 && (
        <div className="border-t border-border/50">
          {/* Remounted when a search starts or ends: open while searching, so a
              hit here isn't hidden behind a collapsed section. */}
          <Accordion
            key={searching ? 'search' : 'browse'}
            type="single"
            collapsible
            defaultValue={searching || optionsValue > allocation.total ? 'options' : undefined}
          >
            <AccordionItem value="options" className="border-none">
              <AccordionTrigger className="px-4 py-3 text-xs font-medium text-muted-foreground hover:no-underline">
                <span>
                  {t('barOptions')}
                  <span className="ml-2 font-mono text-muted-foreground">
                    {shownOptions.length}
                  </span>
                </span>
              </AccordionTrigger>
              <AccordionContent className="pb-0">
                <p className="border-t border-border/20 px-4 py-2.5 text-xs text-muted-foreground">
                  {t('barOptionsNote')}
                </p>
                <ul className="divide-y divide-border/20 border-t border-border/20">
                  {shownOptions.slice(0, visibleOptions).map((h) => {
                    const key = holdingKey(h);
                    return (
                      <li key={key} className="flex items-center gap-3 px-4 py-2.5">
                        {h.symbol ? (
                          <CompanyLogo ticker={h.symbol} name={holdingName(h)} size={22} />
                        ) : (
                          <span className="h-[22px] w-[22px] shrink-0 rounded-full bg-muted/60" aria-hidden />
                        )}
                        <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                          {h.symbol ? (
                            <Link
                              href={`/stock/${h.symbol}`}
                              className="font-mono font-semibold transition-colors hover:text-primary"
                            >
                              {h.symbol}
                            </Link>
                          ) : (
                            holdingName(h)
                          )}
                          <PutCallTag putCall={h.putCall} />
                          {h.symbol && (
                            <span className="ml-2 hidden text-xs text-muted-foreground sm:inline">
                              {holdingName(h)}
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                          {fmtUsd(h.valueUsd)}
                        </span>
                        <QoqBadge {...changeFor(key)} hasDiff={hasDiff} />
                      </li>
                    );
                  })}
                </ul>
                {shownOptions.length > visibleOptions && (
                  <button
                    type="button"
                    onClick={() => setVisibleOptions((n) => n + REST_PAGE_SIZE)}
                    className="w-full border-t border-border/20 px-4 py-2.5 text-left text-sm font-medium text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  >
                    {t('barShowMore', { count: Math.min(REST_PAGE_SIZE, shownOptions.length - visibleOptions) })}
                    <span className="ml-1.5 font-normal text-muted-foreground">
                      {t('barLeft', { formatted: (shownOptions.length - visibleOptions).toLocaleString(locale) })}
                    </span>
                  </button>
                )}
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      )}

      {/* Collapsed by default: these are positions the fund no longer holds,
          which is context for the list above rather than part of it, and an
          always-open second list reads as a wall (DESIGN.md 6). */}
      {exited.length > 0 && (
        <div className="border-t border-border/50 bg-muted/10">
          <Accordion key={searching ? 'search' : 'browse'} type="single" collapsible defaultValue={searching ? 'exited' : undefined}>
            <AccordionItem value="exited" className="border-none">
              <AccordionTrigger className="px-4 py-3 text-xs font-medium text-muted-foreground hover:no-underline">
                {t('barExited')}
                <span className="ml-2 font-mono text-muted-foreground">
                  {exited.length}
                </span>
              </AccordionTrigger>
              <AccordionContent className="pb-0">
                <ul className="divide-y divide-border/20 border-t border-border/20">
                  {exited.slice(0, visibleExited).map((h) => (
                    <li key={`exited-${holdingKey(h)}`} className="flex items-center gap-3 px-4 py-2.5">
                      {h.symbol ? (
                        <CompanyLogo ticker={h.symbol} name={holdingName(h)} size={22} />
                      ) : (
                        <span className="h-[22px] w-[22px] shrink-0 rounded-full bg-muted/60" aria-hidden />
                      )}
                      <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
                        {h.symbol ? (
                          <Link
                            href={`/stock/${h.symbol}`}
                            className="font-mono font-semibold text-foreground/70 transition-colors hover:text-primary"
                          >
                            {h.symbol}
                          </Link>
                        ) : (
                          holdingName(h)
                        )}
                        <PutCallTag putCall={h.putCall} />
                        {h.symbol && (
                          <span className="ml-2 text-xs text-muted-foreground">{holdingName(h)}</span>
                        )}
                      </span>
                      {/* Prior quarter's weight, not its dollar value: "was 4.3%
                          of the portfolio" says how much the fund cared about
                          this name in a way a raw figure does not. */}
                      <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                        {t('barWas', { value: h.portfolioPct != null ? `${h.portfolioPct.toFixed(2)}%` : fmtUsd(h.valueUsd) })}
                      </span>
                    </li>
                  ))}
                </ul>
                {exited.length > visibleExited && (
                  <button
                    type="button"
                    onClick={() => setVisibleExited((n) => n + REST_PAGE_SIZE)}
                    className="w-full border-t border-border/20 px-4 py-2.5 text-left text-sm font-medium text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  >
                    {t('barShowMore', { count: Math.min(REST_PAGE_SIZE, exited.length - visibleExited) })}
                    <span className="ml-1.5 font-normal text-muted-foreground">
                      {t('barLeft', { formatted: (exited.length - visibleExited).toLocaleString(locale) })}
                    </span>
                  </button>
                )}
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      )}
    </div>
  );
}
