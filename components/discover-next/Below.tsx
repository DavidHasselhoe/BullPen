'use client';

// Below the stage: Bull's Weekly Pick, ideas to look into, and what the big
// money did. Each reads the same queries as the old Discover sections, so the
// two pages share one cache and one request.

import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ProBadge } from '@/components/billing/ProBadge';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { TickerPreview } from '@/components/company/TickerPreview';
import { PoliticianAvatar } from '@/components/congress/PoliticianAvatar';
import { findOwnershipHighlight, ICON_BY_SLUG } from '@/components/discover/v2/IdeasSection';
import { useLivePrice, useLivePricesArrived } from '@/components/discover/v2/LivePriceContext';
import { HealthRing } from '@/components/finance/HealthRing';
import { glyph, signedPct, toneClass } from '@/components/holdings-next/format';
import { FundAvatar } from '@/components/institutions/FundAvatar';
import { ConvictionMeter } from '@/components/picks/ConvictionMeter';
import { VoteChip } from '@/components/picks/VoteChip';
import { CURRENT_PICK_QUERY } from '@/components/picks/WeeklyPickHero';
import { CATALYST_KEY, HORIZON_KEY, fmtPrice, pickedAgo } from '@/components/picks/pick-format';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/use-auth';
import { useFollowedSlugs } from '@/hooks/use-institution-follow';
import { useOwnedSymbols } from '@/hooks/use-owned-symbols';
import type { ThemeCardData } from '@/app/api/discover/themes/route';
import type { CongressMemberSummary } from '@/lib/congress/member-data';
import type { DiscoverFeed, TickerItem } from '@/lib/discover/discover-config';
import { direction } from '@/lib/holdings/day-move';
import type { InstitutionalFundSummary } from '@/lib/institutions/fund-summaries';
import { displayCompanyName } from '@/lib/market-data/company-name';
import { cn } from '@/lib/utils';

const sectionTitle = 'font-(family-name:--font-display) text-[26px] leading-tight tracking-[-0.01em] sm:text-[32px]';
const moreLink = 'hn-hit text-[13px] font-medium text-foreground underline decoration-muted-foreground/50 underline-offset-[3px] transition-colors hover:decoration-foreground';

function SectionHead({ id, title, link }: { id: string; title: string; link?: ReactNode }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <h2 id={id} className={sectionTitle}>{title}</h2>
      {link}
    </div>
  );
}

/* ---- Bull's Weekly Pick ------------------------------------------------- */

export function PickCard() {
  const { t } = useTranslation('discover');
  const { data, isLoading } = useQuery(CURRENT_PICK_QUERY);
  const live = useLivePrice(data?.pick?.symbol ?? '');

  if (isLoading) return <Skeleton className="mt-12 h-[300px] rounded-[18px] sm:mt-16 sm:h-[240px]" />;
  // Nothing before the first pick ships, and a failed fetch has nothing to retry into: the page goes on without it.
  if (!data?.pick) return null;

  const pick = data.pick;
  const now = live?.price != null && Number.isFinite(live.price) ? live.price : pick.currentPrice;
  const ret = pick.entryPrice != null && pick.entryPrice > 0 && now != null ? (now / pick.entryPrice - 1) * 100 : pick.returnPct;
  const d = ret == null ? 'flat' : direction(ret, 1);
  const name = displayCompanyName(pick.companyName ?? pick.symbol, pick.symbol);
  const pending = pick.entryPrice == null;
  const lock = pick.lockReason === 'anonymous' ? 'pickHeroLockAnon' : pick.lockReason === 'free_available' ? 'pickHeroLockFree' : pick.lockReason === 'free_quota_used' ? 'pickHeroLockUsed' : 'pickHeroLockPro';

  return (
    <section aria-labelledby="dn-pick" className="mt-12 sm:mt-16">
      <SectionHead id="dn-pick" title={t('pickHeroHeading')} link={<Link href="/picks" className={moreLink}>{t('pickHeroTrackRecord')}</Link>} />
      <div className="hn-card grid gap-6 p-5 sm:p-6 lg:grid-cols-[1fr_240px] lg:gap-10">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <CompanyLogo name={name} ticker={pick.symbol} logoUrl={pick.logoUrl} size={36} decorative />
            <TickerPreview ticker={pick.symbol} className="min-w-0 text-[15px] font-semibold text-foreground hover:underline">
              {name} <span className="font-mono text-xs font-normal text-muted-foreground">{pick.symbol}</span>
            </TickerPreview>
          </div>
          <h3 className="mt-4 text-balance font-(family-name:--font-display) text-[22px] leading-snug tracking-[-0.01em] sm:text-[26px]">{pick.headline}</h3>
          <p className="mt-2 hidden max-w-[65ch] text-pretty text-sm leading-[1.55] text-(--body) sm:block">{pick.oneLiner}</p>
          <div className="mt-4 hidden flex-wrap items-center gap-2 sm:flex">
            <span className="rounded-md bg-secondary px-2 py-1 text-[11px] font-medium text-(--body)">{pick.catalystType in CATALYST_KEY ? t(CATALYST_KEY[pick.catalystType as keyof typeof CATALYST_KEY]) : pick.catalystType}</span>
            <span className="rounded-md bg-secondary px-2 py-1 text-[11px] font-medium text-(--body)">{pick.horizon in HORIZON_KEY ? t(HORIZON_KEY[pick.horizon as keyof typeof HORIZON_KEY]) : pick.horizon}</span>
            <ConvictionMeter value={pick.conviction} />
            {pick.vote && <VoteChip vote={pick.vote} />}
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Link href={`/picks/${pick.pickDate}`} className="hn-hit inline-flex h-10 items-center rounded-lg bg-foreground px-4 text-[13px] font-semibold text-background transition-opacity hover:opacity-90">
              {t('pickReadThesis')}
            </Link>
            {pick.locked && <span className="text-xs text-muted-foreground">{t(lock)}</span>}
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-4 border-t border-border pt-5 lg:grid-cols-1 lg:content-start lg:gap-4 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
          <div>
            <dt className="text-xs text-muted-foreground">{t('pickHeroPicked')}</dt>
            <dd className="mt-1 text-sm text-foreground">{pickedAgo(pick.pickDate, t)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">{t('pickEntry')}</dt>
            <dd className="mt-1 text-sm tabular-nums text-foreground">{pending ? t('pickEntryPending') : `$${fmtPrice(pick.entryPrice)}`}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">{t('pickSincePick')}</dt>
            <dd className={cn('hn-figure mt-1 block', toneClass(d))}>{ret == null ? '-' : `${glyph(d)} ${signedPct(ret, true)}`}</dd>
          </div>
          <p className="col-span-3 text-xs leading-relaxed text-muted-foreground lg:col-span-1">
            {pending ? t('pickHeroEntryNote') : pick.benchmarkReturnPct != null && <>{t('pickHeroSpSame')} <span className="tabular-nums">{signedPct(pick.benchmarkReturnPct, true)}</span></>}
          </p>
        </dl>
      </div>
    </section>
  );
}

/* ---- Ideas to look into ------------------------------------------------- */

type ListKey = 'trending' | 'quality' | 'highs' | 'lows';
const PHONE_THEMES = 4;

export function Ideas({ collections }: { collections?: DiscoverFeed['collections'] }) {
  const { t } = useTranslation('discover');
  const owned = useOwnedSymbols();
  const [picked, setPicked] = useState<ListKey | null>(null);
  const [allThemes, setAllThemes] = useState(false);

  // Same key as the old Ideas section.
  const { data, isLoading } = useQuery<{ success: boolean; themes?: ThemeCardData[] }>({
    queryKey: ['discover-themes'],
    queryFn: async () => {
      const res = await fetch('/api/discover/themes');
      if (!res.ok) throw new Error(`Themes failed: ${res.status}`);
      return res.json();
    },
    staleTime: 60 * 60 * 1000,
    gcTime: 2 * 60 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const highlight = useMemo(() => findOwnershipHighlight(owned), [owned]);
  const themes = useMemo(() => {
    const list = (data?.themes ?? []).filter((th) => ICON_BY_SLUG.has(th.slug));
    const first = highlight && list.find((th) => th.slug === highlight.slug);
    return first ? [first, ...list.filter((th) => th !== first)] : list;
  }, [data?.themes, highlight]);

  const lists = useMemo(() => {
    if (!collections) return [];
    const { trending, qualityDiscount, near52High, near52Low } = collections;
    const personal = trending.mode === 'personalized';
    // A name a reasoned list already carries isn't repeated in the unreasoned one.
    const reasoned = new Set([...qualityDiscount, ...near52High, ...near52Low].map((i) => i.symbol));
    return ([
      { key: 'trending', label: t(personal ? 'ideasChipForYou' : 'ideasChipTrending'), explain: t(personal ? 'ideasExplainForYou' : 'ideasExplainTrending'), items: trending.items.filter((i) => !reasoned.has(i.symbol)).slice(0, 6), reason: false },
      { key: 'quality', label: t('ideasChipQuality'), explain: t('ideasExplainQuality'), items: qualityDiscount, reason: true },
      { key: 'highs', label: t('ideasChipHighs'), explain: t('ideasExplainHighs'), items: near52High, reason: true },
      { key: 'lows', label: t('ideasChipLows'), explain: t('ideasExplainLows'), items: near52Low, reason: true },
    ] as const).filter((l) => l.items.length > 0);
  }, [collections, t]);
  const active = lists.find((l) => l.key === picked) ?? lists[0];

  if (!isLoading && themes.length === 0 && !active) return null;

  return (
    <section aria-labelledby="dn-ideas" className="mt-12 sm:mt-16">
      <SectionHead id="dn-ideas" title={t('discoverNextIdeasTitle')} />
      {isLoading ? (
        <ul aria-hidden className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 9 }, (_, i) => <li key={i} className={cn(i >= PHONE_THEMES && 'hidden sm:block')}><Skeleton className="h-[148px] rounded-[18px]" /></li>)}
        </ul>
      ) : (
        themes.length > 0 && (
          <>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {themes.map((th, i) => (
                <li key={th.slug} className={cn(i >= PHONE_THEMES && !allThemes && 'hidden sm:block')}>
                  <ThemeTile theme={th} because={highlight?.slug === th.slug ? highlight.ticker : null} />
                </li>
              ))}
            </ul>
            {themes.length > PHONE_THEMES && !allThemes && (
              <button type="button" onClick={() => setAllThemes(true)} className="hn-hit mt-3 flex min-h-11 w-full items-center justify-center rounded-xl border border-border text-sm font-medium sm:hidden">
                {t('ideasThemesShowMore', { count: themes.length - PHONE_THEMES })}
              </button>
            )}
          </>
        )
      )}

      {active && (
        <div className="mt-10">
          <h3 id="dn-lists" className="text-[15px] font-semibold">{t('ideasListsLabel')}</h3>
          <div role="group" aria-labelledby="dn-lists" className="mt-3 flex flex-wrap gap-2">
            {lists.map((l) => (
              <button
                key={l.key}
                type="button"
                aria-pressed={l.key === active.key}
                onClick={() => setPicked(l.key)}
                className={cn('hn-hit inline-flex min-h-10 items-center rounded-full border px-3.5 text-[13px] font-medium transition-colors sm:min-h-8', l.key === active.key ? 'border-foreground bg-foreground text-background' : 'border-border text-muted-foreground hover:text-foreground')}
              >
                {l.label}
              </button>
            ))}
          </div>
          <p className="mt-3 max-w-[70ch] text-sm text-(--body)">{active.explain}</p>
          <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {active.items.map((item) => <li key={item.symbol}><MiniCard item={item} reason={active.reason} /></li>)}
          </ul>
        </div>
      )}
    </section>
  );
}

function ThemeTile({ theme, because }: { theme: ThemeCardData; because: string | null }) {
  const { t } = useTranslation('discover');
  const companies = t('ideasThemeCompaniesCount', { count: theme.count });
  return (
    <Link href={`/discover/ideas/${theme.slug}`} aria-label={`${theme.title}, ${companies}`} className="hn-card flex h-full min-h-[148px] flex-col justify-between gap-4 p-4 sm:p-5">
      <span className="block">
        <span className="block font-(family-name:--font-display) text-[19px] leading-snug tracking-[-0.01em] text-foreground">{theme.title}</span>
        {because ? (
          <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-foreground">
            <svg aria-hidden viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 8.5l3 3 7-7" /></svg>
            {t('ideasThemeBecauseYouOwn', { ticker: because })}
          </span>
        ) : (
          <span className="mt-1 block text-[13px] leading-snug text-(--body)">{theme.tagline}</span>
        )}
      </span>
      <span className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <span className="flex -space-x-1.5">
            {theme.logos.slice(0, 5).map((l) => <CompanyLogo key={l.ticker} name={l.name} ticker={l.ticker} logoUrl={l.logoUrl} size={22} decorative className="rounded-full ring-2 ring-card" />)}
          </span>
          <span className="whitespace-nowrap text-xs text-muted-foreground">{companies}</span>
        </span>
        {theme.avgHealth != null && theme.avgHealthGrade != null && <HealthRing score={theme.avgHealth} grade={theme.avgHealthGrade} size={26} className="shrink-0" />}
      </span>
    </Link>
  );
}

function MiniCard({ item, reason }: { item: TickerItem; reason: boolean }) {
  const live = useLivePrice(item.symbol);
  const arrived = useLivePricesArrived();
  const pct = live?.changePercent ?? item.changePercent ?? null;
  const price = live?.price ?? item.previousClose ?? null;
  const d = pct == null ? 'flat' : direction(pct);
  const name = displayCompanyName(item.name, item.ticker);
  return (
    <TickerPreview ticker={item.ticker} card className="hn-card flex h-full min-h-[124px] flex-col justify-between gap-3 p-3.5">
      <span className="flex items-center gap-2">
        <CompanyLogo ticker={item.ticker} name={name} logoUrl={item.logoUrl} size={24} decorative />
        <span className="font-mono text-xs font-semibold text-foreground">{item.ticker}</span>
      </span>
      {/* A list's reason is generated text from a fixed template, short enough to show whole. */}
      <span className="block text-xs leading-snug text-(--body)">{reason && item.reason ? item.reason : name}</span>
      <span className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
        {price == null && pct == null && !arrived ? (
          // Until the price stream answers: a gap the price fills, not an empty row.
          <Skeleton className="h-3 w-full" />
        ) : (
          <>
            <span className="text-muted-foreground">{price != null ? `${price.toFixed(2)}` : ''}</span>
            <span className={cn('font-semibold', toneClass(d))}>{pct == null ? '' : `${glyph(d)} ${signedPct(pct)}`}</span>
          </>
        )}
      </span>
    </TickerPreview>
  );
}

/* ---- Follow the big money ----------------------------------------------- */

interface Overlap { locked: boolean; symbolCount: number; windowDays?: number }

function useOverlap(kind: 'institutions' | 'congress') {
  const { isAuthenticated } = useAuth();
  // Same keys as the panels on /discover/institutions and /discover/politicians.
  return useQuery<Overlap>({
    queryKey: [kind === 'institutions' ? 'institutions-overlap' : 'congress-overlap'],
    queryFn: async () => {
      const res = await fetch(`/api/${kind}/overlap`);
      if (!res.ok) throw new Error(`${kind} overlap ${res.status}`);
      return res.json();
    },
    enabled: isAuthenticated,
    staleTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
}

export function BigMoney() {
  const { t } = useTranslation('discover');
  const funds = useQuery<{ success: boolean; funds: InstitutionalFundSummary[] }>({
    queryKey: ['institutions-fund-list'],
    queryFn: async () => {
      const res = await fetch('/api/institutions');
      if (!res.ok) throw new Error(`Failed: ${res.status}`);
      return res.json();
    },
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  const members = useQuery<{ success: boolean; members: CongressMemberSummary[] }>({
    queryKey: ['congress-members'],
    queryFn: async () => {
      const res = await fetch('/api/congress');
      if (!res.ok) throw new Error(`Failed: ${res.status}`);
      return res.json();
    },
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  const fundOverlap = useOverlap('institutions');
  const congressOverlap = useOverlap('congress');
  const { data: followedFunds } = useFollowedSlugs('institution');
  const { data: followedMembers } = useFollowedSlugs('politician');

  // The ones you follow first, as on the full lists.
  const firstFollowed = <T extends { slug: string }>(rows: T[], followed: string[] | undefined) => {
    const f = new Set(followed ?? []);
    return [...rows.filter((r) => f.has(r.slug)), ...rows.filter((r) => !f.has(r.slug))].slice(0, 3);
  };
  const fundRows = firstFollowed(funds.data?.funds ?? [], followedFunds);
  const memberRows = firstFollowed(members.data?.members ?? [], followedMembers);

  if (!funds.isLoading && !members.isLoading && fundRows.length === 0 && memberRows.length === 0) return null;

  const fo = fundOverlap.data;
  const co = congressOverlap.data;
  return (
    <section aria-labelledby="dn-money-big" className="mt-12 sm:mt-16">
      <SectionHead id="dn-money-big" title={t('discoverNextBigMoneyTitle')} />
      <div className="grid gap-3 lg:grid-cols-2">
        <MoneyCard
          title={t('discoverNextFundsTitle')}
          sentence={fo && fo.symbolCount > 0 ? t('instOverlapTitleLocked', { count: fo.symbolCount }) + '.' : t('discoverNextFundsLine', { count: funds.data?.funds.length ?? 0 })}
          note={t('instDisclaimerCompact')}
          loading={funds.isLoading}
          rows={fundRows.map((f) => ({
            key: f.slug,
            href: `/discover/institutions/${f.slug}`,
            avatar: <FundAvatar displayName={f.displayName} logoUrl={f.logoUrl} size={36} />,
            name: f.displayName,
            sub: f.managerName ?? '',
          }))}
          action={fo && fo.symbolCount > 0 ? { href: '/discover/institutions', label: t('instOverlapSeeWho') } : null}
          all={{ href: '/discover/institutions', label: t('instSeeAll', { count: funds.data?.funds.length ?? 0 }) }}
        />
        <MoneyCard
          title={t('congHeading')}
          sentence={co && co.symbolCount > 0 ? t('congOverlapTitle', { count: co.symbolCount, days: co.windowDays ?? 90 }) + '.' : t('discoverNextCongressLine', { count: members.data?.members.length ?? 0 })}
          note={t('congDisclosureCompact')}
          loading={members.isLoading}
          rows={memberRows.map((m) => ({
            key: m.slug,
            href: `/discover/politicians/${m.slug}`,
            avatar: <PoliticianAvatar displayName={m.displayName} slug={m.slug} size={36} />,
            name: m.displayName,
            sub: [m.party && t(`congParty_${m.party}`, { defaultValue: m.party }), m.chamber && t(`congChamber_${m.chamber}`, { defaultValue: m.chamber }), m.state].filter(Boolean).join(' · '),
          }))}
          action={co && co.symbolCount > 0 ? { href: '/discover/politicians#washington-trading', label: t('congOverlapSeeWho') } : null}
          all={{ href: '/discover/politicians', label: t('congSeeAll', { count: members.data?.members.length ?? 0 }) }}
        />
      </div>
    </section>
  );
}

function MoneyCard({ title, sentence, note, loading, rows, action, all }: {
  title: string;
  sentence: string;
  note: string;
  loading: boolean;
  rows: { key: string; href: string; avatar: ReactNode; name: string; sub: string }[];
  action: { href: string; label: string } | null;
  all: { href: string; label: string };
}) {
  return (
    <div className="hn-card flex flex-col p-5 sm:p-6">
      <h3 className="flex items-center gap-2 text-[15px] font-semibold">{title} <ProBadge /></h3>
      {loading ? <Skeleton className="mt-2 h-6 w-4/5" /> : <p className="mt-2 text-pretty font-(family-name:--font-display) text-[19px] leading-snug tracking-[-0.01em]">{sentence}</p>}
      <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{note}</p>
      <ul className="mt-4 flex-1">
        {loading
          ? [0, 1, 2].map((i) => <li key={i} className="py-2"><Skeleton className="h-9" /></li>)
          : rows.map((r) => (
              <li key={r.key} className="border-b border-border last:border-b-0">
                <Link href={r.href} className="group flex min-h-12 items-center gap-3 py-2.5">
                  {r.avatar}
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-foreground group-hover:underline">{r.name}</span>
                    {r.sub && <span className="block text-xs text-muted-foreground">{r.sub}</span>}
                  </span>
                </Link>
              </li>
            ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
        {action && <Link href={action.href} className={moreLink}>{action.label}</Link>}
        <Link href={all.href} className={moreLink}>{all.label}</Link>
      </div>
    </div>
  );
}
