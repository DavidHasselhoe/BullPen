'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowUpRightIcon } from '@/components/icons/arrow';
import { ControlSelect } from '@/components/ui/ControlSelect';
import { PARTY_LABEL, positionLine } from '@/lib/congress/member-list';
import { DisclosureNote } from './DisclosureNote';
import { PoliticianAvatar } from './PoliticianAvatar';
import { YourStocksInWashington } from './YourStocksInWashington';
import { FollowFundButton } from '@/components/institutions/FollowFundButton';
import { useFollowedSlugs } from '@/hooks/use-institution-follow';
import type { CongressMemberSummary } from '@/lib/congress/member-data';

const ALL = 'all';

/**
 * Filter options are derived from the members actually present, never
 * hardcoded. A fixed list of 50 states would offer 48 dead options that
 * return nothing, and the roster changes with every backfill.
 */
function optionsFrom(
  members: CongressMemberSummary[],
  pick: (m: CongressMemberSummary) => string | null,
  label: (value: string) => string,
  allLabel: string,
): { value: string; label: string }[] {
  const seen = [...new Set(members.map(pick).filter((v): v is string => !!v))].sort();
  return [{ value: ALL, label: allLabel }, ...seen.map((v) => ({ value: v, label: label(v) }))];
}

const MEMBERS_QUERY = {
  queryKey: ['congress-members'] as const,
  queryFn: async (): Promise<{ success: boolean; members: CongressMemberSummary[] }> => {
    const res = await fetch('/api/congress');
    if (!res.ok) throw new Error(`Failed: ${res.status}`);
    return res.json();
  },
  staleTime: 30 * 60 * 1000,
  gcTime: 60 * 60 * 1000,
  refetchOnWindowFocus: false,
};

function formatDate(iso: string | null, locale: string): string | null {
  if (!iso) return null;
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale, {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function SectionSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-hidden>
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-xl border border-border/50 p-4">
          <div className="h-11 w-11 shrink-0 animate-pulse rounded-full bg-muted/60" />
          <div className="flex-1 space-y-1.5">
            <div className="h-4 w-32 animate-pulse rounded bg-muted/60" />
            <div className="h-3 w-40 animate-pulse rounded bg-muted/40" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** On Discover: members you follow first, one row, then a link to /discover/politicians. */
const PREVIEW_COUNT = 3;

export function CongressSection({ preview = false, initialMembers }: { preview?: boolean; initialMembers?: CongressMemberSummary[] }) {
  const { t, i18n } = useTranslation('discover');
  // The full-list page passes the list it rendered on the server, so crawlers
  // (kept out of /api/ by robots.txt) see the members too.
  const { data, isLoading, error } = useQuery({
    ...MEMBERS_QUERY,
    initialData: initialMembers ? { success: true, members: initialMembers } : undefined,
  });
  const members = useMemo(() => data?.members ?? [], [data]);
  const { data: followedSlugs } = useFollowedSlugs('politician');

  const [party, setParty] = useState(ALL);
  const [chamber, setChamber] = useState(ALL);
  const [state, setState] = useState(ALL);

  const partyOptions = useMemo(
    () =>
      optionsFrom(
        members,
        (m) => m.party,
        (v) => t(`congParty_${v}`, { defaultValue: PARTY_LABEL[v] ?? v }),
        t('congAllParties'),
      ),
    [members, t],
  );
  const chamberOptions = useMemo(
    () => optionsFrom(members, (m) => m.chamber, (v) => t(`congChamber_${v}`, { defaultValue: v }), t('congAllChambers')),
    [members, t],
  );
  const stateOptions = useMemo(
    () => optionsFrom(members, (m) => m.state, (v) => v, t('congAllStates')),
    [members, t],
  );

  const visible = useMemo(
    () =>
      members.filter(
        (m) =>
          (party === ALL || m.party === party) &&
          (chamber === ALL || m.chamber === chamber) &&
          (state === ALL || m.state === state),
      ),
    [members, party, chamber, state],
  );

  const previewMembers = useMemo(() => {
    const followed = new Set(followedSlugs ?? []);
    return [...members.filter((m) => followed.has(m.slug)), ...members.filter((m) => !followed.has(m.slug))].slice(0, PREVIEW_COUNT);
  }, [members, followedSlugs]);
  const cards = preview ? previewMembers : visible;

  const filtersActive = party !== ALL || chamber !== ALL || state !== ALL;
  const clearFilters = () => {
    setParty(ALL);
    setChamber(ALL);
    setState(ALL);
  };

  if (error) return null;
  if (!isLoading && members.length === 0) return null;

  return (
    <section id="washington-trading" aria-labelledby="washington-heading" className="sp-dir mt-12 mb-10 scroll-mt-20">
      <h2
        id="washington-heading"
        className="sp-title mb-1 text-lg font-semibold tracking-tight text-foreground"
      >
        {t('congHeading')}
      </h2>

      <div className="sp-note mb-3">
        <DisclosureNote compact={preview} />
      </div>

      <YourStocksInWashington />

      {!isLoading && !preview && (
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          {/* Only offered when there is something to choose between. With one
              chamber in the roster a chamber filter is decoration. */}
          {partyOptions.length > 2 && (
            <ControlSelect
              id="congress-party"
              label={t('congPartyLabel')}
              value={party}
              onChange={setParty}
              options={partyOptions}
              width="sm:w-[170px]"
            />
          )}
          {chamberOptions.length > 2 && (
            <ControlSelect
              id="congress-chamber"
              label={t('congChamberLabel')}
              value={chamber}
              onChange={setChamber}
              options={chamberOptions}
              width="sm:w-[170px]"
            />
          )}
          {stateOptions.length > 2 && (
            <ControlSelect
              id="congress-state"
              label={t('congStateLabel')}
              value={state}
              onChange={setState}
              options={stateOptions}
              width="sm:w-[140px]"
            />
          )}
          {filtersActive && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex h-8 items-center rounded-md px-2 text-xs text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t('discoverClearFilters')}
            </button>
          )}
          <p className="ml-auto text-xs tabular-nums text-muted-foreground" aria-live="polite">
            {visible.length === members.length
              ? t('congMemberCount', { count: members.length })
              : t('congMemberCountFiltered', { count: members.length, shown: visible.length })}
          </p>
        </div>
      )}

      {isLoading ? (
        <SectionSkeleton />
      ) : cards.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border/60 px-6 py-10 text-center">
          <p className="text-sm text-foreground">{t('congEmptyFilters')}</p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-2 text-sm text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t('discoverClearFilters')}
          </button>
        </div>
      ) : (
        <div className="sp-list grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((m) => {
            const lastTrade = formatDate(m.lastTradeDate, i18n.language);
            return (
              <div
                key={m.slug}
                className="sp-row group relative flex items-center gap-3 rounded-xl border border-border/50 bg-card/40 p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-border hover:bg-card/70 active:translate-y-0 active:scale-[0.99] focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2 focus-within:ring-offset-background"
              >
                <Link
                  href={`/discover/politicians/${m.slug}`}
                  aria-label={m.displayName}
                  className="absolute inset-0 z-0 rounded-xl focus:outline-none"
                />
                <PoliticianAvatar displayName={m.displayName} slug={m.slug} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="font-medium leading-snug text-foreground">{m.displayName}</p>
                  <p className="truncate text-xs text-muted-foreground">{positionLine(m, t)}</p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs tabular-nums text-muted-foreground">
                    {/* Locale pinned, as everywhere else in this file. Bare
                        toLocaleString() follows the viewer's browser, which
                        rendered Khanna's 1,577 positions as "1 577". */}
                    <span>{t('congTradeCount', { count: m.tradeCount, formatted: m.tradeCount.toLocaleString('en-US') })}</span>
                    {/* null means no snapshot has been taken, which is a
                        different claim from "holds nothing" — say neither
                        rather than showing a 0 that looks measured. */}
                    {m.positionCount != null && (
                      <>
                        <span aria-hidden>·</span>
                        <span>
                          {t('congPositionCount', { count: m.positionCount, formatted: m.positionCount.toLocaleString('en-US') })}
                        </span>
                      </>
                    )}
                    {lastTrade && (
                      <>
                        <span aria-hidden>·</span>
                        <span>{t('congLastTrade', { date: lastTrade })}</span>
                      </>
                    )}
                  </p>
                </div>
                {/* Same right-hand column as the 13F fund cards. */}
                <div className="flex shrink-0 flex-col items-end justify-between self-stretch gap-2">
                  <ArrowUpRightIcon
                    className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
                    aria-hidden
                  />
                  <FollowFundButton kind="politician" slug={m.slug} displayName={m.displayName} compact />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {preview && members.length > cards.length && (
        <Link
          href="/discover/politicians"
          className="mt-3 inline-flex min-h-[44px] items-center gap-1 rounded-md text-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t('congSeeAll', { count: members.length })}
          <ArrowUpRightIcon className="h-4 w-4" aria-hidden />
        </Link>
      )}
    </section>
  );
}
