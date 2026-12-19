'use client';

// Phase 3 of the asset page: "Go deeper", the stock page's list of rows. The
// commodity copy (what moves it, spot or a fund, about) opens in place inside
// a native <details>, so the words are in the first HTML for search engines
// even while closed. Price alerts open the dialog; the Academy lesson is a link.

import type { ReactNode } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { AlertDialog } from '@/components/alerts/AlertDialog';
import { DRIVERS } from '@/components/asset/CommodityInsights';
import { ChevronDownIcon, ChevronRightIcon } from '@/components/icons/chevron';
import type { AssetType, Commodity } from '@/lib/assets/asset-type';
import { BIG_FOUR_LESSON } from '@/lib/market-data/economic-kinds';

const rowClass = 'group flex min-h-[76px] w-full cursor-pointer items-center gap-4 border-t border-border py-3.5 text-left';

function RowText({ title, desc }: { title: string; desc: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block text-base font-medium text-foreground decoration-1 underline-offset-4 group-hover:underline">{title}</span>
      <span className="mt-0.5 block text-sm text-muted-foreground">{desc}</span>
    </span>
  );
}

const right = <ChevronRightIcon aria-hidden className="size-[18px] shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />;

/** A row that opens its text in place. The summary is the row; the text sits under it. */
function Opens({ title, desc, children }: { title: string; desc: string; children: ReactNode }) {
  return (
    <details className="group/d">
      <summary className={`${rowClass} list-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring) [&::-webkit-details-marker]:hidden`}>
        <RowText title={title} desc={desc} />
        <ChevronDownIcon aria-hidden className="size-[18px] shrink-0 text-muted-foreground transition-transform duration-200 group-open/d:rotate-180" />
      </summary>
      <div className="pb-5 pt-1 text-sm leading-relaxed text-(--body)">{children}</div>
    </details>
  );
}

/** One Academy lesson per kind: the macro forces for commodities, the free intro for crypto, currencies (Pro) for a pair. */
const LESSONS = {
  commodity: { href: BIG_FOUR_LESSON, title: 'assetNextDeepLearn', desc: 'assetNextDeepLearnDesc' },
  crypto: { href: '/academy/etfs-and-crypto/intro-crypto-commodities', title: 'assetNextDeepLearnCrypto', desc: 'assetNextDeepLearnCryptoDesc' },
  forex: { href: '/academy/international-crypto-deep-dive/currency-exposure-adrs', title: 'assetNextDeepLearnForex', desc: 'assetNextDeepLearnForexDesc' },
} as const;

export function AssetDeeper({ symbol, name, type, commodity, description }: {
  symbol: string;
  name: string;
  type: AssetType;
  commodity?: Commodity;
  /** The profile's description, for a coin or pair that has one. */
  description?: string | null;
}) {
  const { t } = useTranslation('stock');
  const rows: ReactNode[] = [];

  if (commodity) {
    const noun = t(`commodityNoun_${commodity.id}`);
    const drivers = DRIVERS[commodity.id];
    rows.push(
      <Opens key="drivers" title={t('assetNextDeepDrivers', { name: noun })} desc={t('assetNextDeepDriversDesc')}>
        <ul className="max-w-[70ch] list-disc space-y-2 pl-5">
          {Array.from({ length: drivers.count }, (_, i) => {
            // Each driver opens with a short lead ("Interest rates."); set it apart so the list scans.
            const text = t(`commodityDriver_${drivers.set}_${i + 1}`);
            const cut = text.indexOf('. ');
            return (
              <li key={i}>
                {cut > 0 && cut < 40 ? <><span className="font-medium text-foreground">{text.slice(0, cut + 1)}</span>{text.slice(cut + 1)}</> : text}
              </li>
            );
          })}
        </ul>
      </Opens>,
      <Opens key="diff" title={t('assetNextDeepDiff')} desc={t('assetNextDeepDiffDesc')}>
        <p className="max-w-[70ch]">{t(`commodityDiff_${commodity.group}`)}</p>
      </Opens>,
    );
  }

  rows.push(
    <AlertDialog
      key="alerts"
      symbol={symbol}
      companyName={name}
      trigger={<button type="button" className={rowClass}><RowText title={t('stockNextDeepAlerts')} desc={t('stockNextDeepAlertsDesc')} />{right}</button>}
    />,
  );

  const about = commodity ? t(`commodityAbout_${commodity.id}`) : description;
  if (about) {
    rows.push(
      <Opens key="about" title={t('commodityAboutTitle', { name: commodity ? t(`commodityNoun_${commodity.id}`) : name })} desc={t(commodity ? 'assetNextDeepAboutDesc' : 'assetNextDeepAboutDescProfile')}>
        <p className="max-w-[70ch]">{about}</p>
      </Opens>,
    );
  }

  const lesson = type === 'commodity' || type === 'crypto' || type === 'forex' ? LESSONS[type] : null;
  if (lesson) {
    rows.push(
      <Link key="learn" href={lesson.href} className={rowClass}>
        <RowText title={t(lesson.title)} desc={t(lesson.desc)} />
        {right}
      </Link>,
    );
  }

  const half = Math.ceil(rows.length / 2);
  return (
    <section aria-labelledby="go-deeper-title" className="mt-14 sm:mt-16">
      <h2 id="go-deeper-title" className="font-(family-name:--font-display) text-2xl font-medium leading-[1.1] tracking-[-0.025em] sm:text-[30px] dark:font-semibold">
        {t('stockNextDeepTitle')}
      </h2>
      {/* Two separate lists, not one grid: a row that opens then pushes down only its own column, with no gap beside it. */}
      <div className="mt-4 grid items-start gap-x-12 md:grid-cols-2">
        {[rows.slice(0, half), rows.slice(half)].map((col, c) => (
          <ul key={c}>{col.map((row, i) => <li key={i}>{row}</li>)}</ul>
        ))}
      </div>
    </section>
  );
}
