'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import Link from 'next/link';
import { Trans, useTranslation } from 'react-i18next';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { Amount, Details, tileDetail, type Fmt, type HubResponse } from '@/components/holdings/DividendIncomeCard';
import { EyeOffIcon } from '@/components/icons/eye-off';
import { MoreIcon } from '@/components/icons/more';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { useUserSettings } from '@/hooks/use-user-settings';
import { slugToAssetPath } from '@/lib/assets/asset-type';
import type { IncomeEntry } from '@/lib/dividends/dividend-income';
import { displayCompanyName } from '@/lib/market-data/company-name';
import { menuPanel } from './PositionRow';
import { textLink, UpCard } from './UpCard';
import { upcomingPayments, useDividendFormat, useDividends } from './use-dividends';

const ROWS = 3;
const DAY_MS = 86_400_000;
const noSubscribe = () => () => {};

/**
 * The next payday in a sentence, then three rows. The year, every payment and
 * the Pro teaser are behind Expand. Nothing that pays means no card at all.
 */
export function DividendsCard({ symbols }: { symbols: string[] }) {
  const { t } = useTranslation('holdings');
  const fmt = useDividendFormat();
  const { dividendsHidden, setDividendsHidden } = useUserSettings();
  const [expanded, setExpanded] = useState(false);
  const [showUndo, setShowUndo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  // A payday notification opens the card for that visit even if it's hidden,
  // so the link never lands on nothing. Server snapshot false: no hash there.
  const fromNotification = useSyncExternalStore(noSubscribe, () => window.location.hash === '#dividends', () => false);
  const off = dividendsHidden && !fromNotification;
  const { data, isLoading, refetch, isFetching } = useDividends(symbols, !off);

  // The browser's own hash scroll fires before this card exists, so land on it once it has data.
  const landed = useRef(false);
  const ready = !!data;
  useEffect(() => {
    if (!ready || landed.current || window.location.hash !== '#dividends') return;
    landed.current = true;
    document.getElementById('dividends')?.scrollIntoView({ block: 'start' });
  }, [ready]);

  const save = async (hide: boolean) => {
    setSaving(true);
    setSaveFailed(false);
    try {
      await setDividendsHidden(hide);
      setShowUndo(hide);
    } catch {
      setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  };
  const saveError = saveFailed && <p role="alert" className="mt-2 text-xs text-destructive">{t('dividendHubSaveError')}</p>;

  if (showUndo) {
    return (
      <UpCard id="dividends" title={t('dividendHubTitle')}>
        <p role="status" className="mt-2.5 text-sm text-(--body)">{t('dividendHubHidden')}</p>
        <button type="button" autoFocus disabled={saving} onClick={() => save(false)} className={`${textLink} mt-3`}>{t('dividendHubUndo')}</button>
        {saveError}
      </UpCard>
    );
  }
  if (off) return null;
  if (data && data.holdings.length === 0 && data.missing.length === 0) return null;

  const pays = !!data && data.holdings.length > 0;
  return (
    <UpCard
      id="dividends"
      title={t('dividendHubTitle')}
      action={
        <>
          {pays && <button type="button" onClick={() => setExpanded(true)} aria-label={t('nextDivExpand')} className={textLink}>{t('perfCalExpand')}</button>}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger aria-label={t('dividendHubMenu')} className="hn-hit -mr-1.5 flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
              <MoreIcon className="h-4 w-4" aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className={menuPanel}>
              <DropdownMenuItem disabled={saving} onSelect={() => save(true)}><EyeOffIcon aria-hidden />{t('dividendHubHide')}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      }
    >
      {pays ? (
        <Body data={data} fmt={fmt} />
      ) : data ? (
        <p className="mt-2.5 text-sm text-(--body)">{t('dividendHubMissing', { list: data.missing.join(', ') })}</p>
      ) : isLoading || isFetching ? (
        <div aria-busy>
          <Skeleton className="mt-3 h-4 w-64 max-w-full" />
          <div className="mt-4 space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
        </div>
      ) : (
        <p role="alert" className="mt-2.5 text-sm text-(--body)">
          {t('dividendHubError')}{' '}
          <button type="button" onClick={() => refetch()} className={textLink}>{t('dividendHubRetry')}</button>
        </p>
      )}
      {saveError}

      {pays && (
        <Dialog open={expanded} onOpenChange={setExpanded}>
          <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader><DialogTitle>{t('dividendHubTitle')}</DialogTitle></DialogHeader>
            <Details data={data} upcoming={upcomingPayments(data)} nameOf={(s) => nameIn(data, s)} fmt={fmt} />
          </DialogContent>
        </Dialog>
      )}
    </UpCard>
  );
}

const nameIn = (data: HubResponse, symbol: string) => data.holdings.find((h) => h.symbol === symbol)?.name ?? symbol;

function Body({ data, fmt }: { data: HubResponse; fmt: Fmt }) {
  const { t } = useTranslation('holdings');
  const upcoming = upcomingPayments(data);
  const rows = upcoming.slice(0, ROWS);
  const waiting = data.holdings.filter((h) => !h.next && !rows.some((e) => e.symbol === h.symbol)).slice(0, ROWS - rows.length);
  const yearTotal = data.year ? upcoming.reduce((s, e) => s + (e.total ?? 0), 0) : 0;
  // The calculator projects these same holdings forward. Seeding never touches a saved calculator portfolio.
  const seed = data.holdings.flatMap((h) => (h.shares ? [{ ticker: h.symbol, name: h.name, mode: 'shares', value: String(h.shares) }] : []));

  return (
    <>
      <p className="mt-2.5 text-sm text-(--body)">
        <NextPayday upcoming={upcoming} today={data.today} fmt={fmt} />
        {yearTotal > 0 && <> {t(data.year!.hasProjected ? 'nextDivYearAbout' : 'nextDivYear', { amount: fmt.rounded(yearTotal) })}</>}
      </p>
      <ul className="mt-3 divide-y divide-(--border-subtle) border-t border-(--border-subtle)">
        {rows.map((e) => (
          <Row key={`${e.symbol}-${e.exDate}`} symbol={e.symbol} name={nameIn(data, e.symbol)} amount={<Amount entry={e} fmt={fmt} />} detail={tileDetail(e, t, fmt)} />
        ))}
        {waiting.map((h) => (
          <Row
            key={h.symbol}
            symbol={h.symbol}
            name={h.name}
            amount={<span className="text-[13px] text-muted-foreground">{t('dividendHubNotAnnouncedShort')}</span>}
            detail={h.last ? t('dividendHubLastPaidShort', { date: fmt.day(h.last.payDate ?? h.last.exDate) }) : ''}
          />
        ))}
      </ul>
      <Link href={seed.length > 0 ? `/tools/dividend?seed=${encodeURIComponent(JSON.stringify(seed))}` : '/tools/dividend'} className={`${textLink} mt-3 inline-block`}>
        {t('dividendHubCalculator')} <span aria-hidden>→</span>
      </Link>
    </>
  );
}

/** Only a known pay date counts as a payday. */
function NextPayday({ upcoming, today, fmt }: { upcoming: IncomeEntry[]; today: string; fmt: Fmt }) {
  const { t } = useTranslation('holdings');
  const next = upcoming.find((e) => e.payDate);
  if (!next) return <>{t('dividendHubNothingAnnounced')}</>;
  const count = Math.round((Date.parse(next.payDate!) - Date.parse(today)) / DAY_MS);
  const b = { b: <span className="font-semibold text-foreground" /> };
  if (next.kind === 'announced' && count <= 1) return <Trans t={t} i18nKey={count === 1 ? 'nextDivTomorrow' : 'nextDivToday'} components={b} />;
  return (
    <Trans
      t={t}
      i18nKey={next.kind === 'projected' ? 'dividendHubNextPaydayAbout' : 'dividendHubNextPayday'}
      count={count}
      values={{ date: fmt.day(next.payDate!), count }}
      components={b}
    />
  );
}

function Row({ symbol, name, amount, detail }: { symbol: string; name: string; amount: ReactNode; detail: string }) {
  return (
    <li>
      <Link href={slugToAssetPath(symbol)} title={symbol} className="group flex items-center gap-3 py-[9px]">
        <CompanyLogo ticker={symbol} name={name} size={28} decorative />
        <span className="min-w-0 flex-1 text-[13px] font-semibold underline-offset-[3px] group-hover:underline">{displayCompanyName(name, symbol)}</span>{' '}
        <span className="shrink-0 text-right">
          {amount}{' '}
          <span className="block text-[11px] tabular-nums text-muted-foreground">{detail}</span>
        </span>
      </Link>
    </li>
  );
}
