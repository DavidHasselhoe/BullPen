'use client';

// The stage's second view on a commodity page: you can't buy an ounce here, so
// these are the funds and companies that follow it, with today's move read
// against the spot price on top. The old "Ways to own" card, in the stage.

import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { useCommodityData } from '@/components/asset/CommodityInsights';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { StockRelationTag } from '@/components/company/StockMark';
import { glyph, toneClass } from '@/components/holdings-next/format';
import { Skeleton } from '@/components/ui/skeleton';
import { useHoldings } from '@/hooks/use-holdings';
import { slugToAssetPath, type Commodity } from '@/lib/assets/asset-type';
import { direction } from '@/lib/holdings/day-move';
import { cn } from '@/lib/utils';
import { StageTitle } from '../../../stock/[ticker]/next/StockStage';
import type { Move } from '../../../stock/[ticker]/next/StockOpening';
import type { Fmt } from './AssetOpening';

function Change({ pct }: { pct: number }) {
  const d = direction(pct);
  return (
    <span className={cn('block font-mono text-xs tabular-nums', toneClass(d), d === 'flat' && 'text-muted-foreground')}>
      {glyph(d)} {Math.abs(pct).toFixed(2)}%
    </span>
  );
}

export function OwnView({ ticker, commodity, move, fmt, toggle }: { ticker: string; commodity: Commodity; move: Move; fmt: Fmt; toggle: React.ReactNode }) {
  const { t } = useTranslation('stock');
  const { data, isLoading } = useCommodityData(ticker);
  const { data: holdings } = useHoldings();
  const owned = new Set((holdings ?? []).map((h) => h.symbol.toUpperCase()));
  const name = t(`commodityName_${commodity.id}`);
  const noun = t(`commodityNoun_${commodity.id}`);
  const quotes = new Map((data?.own ?? []).map((q) => [q.ticker, q]));
  const kindLabel = (kind: string) => (kind === 'producer' ? t(`commodityOwnKind_producer_${commodity.group}`) : t(`commodityOwnKind_${kind}`));

  return (
    <>
      <StageTitle title={t('commodityOwnTitle', { name: noun })} sub={t(`commodityOwnIntro_${commodity.group}`, { name: noun })} toggle={toggle} />
      <ul className="mt-5 divide-y divide-border border-y border-border">
        {/* The spot price first: the line every row is read against. */}
        <li className="flex items-center gap-3 py-3">
          <CompanyLogo name={name} ticker={commodity.ticker} size={36} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-foreground">{t('commodityOwnSpot', { name })}</p>
            <p className="font-mono text-xs text-muted-foreground">{commodity.ticker}</p>
          </div>
          {move.hasPrice && (
            <span className="text-right">
              <span className="block font-mono text-sm tabular-nums text-foreground">{fmt(move.price)}</span>
              <Change pct={move.pct} />
            </span>
          )}
        </li>
        {commodity.own.map((o) => {
          const q = quotes.get(o.ticker);
          return (
            <li key={o.ticker}>
              <Link
                href={slugToAssetPath(o.ticker, o.kind === 'producer' ? 'Common Stock' : 'ETF')}
                className="-mx-2 flex min-h-14 items-center gap-3 rounded-md px-2 py-3 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <CompanyLogo name={o.name} ticker={o.ticker} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-medium text-foreground">
                    <span className="font-mono">{o.ticker}</span>
                    {/* clamp-ok: fund names are short proper nouns */}
                    <span className="truncate font-normal text-muted-foreground" title={o.name}>{o.name}</span>
                    {owned.has(o.ticker) && <StockRelationTag relation="owned" />}
                  </p>
                  <p className="text-xs text-muted-foreground">{kindLabel(o.kind)}</p>
                </div>
                {q ? (
                  <span className="text-right">
                    <span className="block font-mono text-sm tabular-nums text-foreground">{fmt(q.price)}</span>
                    <Change pct={q.changePct} />
                  </span>
                ) : isLoading ? <Skeleton className="h-9 w-16" /> : null}
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 max-w-[70ch] text-xs leading-relaxed text-muted-foreground">{t(`commodityOwnNote_${commodity.group}`)}</p>
    </>
  );
}
