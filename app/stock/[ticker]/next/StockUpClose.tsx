'use client';

// Phase 3 of the stock page remake: "Your N shares are up $X" and
// "{name}, up close" (health, price of profit, earnings, where sales come from).
// Each card opens with one sentence from the data and is not drawn when it has
// nothing true to say.

import { useEffect, useId, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Trans, useTranslation } from 'react-i18next';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import type { CompetitorEntry } from '@/app/api/stock/[ticker]/competitors/route';
import { HealthBloom } from '@/components/finance/HealthBloom';
import { healthSummary } from '@/components/holdings-next/HealthCard';
import { Info, textLink, UpCard } from '@/components/holdings-next/UpCard';
import { glyph, signedMoney, signedPct, toneClass, money as fmtMoney, shareCount } from '@/components/holdings-next/format';
import { daysUntil, earningsTimeline } from '@/components/stock/EarningsCalendar';
import { EarningsDotChart } from '@/components/stock/EarningsDotChart';
import { EarningsEmailSignup } from '@/components/stock/EarningsEmailSignup';
import { EarningsRecap, useEarningsRecap } from '@/components/stock/EarningsRecap';
import { EarningsStoryButton } from '@/components/stock/EarningsStory';
import { buildExplainQuery, getGradeThresholds, getMethodology } from '@/components/stock/HealthScoreCard';
import type { HealthScoreHistoryPoint } from '@/components/stock/HealthScoreHistoryModal';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { useEarningsHistory } from '@/hooks/use-earnings-history';
import { useHomePortfolio } from '@/hooks/use-home-portfolio';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { useMarkWhenSeen } from '@/hooks/use-mark-path';
import { isLastSession } from '@/hooks/use-trading-session';
import { useUserSettings } from '@/hooks/use-user-settings';
import { todayET } from '@/lib/dates/calendar-format';
import { statementLabel, type FiscalTag } from '@/lib/finance/fiscal-label';
import { getGlossaryEntry } from '@/lib/finance/glossary';
import { healthCategoryLabel, type CategoryScore, type HealthScore } from '@/lib/finance/health-score';
import type { SectorBenchmarks } from '@/lib/finance/sector-benchmarks';
import { direction } from '@/lib/holdings/day-move';
import { displayCompanyName } from '@/lib/market-data/company-name';
import type { RevenuePart } from '@/lib/segments/select-breakdown';
import { cn } from '@/lib/utils';

const HealthScoreHistoryModal = dynamic(() => import('@/components/stock/HealthScoreHistoryModal').then((m) => m.HealthScoreHistoryModal), { ssr: false });

/** A quiet second tone for bars that are not the stock itself. */
const SOFT = 'color-mix(in oklch, var(--muted-foreground) 42%, var(--card))';

// ─── Your position ────────────────────────────────────────────────────────────

/**
 * "Your 30 shares are up $1,062.90." with what was paid against what it is
 * worth. Figures as My Holdings computes them, from the quotes Home uses, so
 * the three never disagree. Owners only: a sample position would be a made-up number.
 */
export function StockPosition({ ticker }: { ticker: string }) {
  const { t } = useTranslation('stock');
  const { roundNumbers } = useUserSettings();
  const home = useHomePortfolio();

  const h = home.holdings.find((x) => x.symbol.toUpperCase() === ticker.toUpperCase());
  const q = h ? home.quotes?.[h.symbol] : undefined;
  if (!h || !h.quantity || !q) return null;

  const cur = home.currency;
  const local = (usd: number) => usd * home.usdRate;
  const fx = home.toUsd(h);
  const worth = q.price * h.quantity * fx;
  const paid = h.avg_price ? h.avg_price * h.quantity * fx : null;
  const gain = paid != null ? worth - paid : null;
  const d = gain == null ? 'flat' : direction(local(gain), roundNumbers ? 0 : 2);
  const total = home.holdings.reduce((sum, x) => {
    const xq = home.quotes?.[x.symbol];
    return xq && x.quantity ? sum + xq.price * x.quantity * home.toUsd(x) : sum;
  }, 0);
  const share = total > 0 ? (worth / total) * 100 : null;
  const today = (q.change ?? 0) * h.quantity * fx;
  const todayDir = direction(local(today), roundNumbers ? 0 : 2);
  const m = (usd: number) => fmtMoney(local(usd), cur, roundNumbers);

  const titleKey = gain == null ? 'stockNextPosWorth' : d === 'up' ? 'stockNextPosUp' : d === 'down' ? 'stockNextPosDown' : 'stockNextPosEven';
  const amount = gain == null ? m(worth) : m(Math.abs(gain));
  // The bar is the larger of the two: paid then the gain on top, or worth then what was lost.
  const base = paid == null ? null : Math.max(paid, worth);

  return (
    <section aria-labelledby="position-title" id="nav-position" className="grid scroll-mt-20 items-center gap-x-12 gap-y-5 border-b border-border py-9 md:grid-cols-2 md:py-11">
      <div>
        <h2 id="position-title" className="text-balance font-(family-name:--font-display) text-2xl font-medium leading-[1.15] tracking-[-0.02em] text-foreground sm:text-[30px] dark:font-semibold">
          <Trans
            t={t}
            i18nKey={titleKey}
            count={h.quantity}
            values={{ shares: shareCount(h.quantity), amount }}
            components={{ amt: <span className={cn('whitespace-nowrap tabular-nums lining-nums', gain != null && toneClass(d))} /> }}
          />
        </h2>
        <p className="mt-2 text-sm text-muted-foreground tabular-nums">
          {gain != null && paid ? <>{t('stockNextPosPct', { pct: signedPct((gain / paid) * 100, roundNumbers) })} · </> : null}
          {share != null && <>{t('stockNextPosShare', { pct: share.toFixed(1) })} · </>}
          <Link href="/holdings" className={textLink}>{t('positionHoldingsLink')}</Link>
        </p>
      </div>
      <div className="tabular-nums">
        {base != null && paid != null && (
          <div aria-hidden className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-muted">
            <span className="rounded-l-full" style={{ width: `${(Math.min(paid, worth) / base) * 100}%`, background: SOFT }} />
            <span className="flex-1 rounded-r-full" style={{ background: d === 'down' ? 'var(--loss)' : d === 'up' ? 'var(--gain)' : 'transparent' }} />
          </div>
        )}
        <dl className="mt-2.5 flex flex-wrap justify-between gap-x-6 gap-y-1 text-sm text-(--body)">
          {paid != null && (
            <div className="flex gap-1.5"><dt>{t('stockNextPosPaid')}</dt><dd className="font-medium text-foreground">{m(paid)}</dd></div>
          )}
          <div className="flex gap-1.5"><dt>{t('stockNextPosNow')}</dt><dd className="font-medium text-foreground">{m(worth)}</dd></div>
        </dl>
        <dl className="mt-1 flex flex-wrap justify-between gap-x-6 gap-y-1 text-[13px] text-muted-foreground">
          <div className="flex gap-1.5">
            <dt>{isLastSession(home.session) ? t('positionLastSession') : t('positionToday')}</dt>
            <dd className={toneClass(todayDir)}>{glyph(todayDir)} {signedMoney(local(today), cur, roundNumbers)}</dd>
          </div>
          {h.avg_price ? (
            <div className="flex gap-1.5"><dt>{t('positionAvgCost')}</dt><dd>{t('stockNextPosPerShare', { amount: m(h.avg_price * fx) })}</dd></div>
          ) : (
            <div><dd>{t('positionNoCost')}</dd></div>
          )}
        </dl>
      </div>
    </section>
  );
}

// ─── Up close ─────────────────────────────────────────────────────────────────

interface UpCloseProps {
  ticker: string;
  name: string;
  sector: string | null;
  industry: string | null;
  /** The snapshot's statistics: the stock's own P/E. */
  pe: number | null;
  onSignalsReady?: (signals: HealthScore['metricSignals']) => void;
}

/** "{name}, up close": four cards, the board's 5/7 then 7/5. A card with nothing to say is not drawn; one left alone takes the row. */
export function StockUpClose({ ticker, name, sector, industry, pe, onSignalsReady }: UpCloseProps) {
  const { t } = useTranslation('stock');
  return (
    <section aria-labelledby="up-close-title" className="mt-10 sm:mt-12">
      <h2 id="up-close-title" className="font-(family-name:--font-display) text-2xl font-medium leading-[1.1] tracking-[-0.025em] sm:text-[30px] dark:font-semibold">
        {t('stockNextUpTitle', { name })}
      </h2>
      <div className="mt-4 grid gap-3 sm:mt-5 sm:gap-4 lg:grid-cols-12 lg:[&>:nth-child(4n+1)]:col-span-5 lg:[&>:nth-child(4n+2)]:col-span-7 lg:[&>:nth-child(4n+3)]:col-span-7 lg:[&>:nth-child(4n+4)]:col-span-5 lg:[&>:last-child:nth-child(odd)]:col-span-full">
        <HealthCard ticker={ticker} onSignalsReady={onSignalsReady} />
        <ValueCard ticker={ticker} name={name} sector={sector} industry={industry} pe={pe} />
        <EarningsCard ticker={ticker} name={name} />
        <SegmentsCard ticker={ticker} />
      </div>
    </section>
  );
}

function CardSkeleton({ title }: { title: string }) {
  return (
    <UpCard title={title}>
      <div aria-busy className="mt-3 space-y-3"><Skeleton className="h-4 w-48 max-w-full" /><Skeleton className="h-40 w-full rounded-xl" /></div>
    </UpCard>
  );
}

// ─── Health ───────────────────────────────────────────────────────────────────

/** Petals in ink, weaker ones fainter: health is not a gain or a loss, so no signal colour. */
const petal = (r: number) => `color-mix(in oklch, var(--foreground) ${r >= 0.7 ? 82 : r >= 0.45 ? 52 : 26}%, transparent)`;

function HealthCard({ ticker, onSignalsReady }: { ticker: string; onSignalsReady?: UpCloseProps['onSignalsReady'] }) {
  const { t } = useTranslation('stock');
  const { t: th } = useTranslation('holdings');
  const { open: openAIPanel } = useAIPanel();
  // The Home path's "Open the Health Score of a stock you follow" step.
  const seenRef = useMarkWhenSeen('health_score');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyMounted, setHistoryMounted] = useState(false);

  // Same keys as the old card and the Key Numbers grid.
  const { data, isPending } = useQuery<{ success: boolean; data?: HealthScore }>({
    queryKey: ['health-score', ticker],
    queryFn: async () => (await fetch(`/api/stock/${ticker}/health-score`)).json(),
    staleTime: 60 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
  });
  const { data: historyData } = useQuery<{ success: boolean; data?: HealthScoreHistoryPoint[] }>({
    queryKey: ['health-score-history', ticker],
    queryFn: async () => (await fetch(`/api/stock/${ticker}/health-score/history`)).json(),
    staleTime: 60 * 60 * 1000,
    gcTime: 120 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (data?.success && data.data?.metricSignals) onSignalsReady?.(data.data.metricSignals);
  }, [data, onSignalsReady]);

  const title = t('healthCardTitle');
  if (isPending) return <CardSkeleton title={title} />;
  if (!data?.success || !data.data) return null;
  const hs = data.data;

  const info = (
    <Info label={title} className="max-h-(--radix-popover-content-available-height) w-72 space-y-2 overflow-y-auto">
      <p>{t('healthMethodologyIntro')}</p>
      <dl className="space-y-1">
        {getMethodology(t).map((m) => (
          <div key={m.name}><dt className="inline font-semibold">{m.name}. </dt><dd className="inline text-muted-foreground">{m.desc} {t('healthMethodologyPoints', { count: m.max })}</dd></div>
        ))}
      </dl>
      <dl className="grid grid-cols-[auto_auto_1fr] gap-x-3 gap-y-1 border-t border-border pt-2">
        {getGradeThresholds(t).map(({ grade, range, label }) => (
          <div key={grade} className="col-span-3 grid grid-cols-subgrid">
            <dt className="font-semibold">{grade}</dt><dd className="tabular-nums text-muted-foreground">{range}</dd><dd className="text-muted-foreground">{label}</dd>
          </div>
        ))}
      </dl>
      <p className="text-muted-foreground">{t('healthMethodologyDisclaimer')}</p>
    </Info>
  );

  // Too little of the company's financials to grade: said out loud, no number pretends.
  if (hs.insufficientData) {
    return (
      <UpCard title={t('healthNotRated')} beside={info}>
        <p className="mt-2 text-sm text-(--body)">{t('healthNotRatedBody')}</p>
      </UpCard>
    );
  }

  const name = (c: CategoryScore) => th(`nextHealthCat_${c.name.replace(/ /g, '')}`, { defaultValue: healthCategoryLabel(c.name) });
  const history = historyData?.success ? historyData.data ?? [] : [];
  const trend = history.length >= 2 ? history[history.length - 1].score - history[history.length - 2].score : null;
  const sentence = healthSummary(hs.categories, name, th) || hs.summary;

  return (
    <UpCard id="nav-health" title={sentence} beside={info}>
      <div ref={seenRef}>
        <p className="mt-1.5 text-sm text-muted-foreground tabular-nums">{t('stockNextHealthScore', { score: hs.score, grade: hs.grade })}</p>
        {/* Everything in the picture is in the rows under it. */}
        <div aria-hidden className="flex justify-center pb-2 pt-5">
          <HealthBloom score={hs.score} grade={hs.grade} categories={hs.categories} size={176} color={petal} scoreOnly className="font-(family-name:--font-display) tabular-nums" />
        </div>
        <ul className="tabular-nums">
          {hs.categories.map((c) => {
            const known = c.dataAvailable !== false;
            return (
              <li key={c.name}>
                <Popover>
                  <PopoverTrigger className="group flex min-h-9 w-full items-center justify-between gap-3 text-left text-sm text-(--body)">
                    <span className="decoration-muted-foreground/50 underline-offset-[3px] group-hover:underline">{name(c)}</span>
                    <span className="text-foreground">{known ? t('stockNextHealthOf', { score: c.score, max: c.max }) : th('nextHealthNoData')}</span>
                  </PopoverTrigger>
                  <PopoverContent align="start" collisionPadding={16} className="w-72 p-3 text-xs leading-relaxed">
                    <p>{getGlossaryEntry(healthCategoryLabel(c.name))?.description}</p>
                    {known && <p className="mt-2 text-muted-foreground">{c.label}</p>}
                  </PopoverContent>
                </Popover>
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" onClick={() => openAIPanel({ query: buildExplainQuery(ticker, hs) })} className={textLink}>{t('stockNextHealthExplain')}</button>
          {trend !== null && (
            <button type="button" onClick={() => { setHistoryMounted(true); setHistoryOpen(true); }} className={cn(textLink, 'tabular-nums')}>
              {trend === 0 ? t('stockNextHealthSame') : t(trend > 0 ? 'stockNextHealthRose' : 'stockNextHealthFell', { count: Math.abs(trend) })}
            </button>
          )}
        </div>
      </div>
      {historyMounted && <HealthScoreHistoryModal ticker={ticker} open={historyOpen} onOpenChange={setHistoryOpen} history={history} />}
    </UpCard>
  );
}

// ─── What $1 of profit costs ──────────────────────────────────────────────────

function ValueCard({ ticker, name, sector, industry, pe }: { ticker: string; name: string; sector: string | null; industry: string | null; pe: number | null }) {
  const { t } = useTranslation('stock');
  // Same keys as the rival pills and the Key Numbers grid, so nothing is fetched twice.
  const { data: comp } = useQuery<{ competitors: CompetitorEntry[] }>({
    queryKey: ['stock-competitors', ticker],
    queryFn: () => fetch(`/api/stock/${ticker}/competitors`).then((r) => r.json()),
    staleTime: 24 * 60 * 60 * 1000,
  });
  const rivals = comp?.competitors ?? [];
  const { data: peers, isPending: peersPending } = useQuery<{ pe: Record<string, number | null> }>({
    queryKey: ['stock-peer-pe', ticker, rivals.map((r) => r.ticker).join(',')],
    queryFn: async () => {
      const res = await fetch(`/api/stock/${ticker}/peer-pe?peers=${rivals.map((r) => r.ticker).join(',')}`);
      if (!res.ok) throw new Error(`peer-pe ${res.status}`);
      return res.json();
    },
    enabled: rivals.length > 0,
    staleTime: 12 * 60 * 60 * 1000,
  });
  const { data: bench, isPending: benchPending } = useQuery<{ groupLabel: string | null; benchmarks: SectorBenchmarks }>({
    queryKey: ['sector-benchmarks', sector ?? '', industry ?? ''],
    queryFn: async () => {
      const path = encodeURIComponent(sector || industry || '');
      const qs = industry ? `?industry=${encodeURIComponent(industry)}` : '';
      return (await fetch(`/api/sector-benchmarks/${path}${qs}`)).json();
    },
    enabled: !!sector || !!industry,
    staleTime: 12 * 60 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const title = t('stockNextValueTitle');
  // No profit, no price for it: the card has nothing true to say.
  if (pe == null || pe <= 0) return null;
  if ((rivals.length > 0 && peersPending) || ((!!sector || !!industry) && benchPending)) return <CardSkeleton title={title} />;

  const typical = bench?.benchmarks?.pe_ratio;
  const group = bench?.groupLabel ?? industry ?? sector ?? '';
  const rows = [
    { key: ticker, label: name, value: pe, self: true },
    ...rivals.map((r) => ({ key: r.ticker, label: displayCompanyName(r.name, r.ticker), value: peers?.pe?.[r.ticker] ?? null, self: false })),
    ...(typical ? [{ key: 'typical', label: t('stockNextValueTypical', { group }), value: typical.median, self: false }] : []),
  ];
  const priced = rows.filter((r) => r.value != null) as Array<(typeof rows)[number] & { value: number }>;
  if (priced.length < 2) return null;
  priced.sort((a, b) => a.value - b.value);
  const noProfit = rows.filter((r) => r.value == null);
  // One far-off rival (a P/E of 800 on a collapsed profit) would flatten every other bar: the scale stops at
  // 2.5 times the middle value, and a longer bar runs to the end with its real number beside it.
  const mid = priced[Math.floor(priced.length / 2)].value;
  const max = Math.min(Math.max(...priced.map((r) => r.value)), mid * 2.5);

  const sentence = typical
    ? pe < typical.p25 ? t('stockNextValueCheaper', { group })
      : pe > typical.p75 ? t('stockNextValueDearer', { group })
        : t('stockNextValueUsual', { group })
    : rankSentence(priced.filter((r) => !r.self && r.value > pe).length, priced.length - 1);
  function rankSentence(dearer: number, total: number) {
    return dearer === total ? t('stockNextValueLowest') : dearer === 0 ? t('stockNextValueHighest') : t('stockNextValueRank', { count: dearer, total });
  }
  const usd = (v: number) => `$${v.toFixed(2)}`;
  const pe$ = getGlossaryEntry('P/E');

  return (
    <UpCard
      title={sentence}
      beside={pe$ ? <Info label={t('stockNextValueSub')}><p>{pe$.description}</p></Info> : undefined}
      className="flex flex-col"
    >
      <p className="mt-1.5 text-sm text-muted-foreground">{t('stockNextValueSub')}</p>
      <ul className="my-auto pt-4 tabular-nums">
        {priced.map((r) => (
          <li key={r.key} className="grid min-h-11 grid-cols-[minmax(0,8.5rem)_1fr] sm:grid-cols-[minmax(0,12rem)_1fr] items-center gap-4">
            {/* clamp-ok: a company name in a dense row, full name in the title */}
            <span title={r.label} className={cn('truncate text-sm', r.self ? 'font-semibold text-foreground' : 'text-(--body)')}>{r.label}</span>
            <span className="flex items-center gap-2.5">
              <span aria-hidden className="h-2.5 rounded-full" style={{ width: `${Math.max(2, Math.min(1, r.value / max) * 80)}%`, background: r.self ? 'var(--foreground)' : SOFT }} />
              <span className={cn('text-sm', r.self ? 'font-semibold text-foreground' : 'text-foreground')}>{usd(r.value)}</span>
            </span>
          </li>
        ))}
      </ul>
      {noProfit.length > 0 && (
        <p className="mt-1 text-[13px] text-muted-foreground">{t('stockNextValueNoProfit', { names: new Intl.ListFormat('en', { type: 'conjunction' }).format(noProfit.map((r) => r.label)) })}</p>
      )}
      <p className="mt-3 text-[13px] text-muted-foreground">{t('stockNextValueNote')}</p>
    </UpCard>
  );
}

// ─── Earnings ─────────────────────────────────────────────────────────────────

function EarningsCard({ ticker, name }: { ticker: string; name: string }) {
  const { t } = useTranslation('stock');
  const today = todayET();
  const { data, isPending } = useEarningsHistory(ticker);
  const { data: recap } = useEarningsRecap(ticker);
  const [recapOpen, setRecapOpen] = useState(false);
  const recapId = useId();

  if (isPending) return <CardSkeleton title={t('earningsCardTitle')} />;
  if (!data?.length) {
    return (
      <UpCard id="nav-earnings" title={t('earningsCardTitle')}>
        <p className="mt-2 text-sm text-(--body)">{t('earningsNoData')}</p>
      </UpCard>
    );
  }

  const { recent, nextEvent, columns } = earningsTimeline(data, today, t);
  // The streak from the newest report back. An unconfirmed actual is not counted, as in the chart's own tally.
  const verdicts = recent
    .filter((e) => !e.unconfirmed && e.epsActual != null && e.epsEstimate != null)
    .map((e) => Math.sign(Math.round((e.epsActual! - e.epsEstimate!) * 100)));
  let streak = 0;
  while (streak < verdicts.length && verdicts[streak] === verdicts[0]) streak++;
  const sentence = !verdicts.length ? t('earningsCardTitle')
    : verdicts[0] > 0 ? t('stockNextEarnBeat', { count: streak })
      : verdicts[0] < 0 ? t('stockNextEarnMissed', { count: streak })
        : t('stockNextEarnMet');
  const days = nextEvent ? daysUntil(nextEvent.date, today) : null;
  const hasRecap = !!(recap?.recap?.reportDate ?? recap?.locked?.reportDate);
  const when = (d: string) => new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' }).format(new Date(`${d}T12:00:00Z`));

  return (
    <UpCard id="nav-earnings" title={sentence}>
      <p className="mt-1.5 text-sm text-muted-foreground">{t('stockNextEarnSub')}</p>
      {recent.length > 0 && <div className="mt-4"><EarningsDotChart key={ticker} columns={columns} /></div>}

      <div className="mt-4 border-t border-border pt-3.5 text-sm text-(--body)">
        {nextEvent ? (
          <p className="tabular-nums">
            {days === 0 ? t('stockNextEarnNextToday') : days === 1 ? t('stockNextEarnNextTomorrow') : t('stockNextEarnNext', { date: when(nextEvent.date), count: days ?? 0 })}
            {hourKey(nextEvent.hour) && <span className="text-muted-foreground"> {t(hourKey(nextEvent.hour)!)}</span>}
            {nextEvent.estimated && <span className="text-muted-foreground"> {t('stockNextEarnProjected')}</span>}
          </p>
        ) : recent.length > 0 ? (
          <p className="text-muted-foreground">{t('earningsDateNotAnnounced')}</p>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 empty:hidden">
          <EarningsStoryButton ticker={ticker} />
          {hasRecap && (
            <button type="button" aria-expanded={recapOpen} aria-controls={recapId} onClick={() => setRecapOpen(!recapOpen)} className={textLink}>
              {t(recapOpen ? 'stockNextEarnRecapHide' : 'stockNextEarnRecapShow')}
            </button>
          )}
        </div>
        {hasRecap && <div id={recapId} hidden={!recapOpen} className="hn-pop mt-3"><EarningsRecap data={recap} /></div>}
        {nextEvent && (
          <div className="mt-3">
            <EarningsEmailSignup
              symbol={ticker}
              name={name}
              date={nextEvent.date}
              estimate={nextEvent.epsEstimate}
              last={recent[0] && !recent[0].unconfirmed ? { date: recent[0].date, actual: recent[0].epsActual, estimate: recent[0].epsEstimate } : null}
            />
          </div>
        )}
      </div>
    </UpCard>
  );
}

/** The same hour codes the old card reads. */
function hourKey(hour: string): 'stockNextEarnPre' | 'stockNextEarnPost' | null {
  const h = hour.toLowerCase();
  if (h === 'pre market' || h === 'bmo' || h === 'before-market-open') return 'stockNextEarnPre';
  if (h === 'after hours' || h === 'amc' || h === 'after-market-close') return 'stockNextEarnPost';
  return null;
}

// ─── Where the sales come from ────────────────────────────────────────────────

interface IncomeRow { fiscal_date: string; fiscal?: FiscalTag | null; revenue?: number | null; reported_currency?: string | null }
/** Four tones of ink, darkest for the biggest part. */
const PART_TONES = ['var(--foreground)', 'color-mix(in oklch, var(--foreground) 58%, var(--card))', 'color-mix(in oklch, var(--foreground) 32%, var(--card))', 'color-mix(in oklch, var(--foreground) 16%, var(--card))'];

function SegmentsCard({ ticker }: { ticker: string }) {
  const { t } = useTranslation('stock');
  const locale = useIntlLocale();
  // Same key and request as the stage's business view and the revenue flow.
  const { data: fin } = useQuery<{ success: boolean; data?: IncomeRow[]; fx?: { rate: number } | null }>({
    queryKey: ['stock-financials', ticker, 'income', 'quarterly'],
    queryFn: async () => {
      const res = await fetch(`/api/stock/${ticker}/financials?type=income&period=quarterly`);
      if (!res.ok) throw new Error(`financials ${res.status}`);
      return res.json();
    },
    staleTime: 15 * 60 * 1000,
  });
  const [now] = useState(() => Date.now());
  const row = (fin?.data ?? []).find((r) => r.revenue && now - Date.parse(r.fiscal_date) <= 400 * 86_400_000) ?? null;
  const fxRate = fin?.fx?.rate ?? 1;
  const { data: seg } = useQuery<{ success: boolean; parts: RevenuePart[] | null }>({
    queryKey: ['stock-segments', ticker, row?.fiscal_date, 'quarterly', fxRate],
    queryFn: () => fetch(`/api/stock/${ticker}/segments?periodEnd=${row!.fiscal_date}&revenue=${row!.revenue! * fxRate}&period=quarterly`).then((r) => r.json()),
    enabled: !!row?.revenue,
    staleTime: 24 * 60 * 60 * 1000,
    gcTime: 48 * 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: false,
  });

  // About a third of filers break out nothing usable: then there is no card.
  const parts = (seg?.parts ?? []).map((p) => ({ ...p, value: p.value / fxRate })).filter((p) => p.value > 0).sort((a, b) => b.value - a.value);
  if (!row || parts.length < 2) return null;
  const total = parts.reduce((s, p) => s + p.value, 0);
  const shown = parts.length > 4 ? [...parts.slice(0, 3), { label: t('stockNextSegOther'), value: parts.slice(3).reduce((s, p) => s + p.value, 0) }] : parts;
  const pct = (v: number) => `${Math.round((v / total) * 100)}%`;
  const currency = row.reported_currency || 'USD';
  const amount = (v: number) => new Intl.NumberFormat(locale, { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(v);

  return (
    <UpCard id="nav-revenue-parts" title={t('stockNextSegTitle', { part: shown[0].label, pct: pct(shown[0].value) })} className="flex flex-col">
      <p className="mt-1.5 text-sm text-muted-foreground">{t('stockNextSegSub', { period: statementLabel(t, row, false) })}</p>
      <div className="my-auto pt-5">
        <div aria-hidden className="flex h-12 gap-0.5 overflow-hidden rounded-lg">
          {shown.map((p, i) => <span key={p.label} style={{ width: `${(p.value / total) * 100}%`, background: PART_TONES[i] }} />)}
        </div>
        <ul className="mt-4 tabular-nums">
          {shown.map((p, i) => (
            <li key={p.label} className="flex items-center gap-2.5 py-1.5 text-sm">
              <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: PART_TONES[i] }} />
              <span className="min-w-0 flex-1 text-(--body)">{p.label}</span>
              <span className="text-muted-foreground">{pct(p.value)}</span>
              <span className="w-16 text-right text-foreground">{amount(p.value)}</span>
            </li>
          ))}
        </ul>
      </div>
    </UpCard>
  );
}
