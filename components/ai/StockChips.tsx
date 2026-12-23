'use client';

import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { CloseIcon } from '@/components/icons/close';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { TickerPreview } from '@/components/company/TickerPreview';
import { slugToAssetPath } from '@/lib/assets/asset-type';
import { mentionName, type DraftStocks } from '@/lib/search/stock-mentions';
import { cn } from '@/lib/utils';

const chip =
  'inline-flex h-8 max-w-full shrink-0 items-center gap-1.5 rounded-full border pl-1.5 text-[13px] font-medium text-foreground pointer-coarse:h-11 pointer-coarse:pl-2.5 pointer-coarse:text-sm';
const appear = { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.15 } };

/**
 * The stocks Bull will get with the message being typed, above the box. Solid
 * ones are attached; a dashed one is a guess the reader can add.
 */
export function DraftStockChips({ stocks, onAdd, onRemove }: {
  stocks: DraftStocks;
  onAdd: (ticker: string) => void;
  onRemove: (ticker: string) => void;
}) {
  const { t } = useTranslation('ai');
  const { attached, offer } = stocks;

  return (
    <>
      {/* Always mounted: a live region that arrives with its text is not read out. */}
      <span className="sr-only" aria-live="polite">
        {attached.length > 0 && t('chatStocksAttached', { names: attached.map((s) => s.name).join(', ') })}
      </span>
      {(attached.length > 0 || offer) && (
        // One sideways row on touch, so five chips never push the chat off a small screen.
        <div className="mb-2 flex flex-wrap gap-2 pointer-coarse:-mx-3 pointer-coarse:flex-nowrap pointer-coarse:overflow-x-auto pointer-coarse:px-3 pointer-coarse:py-0.5 pointer-coarse:[scrollbar-width:none]">
          {attached.map((s) => (
            <motion.span key={s.ticker} {...appear} className={cn(chip, 'border-border bg-card')}>
              <CompanyLogo name={s.name} ticker={s.ticker} size={20} loading="eager" decorative />
              {/* clamp-ok: a company name in a chip */}
              <span className="max-w-44 truncate" title={s.name}>{s.name}</span>
              {s.name !== s.ticker && <span className="text-xs font-normal text-muted-foreground">{s.ticker}</span>}
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onRemove(s.ticker)}
                aria-label={t('chatStockRemove', { name: s.name })}
                className="flex h-full w-7 items-center justify-center rounded-full text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:w-11"
              >
                <CloseIcon className="h-3 w-3" aria-hidden />
              </button>
            </motion.span>
          ))}
          {offer && (
            <motion.button
              key={`offer-${offer.ticker}`}
              {...appear}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onAdd(offer.ticker)}
              aria-label={t('chatStockAddLabel', { name: offer.name, ticker: offer.ticker })}
              className={cn(chip, 'border-dashed border-muted-foreground pr-3 transition-colors duration-150 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}
            >
              <CompanyLogo name={offer.name} ticker={offer.ticker} size={20} loading="eager" decorative />
              {/* clamp-ok: a company name in a chip */}
              <span className="max-w-44 truncate" title={offer.name}>{offer.name}</span>
              <span className="text-xs font-normal text-muted-foreground">{offer.ticker}</span>
              <span className="ml-0.5 font-semibold underline decoration-muted-foreground/50 underline-offset-2">{t('chatStockAdd')}</span>
            </motion.button>
          )}
        </div>
      )}
    </>
  );
}

/** The stocks a sent message carried, inside its bubble. Each opens like any ticker in Bull's replies. */
export function SentStockChips({ tickers, catalogue }: { tickers: string[]; catalogue: ReadonlyMap<string, string> }) {
  if (tickers.length === 0) return null;
  return (
    <span className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[13px]">
      {tickers.map((ticker) => {
        const name = mentionName(ticker, catalogue);
        const label = (
          <>
            <CompanyLogo name={name} ticker={ticker} size={16} decorative />
            {name}
          </>
        );
        // The invisible band makes a 16px line a 44px tap.
        const cls = "relative inline-flex items-center gap-1.5 rounded-sm underline-offset-2 opacity-85 after:absolute after:-inset-y-3 after:inset-x-0 after:content-[''] hover:underline hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
        // The hover card reads company data, which a pair (BTC/USD) has none of.
        return ticker.includes('/')
          ? <Link key={ticker} href={slugToAssetPath(ticker)} className={cls}>{label}</Link>
          : <TickerPreview key={ticker} ticker={ticker} className={cls}>{label}</TickerPreview>;
      })}
    </span>
  );
}
