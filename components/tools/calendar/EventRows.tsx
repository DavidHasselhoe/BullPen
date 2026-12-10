'use client';

import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { PriceUpIcon } from '@/components/icons/price-up';
import { PriceDownIcon } from '@/components/icons/price-down';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { StockRelationTag, type StockRelation } from '@/components/company/StockMark';
import { slugToAssetPath } from '@/lib/assets/asset-type';
import { displayCompanyName } from '@/lib/market-data/company-name';
import { cn } from '@/lib/utils';
import { epsVerdict } from './day-view';
import { fmtEPS } from './format';
import type { DividendItem, EarningsItem, IPOItem, SplitItem, UnifiedEvent } from './types';

const NOTE = 'text-xs text-muted-foreground';
const FIGURE = 'font-mono text-sm font-semibold tabular-nums text-foreground';

interface EventRowProps {
  event: UnifiedEvent;
  /** In the user's holdings or watchlist; null for neither. */
  relation: StockRelation | null;
  isPast: boolean;
}

/** One company on the selected day: logo, name and ticker, with the day's figure on the right. Opens the stock page. */
export function EventRow({ event, relation, isPast }: EventRowProps) {
  const { t } = useTranslation('tools');
  const name = displayCompanyName(event.name || event.symbol, event.symbol);
  const estimated = event.type === 'earnings' && (event.raw as EarningsItem).date_estimated;
  const row = '-mx-2 flex min-h-[52px] items-center gap-3 rounded-lg px-2 py-1.5';
  const content = (
    <>
      <CompanyLogo
        name={name}
        ticker={event.symbol}
        logoUrl={event.logoUrl}
        size={32}
        decorative
        className="ring-1 ring-border/40"
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-foreground" title={name}>{name}</span>
        <span className="mt-0.5 flex items-center gap-1.5">
          <span className="font-mono text-xs text-muted-foreground">{event.symbol}</span>
          {relation && <StockRelationTag relation={relation} />}
          {estimated && (
            <span className="rounded border border-dashed border-border px-1 text-xs leading-4 text-muted-foreground" title={t('calendarEstimatedDateHint')}>
              {t('calendarEstimatedDate')}
            </span>
          )}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end">
        <Figure event={event} isPast={isPast} />
      </span>
    </>
  );
  // A company that has filed but not listed yet can lack a ticker, so there is no page to open.
  if (!event.symbol) return <div className={row}>{content}</div>;
  return (
    <Link
      href={slugToAssetPath(event.symbol)}
      className={cn(row, 'transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}
    >
      {content}
    </Link>
  );
}

function Figure({ event, isPast }: { event: UnifiedEvent; isPast: boolean }) {
  switch (event.type) {
    case 'earnings':
      return <EarningsFigure item={event.raw as EarningsItem} isPast={isPast} />;
    case 'dividends': {
      const { dividend_amount: amount } = event.raw as DividendItem;
      if (amount == null) return null;
      return <span className={FIGURE}>${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}</span>;
    }
    case 'splits':
      return <span className={FIGURE}>{(event.raw as SplitItem).ratio}</span>;
    case 'ipo': {
      const { price_from: low, price_to: high, exchange } = event.raw as IPOItem;
      const price = [...new Set([low, high])].filter((p) => p != null).map((p) => `$${p}`).join('-');
      return (
        <>
          {price && <span className={FIGURE}>{price}</span>}
          {exchange && <span className={NOTE}>{exchange}</span>}
        </>
      );
    }
  }
}

function EarningsFigure({ item, isPast }: { item: EarningsItem; isPast: boolean }) {
  const { t } = useTranslation('tools');
  const verdict = epsVerdict(item);
  const expected = item.eps_estimate != null ? fmtEPS(item.eps_estimate) : null;

  if (item.eps_actual == null && !isPast) {
    if (!expected) return <span className={NOTE}>{t('calendarNoForecast')}</span>;
    return (
      <>
        <span className={FIGURE}>{expected}</span>
        <span className={NOTE}>{t('calendarExpected')}</span>
      </>
    );
  }
  return (
    <>
      <span className="flex items-center gap-2">
        {verdict && (
          <span
            className={cn(
              'inline-flex items-center gap-0.5 text-xs font-semibold',
              verdict === 'beat' ? 'text-emerald-700 dark:text-emerald-400'
                : verdict === 'missed' ? 'text-red-700 dark:text-red-400'
                : 'text-muted-foreground',
            )}
          >
            {verdict === 'beat' && <PriceUpIcon className="h-3 w-3" aria-hidden />}
            {verdict === 'missed' && <PriceDownIcon className="h-3 w-3" aria-hidden />}
            {t(`calendarVerdict_${verdict}`)}
          </span>
        )}
        {item.eps_actual != null
          ? <span className={FIGURE}>{fmtEPS(item.eps_actual)}</span>
          : <span className={NOTE}>{t('calendarNoResult')}</span>}
      </span>
      {expected && <span className={NOTE}>{t('calendarAmountExpected', { amount: expected })}</span>}
    </>
  );
}
