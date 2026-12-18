/**
 * The fund's facts in the first HTML, under the page (as StockGlance is under
 * the stock page): what it holds, its 10 biggest, its fee and size, with the
 * filing it came from. Server only; styled by stock-next.css's .sn-seo.
 */

import Link from 'next/link';
import type { TFunction } from 'i18next';
import type { FundInside } from '@/lib/etf/fund-inside';
import { holdingName } from '@/lib/etf/fund-name';

/** `th`: a t loaded with the holdings namespace, where the sector names live. */
export function EtfSeo({ ticker, name, inside, locale, t, th }: { ticker: string; name: string; inside: FundInside; locale: string; t: TFunction; th: TFunction }) {
  const top = inside.holdings.slice(0, 10);
  const pct = (v: number, digits = 1) => `${v.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
  const day = (d: string) => new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));
  const usd = (v: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(v);
  // "$498.9 billion", as the ledger above says it.
  const size = (v: number) => `$${new Intl.NumberFormat(locale, { notation: 'compact', compactDisplay: 'long', maximumFractionDigits: v >= 1e12 ? 2 : 1 }).format(v)}`;
  const sectors = inside.kind === 'stocks' ? inside.sectors.slice(0, 6) : [];

  return (
    <section aria-labelledby="etf-seo-title" className="mt-12 border-t pt-8">
      <h2 id="etf-seo-title">{t('stock:etfNextSeoTitle', { ticker })}</h2>
      <div className="mt-4 max-w-[70ch] space-y-3 text-[15px] leading-relaxed text-(--body)">
        <p>
          {t(`stock:etfNextSeoCount_${inside.kind}`, { name, ticker, count: inside.count.toLocaleString(locale) })}
          {inside.count > 10 && <> {t('stock:etfNextSeoTop', { pct: pct(top.reduce((s, h) => s + h.weight, 0), 0) })}</>}
        </p>
        {inside.fee != null && <p>{t('stock:etfNextSeoFee', { ticker, fee: pct(inside.fee, 2), cost: usd(inside.fee * 100) })}</p>}
        {inside.netAssets > 0 && <p>{t(inside.allClasses ? 'stock:etfNextSeoSizeAll' : 'stock:etfNextSeoSize', { size: size(inside.netAssets), date: day(inside.asOf) })}</p>}
        {sectors.length > 0 && (
          <p>{t('stock:etfNextSeoSectors', { ticker, list: sectors.map((s) => `${th(`holdings:nextSector_${s.name.replace(/ /g, '')}`, { defaultValue: s.name })} ${pct(s.weight)}`).join(', ') })}</p>
        )}
      </div>
      {inside.count > 1 && (
        <>
          <h3 className="mt-8">{t(`stock:etfNextSeoTopTitle_${inside.kind}`, { ticker })}</h3>
          <ol className="mt-3 max-w-xl text-sm tabular-nums">
            {top.map((h, i) => (
              <li key={h.name} className="flex items-baseline gap-3 border-b border-border py-2 last:border-0">
                <span className="w-5 shrink-0 text-muted-foreground">{i + 1}</span>
                <span className="min-w-0 flex-1 text-(--body)">
                  {h.kind === 'stock' && h.tickers[0] ? <Link href={`/stock/${h.tickers[0]}`} className="hover:underline">{holdingName(h)}</Link> : holdingName(h)}
                  {h.tickers[0] && <span className="ml-2 font-mono text-xs text-muted-foreground">{h.tickers[0]}</span>}
                </span>
                <span className="text-foreground">{pct(h.weight, 2)}</span>
              </li>
            ))}
          </ol>
        </>
      )}
      <p className="mt-4 text-xs text-muted-foreground">
        {inside.source === 'issuer'
          ? t('stock:etfNextSeoSourceIssuer', { asOf: day(inside.asOf) })
          : t(inside.pricedOn ? 'stock:etfNextSeoSourceSecPriced' : 'stock:etfNextSeoSourceSec', { asOf: day(inside.asOf), pricedOn: inside.pricedOn ? day(inside.pricedOn) : '' })}
      </p>
    </section>
  );
}
