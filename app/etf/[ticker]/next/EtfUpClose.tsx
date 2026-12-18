'use client';

// Phase 3 of the ETF page (board A): "QQQ, up close" (the top 10, kinds of
// business or what it lends to, where the companies are based, what it costs)
// and "Funds like QQQ". Each card opens with one sentence from the fund's
// filings and is not drawn when it has nothing true to say.

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { textLink, UpCard } from '@/components/holdings-next/UpCard';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import type { FundInside, FundPair } from '@/lib/etf/fund-inside';
import { peersOf } from '@/lib/etf/peers';
import { cn } from '@/lib/utils';
import { holdingName } from '@/lib/etf/fund-name';

export type ComparedFund = FundPair & { name: string };

/** Other funds beside this one, with the overlap worked out on the server from every company in both. */
export function useFundCompare(ticker: string, others: string[]) {
  const list = others.join(',');
  return useQuery({
    queryKey: ['etf-compare', ticker, list],
    queryFn: async (): Promise<ComparedFund[]> => {
      const res = await fetch(`/api/etf/${encodeURIComponent(ticker)}/compare?with=${encodeURIComponent(list)}`);
      if (!res.ok) throw new Error(`compare ${res.status}`);
      return ((await res.json()) as { funds: ComparedFund[] }).funds;
    },
    enabled: !!ticker && others.length > 0,
    staleTime: 60 * 60 * 1000,
  });
}

/** What a yearly fee costs on $10,000: 0.18% is $18. */
function useFeeCost() {
  const locale = useIntlLocale();
  const usd = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return (fee: number) => usd.format(fee * 100);
}

/** Two funds this much alike hold nearly the same companies: the cheaper one is worth a sentence. */
const TWIN_OVERLAP = 90;
/** Past five rows the rest are one. */
const ROWS = 5;

interface Row { key: string; label: string; weight: number; href?: string }

/** Name, a bar in ink, its share. The bars are measured against the biggest row. */
function Bars({ rows }: { rows: Row[] }) {
  const locale = useIntlLocale();
  const max = Math.max(...rows.map((r) => r.weight), 1);
  const pct = (v: number) => `${v.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  return (
    <ul className="mt-4 space-y-2.5 tabular-nums">
      {rows.map((r) => (
        <li key={r.key} className="text-sm">
          <span className="flex items-baseline justify-between gap-3">
            {r.href ? (
              // clamp-ok: a company name in a one-line row, full name in the title
              <Link href={r.href} title={r.label} className="hn-hit truncate text-(--body) decoration-muted-foreground/50 underline-offset-[3px] hover:text-foreground hover:underline">{r.label}</Link>
            ) : (
              // clamp-ok: a sector or country name in a one-line row, full name in the title
              <span title={r.label} className="truncate text-(--body)">{r.label}</span>
            )}
            <span className="shrink-0 text-foreground">{pct(r.weight)}</span>
          </span>
          <span aria-hidden className="mt-1 block h-1.5 rounded-full bg-muted">
            <span className="block h-full rounded-full bg-foreground/70" style={{ width: `${Math.max(1, (r.weight / max) * 100)}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The biggest rows, and the rest as one when there are more than ROWS + 1. */
function topRows(rows: Row[], other: string): Row[] {
  if (rows.length <= ROWS + 1) return rows;
  return [...rows.slice(0, ROWS), { key: 'other', label: other, weight: rows.slice(ROWS).reduce((s, r) => s + r.weight, 0) }];
}

export function EtfUpClose({ ticker, inside }: { ticker: string; inside: FundInside }) {
  const { t } = useTranslation('stock');
  const { t: th } = useTranslation('holdings');
  const locale = useIntlLocale();
  const pct = (v: number) => `${Math.round(v).toLocaleString(locale)}%`;
  const cards: React.ReactNode[] = [];

  // The top 10.
  if (inside.count > 10) {
    const top = inside.holdings.slice(0, 10);
    const sum = top.reduce((s, h) => s + h.weight, 0);
    cards.push(
      <UpCard key="top" title={t(`etfNextUpTopTitle_${inside.kind}`, { pct: pct(sum), ticker })}>
        <p className="mt-1.5 text-sm text-muted-foreground">{t('etfNextUpTopSub', { count: inside.count.toLocaleString(locale) })}</p>
        <Bars rows={top.map((h) => ({ key: h.name, label: holdingName(h), weight: h.weight, href: h.kind === 'stock' && h.tickers[0] ? `/stock/${h.tickers[0]}` : undefined }))} />
      </UpCard>,
    );
  }

  // Kinds of business for a stock fund; what it lends to for a bond or mixed one.
  if (inside.kind === 'stocks' && inside.sectors.length > 0) {
    const rows = inside.sectors.map((s) => ({ key: s.name, label: th(`nextSector_${s.name.replace(/ /g, '')}`, { defaultValue: s.name }), weight: s.weight }));
    cards.push(
      <UpCard key="sectors" title={t('etfNextUpSectorsTitle', { sector: rows[0].label, pct: pct(rows[0].weight), ticker })}>
        <p className="mt-1.5 text-sm text-muted-foreground">{t('etfNextUpSectorsSub')}</p>
        <Bars rows={topRows(rows, t('etfNextUpOther'))} />
      </UpCard>,
    );
  } else if (inside.kind !== 'stocks' && inside.mix.length > 1) {
    const rows = inside.mix.map((m) => ({ key: m.kind, label: t(`etfNextMix_${m.kind}`, { defaultValue: m.kind }), weight: m.weight }));
    cards.push(
      <UpCard key="mix" title={t('etfNextUpMixTitle', { kind: rows[0].label, pct: pct(rows[0].weight), ticker })}>
        <p className="mt-1.5 text-sm text-muted-foreground">{t('etfNextUpMixSub')}</p>
        <Bars rows={topRows(rows, t('etfNextUpOther'))} />
      </UpCard>,
    );
  }

  // Where the companies are based. State Street's file has no countries, so SPY and DIA have none.
  if (inside.source === 'sec' && inside.countries.length > 0) {
    let regions: Intl.DisplayNames | null = null;
    try { regions = new Intl.DisplayNames([locale, 'en'], { type: 'region' }); } catch { /* names stay codes */ }
    const country = (code: string) => { try { return regions?.of(code) ?? code; } catch { return code; } };
    const rows = inside.countries.map((c) => ({ key: c.code, label: country(c.code), weight: c.weight }));
    cards.push(
      // "based in the US", not "based in United States".
      <UpCard key="countries" title={t('etfNextUpCountriesTitle', { country: t(`etfNextCountryIn_${rows[0].key}`, { defaultValue: rows[0].label }), pct: pct(rows[0].weight), ticker })}>
        <p className="mt-1.5 text-sm text-muted-foreground">{t('etfNextUpCountriesSub')}</p>
        <Bars rows={topRows(rows, t('etfNextUpOther'))} />
      </UpCard>,
    );
  }

  return (
    <section aria-labelledby="etf-up-close-title" className="mt-10 sm:mt-12">
      <h2 id="etf-up-close-title" className="font-(family-name:--font-display) text-2xl font-medium leading-[1.1] tracking-[-0.025em] sm:text-[30px] dark:font-semibold">
        {t('stockNextUpTitle', { name: ticker })}
      </h2>
      {cards.length > 0 && (
        <div className={cn('mt-4 grid gap-3 sm:mt-5 sm:gap-4', cards.length === 3 ? 'lg:grid-cols-3' : cards.length === 2 && 'md:grid-cols-2')}>{cards}</div>
      )}
      {inside.fee != null && <FeeCard ticker={ticker} fee={inside.fee} />}
    </section>
  );
}

/** "QQQ takes $18 a year from every $10,000. QQQM holds nearly the same companies for $15." */
function FeeCard({ ticker, fee }: { ticker: string; fee: number }) {
  const { t } = useTranslation('stock');
  const cost = useFeeCost();
  const { data: peers } = useFundCompare(ticker, peersOf(ticker));
  const twin = (peers ?? [])
    .filter((p) => p.fee != null && p.fee < fee && (p.overlap ?? 0) >= TWIN_OVERLAP)
    .sort((a, b) => a.fee! - b.fee!)[0];
  return (
    <section aria-labelledby="etf-fee-title" className="hn-card mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-4 p-5 sm:mt-4 sm:px-[26px] sm:py-6">
      <div className="max-w-[60ch]">
        <h3 id="etf-fee-title" className="font-(family-name:--font-display) text-[19px] font-medium leading-tight tracking-[-0.02em] sm:text-[21px] dark:font-semibold">
          {t('etfNextUpFeeTitle', { ticker, cost: cost(fee) })}
          {twin && <> {t('etfNextUpFeeTwin', { other: twin.ticker, cost: cost(twin.fee!) })}</>}
        </h3>
      </div>
      <Button asChild variant="outline" size="sm" className="max-sm:h-11">
        <Link href="/academy/index-funds-and-fees/fees-compound-too">{t('etfNextUpFeeLearn')}</Link>
      </Button>
    </section>
  );
}

/** "Funds like QQQ": fee on $10,000, companies, and how much of each is the same as QQQ. */
export function EtfFundsLike({ ticker }: { ticker: string }) {
  const { t } = useTranslation('stock');
  const locale = useIntlLocale();
  const cost = useFeeCost();
  const peers = peersOf(ticker);
  const { data, isPending, isError } = useFundCompare(ticker, peers);
  if (peers.length === 0 || isError || (!isPending && !data?.length)) return null;

  const rows = [...(data ?? [])].sort((a, b) => (b.overlap ?? -1) - (a.overlap ?? -1));
  const showOverlap = isPending || rows.some((r) => r.overlap != null);
  const cell = 'py-3 pl-4 text-right tabular-nums';

  return (
    <section aria-labelledby="funds-like-title" className="mt-14 sm:mt-16">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <h2 id="funds-like-title" className="font-(family-name:--font-display) text-2xl font-medium leading-[1.1] tracking-[-0.025em] sm:text-[30px] dark:font-semibold">
          {t('etfNextLikeTitle', { ticker })}
        </h2>
        {rows[0] && <Link href={`/tools/compare?tickers=${ticker},${rows[0].ticker}`} className={textLink}>{t('etfNextLikeCompare')}</Link>}
      </div>
      <p className="mt-3 max-w-[68ch] text-[15px] leading-relaxed text-(--body)">{t(showOverlap ? 'etfNextLikeIntro' : 'etfNextLikeIntroBonds', { ticker })}</p>
      <div className="hn-card mt-4 px-5 py-2 sm:px-[26px]">
        {/* A phone has no room for four columns: each fund is its name, then one line of figures. */}
        <ul aria-busy={isPending} className="text-sm sm:hidden">
          {isPending
            ? peers.map((p) => <li key={p} className="space-y-2 border-b border-border py-3"><Skeleton className="h-4 w-48 max-w-full" /><Skeleton className="h-3.5 w-56 max-w-full" /></li>)
            : rows.map((r) => (
              <li key={r.ticker} className="border-b border-border py-3">
                <Link href={`/etf/${r.ticker}`} className="group block">
                  <span className="font-medium text-foreground decoration-1 underline-offset-4 group-hover:underline">{r.name}</span>{' '}
                  <span className="font-mono text-xs text-muted-foreground">{r.ticker}</span>
                </Link>
                <p className="mt-1 tabular-nums text-(--body)">
                  {[
                    r.fee != null ? t('etfNextLikeRowFee', { cost: cost(r.fee) }) : t('etfNextLikeNoFee'),
                    t('etfNextLikeRowCount', { count: r.count, n: r.count.toLocaleString(locale) }),
                    r.overlap != null && t('etfNextLikeRowSame', { pct: `${Math.round(r.overlap)}%`, ticker }),
                  ].filter(Boolean).join(' · ')}
                </p>
              </li>
            ))}
        </ul>
        <table className="hidden w-full text-sm sm:table">
          <thead>
            <tr className="border-b border-border align-bottom text-xs text-muted-foreground">
              <th scope="col" className="py-3 text-left font-normal">{t('etfNextLikeFund')}</th>
              <th scope="col" className="py-3 pl-4 text-right font-normal">{t('etfNextLikeFee')}</th>
              <th scope="col" className="py-3 pl-4 text-right font-normal">{t('etfNextLikeCount')}</th>
              {showOverlap && <th scope="col" className="py-3 pl-4 text-right font-normal">{t('etfNextLikeSame', { ticker })}</th>}
            </tr>
          </thead>
          <tbody aria-busy={isPending}>
            {isPending
              ? peers.map((p) => (
                <tr key={p} className="border-b border-border last:border-0">
                  <td className="py-3"><Skeleton className="h-4 w-40 max-w-full" /></td>
                  <td className={cell}><Skeleton className="ml-auto h-4 w-10" /></td>
                  <td className={cell}><Skeleton className="ml-auto h-4 w-10" /></td>
                  <td className={cell}><Skeleton className="ml-auto h-4 w-10" /></td>
                </tr>
              ))
              : rows.map((r) => (
                <tr key={r.ticker} className="border-b border-border last:border-0">
                  <th scope="row" className="py-3 text-left font-normal">
                    <Link href={`/etf/${r.ticker}`} className="group block">
                      <span className="block font-medium text-foreground decoration-1 underline-offset-4 group-hover:underline">{r.name}</span>
                      <span className="block font-mono text-xs text-muted-foreground">{r.ticker}</span>
                    </Link>
                  </th>
                  <td className={cn(cell, 'text-foreground')}>{r.fee != null ? cost(r.fee) : <span className="text-muted-foreground">{t('etfNextLikeNoFee')}</span>}</td>
                  <td className={cn(cell, 'text-foreground')}>{r.count.toLocaleString(locale)}</td>
                  {showOverlap && <td className={cn(cell, 'text-foreground')}>{r.overlap != null ? `${Math.round(r.overlap)}%` : ''}</td>}
                </tr>
              ))}
          </tbody>
        </table>
        <p className="pb-3 pt-2 text-[13px] text-muted-foreground">{t(showOverlap ? 'etfNextLikeNote' : 'etfNextLikeNoteBonds', { ticker })}</p>
      </div>
    </section>
  );
}
