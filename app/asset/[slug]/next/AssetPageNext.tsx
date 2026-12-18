'use client';

// The crypto, currency and commodity page in Paper and Night (direction A from
// https://claude.ai/artifact/3YgHDhV8q4c9uAc4LH2iR1, with C's "Today, next to
// it" tiles): the stock page's opening and price stage, with what these
// really have. Lives beside the old page (../page.tsx) until the switch.
// ponytail: the not-found and AI-context logic is copied from the old page, which is deleted at the switch.

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { AlertDialog } from '@/components/alerts/AlertDialog';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { useCalm } from '@/components/holdings-next/first-visit';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/EmptyState';
import { AddToListPicker } from '@/components/watchlist/AddToListPicker';
import { useAssetProfile } from '@/hooks/use-asset-profile';
import { useStockSnapshot } from '@/hooks/use-stock-snapshot';
import { cryptoName, findCommodity, isCurrencyPair, inferAssetType, slugToSymbol } from '@/lib/assets/asset-type';
import { cn } from '@/lib/utils';
import { StockBullNote } from '../../../stock/[ticker]/next/StockOpening';
import { StockStage } from '../../../stock/[ticker]/next/StockStage';
import { AssetHeadline, AssetLedger, priceFormatter, quoteCurrency, useAssetFacts, useAssetMove, useMarketStatus } from './AssetOpening';
import { OwnView } from './AssetOwn';
import { AssetDeeper } from './AssetDeeper';
import { AssetNextTo, AssetUpClose } from './AssetUpClose';

export default function AssetPageNext() {
  const params = useParams();
  const router = useRouter();
  const { t } = useTranslation('stock');
  const { setAIContext } = useAIPanel();
  // The slug (BTC-USD) is what every price route takes; the symbol (BTC/USD) is what lists and holdings store.
  const ticker = ((params.slug as string) ?? '').toUpperCase();
  const symbol = slugToSymbol(ticker);
  const commodity = findCommodity(ticker);

  const { data: profile } = useAssetProfile(ticker);
  const snapshot = useStockSnapshot(ticker);
  const type = commodity ? 'commodity' : isCurrencyPair(symbol) ? 'forex' : profile?.assetType && profile.assetType !== 'unknown' ? profile.assetType : inferAssetType(symbol);
  // TwelveData's profile has no name for a pair (it answers the symbol), so crypto is named from our list.
  const profileName = profile?.name && profile.name !== symbol ? profile.name : null;
  const name = commodity ? t(`commodityName_${commodity.id}`) : type === 'crypto' ? (profileName ?? cryptoName(symbol)) : (profileName ?? symbol);
  const fmt = priceFormatter(type, commodity ? 'USD' : quoteCurrency(symbol));

  const status = useMarketStatus(type);
  const move = useAssetMove(ticker, status);
  const calm = useCalm(move.hasPrice, 'asset');
  const facts = useAssetFacts(ticker, name, type, commodity, move.price, fmt);

  // The profile route guesses the type from the symbol, so a bogus FAKECOIN/USD still
  // looks like crypto. A snapshot that succeeded with no price means it doesn't exist;
  // a rate limit answers success=false, so a real asset is never flagged then.
  const hasRealQuote = (snapshot.data?.quote?.price ?? 0) > 0;
  const isNotFound = !snapshot.isLoading && snapshot.data?.success === true && !hasRealQuote;

  useEffect(() => {
    if (!symbol) return;
    setAIContext({ tickers: [symbol], label: name });
    return () => setAIContext(null);
  }, [symbol, name, setAIContext]);

  if (isNotFound) {
    return (
      <div className="mx-auto max-w-[1104px] px-5 py-20 sm:px-8">
        <EmptyState pose="error" title={t('assetNextNotFoundTitle', { symbol })} description={t('assetNextNotFoundBody')}>
          <Button onClick={() => router.push('/dashboard')}>{t('stockNotFoundCta')}</Button>
        </EmptyState>
      </div>
    );
  }

  return (
    // No background of its own: the paper grain shows through.
    <div className="min-h-screen">
      <main className="mx-auto max-w-[1104px] px-5 pb-10 pt-4 sm:px-8 sm:pt-5">
        {/* What this is, and what you can do about it. A commodity's needs nothing fetched, so it is in the first HTML. */}
        <header id="nav-overview" className="scroll-mt-20">
          <div className="flex items-center gap-3">
            <CompanyLogo name={name} ticker={symbol} logoUrl={profile?.logoUrl ?? null} size={44} loading="eager" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[17px] font-semibold leading-tight text-foreground" title={name}>{/* clamp-ok: a name in the header row */}{name}</p>
              <p className="truncate text-[13px] text-muted-foreground">{/* clamp-ok: symbol and kind */}
                <span className="font-mono">{symbol}</span> <span aria-hidden>·</span> {t(`assetNextType_${type}`, { defaultValue: '' })}
                {!commodity && profile?.exchange && <> <span aria-hidden>·</span> {profile.exchange}</>}
                {type !== 'crypto' && (
                  <>
                    {' '}<span aria-hidden>·</span>{' '}
                    <span title={type === 'commodity' ? t('commodityStatusHint') : undefined}>
                      <span aria-hidden className={cn('mr-1 inline-block size-1.5 rounded-full align-middle', status === 'weekend' ? 'bg-muted-foreground/60' : 'bg-(--gain)')} />
                      {t(status === 'weekend' ? 'assetNextStatusClosed' : status === 'break' ? 'assetNextStatusBreak' : 'assetNextStatusOpen')}
                    </span>
                  </>
                )}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 [&_button]:max-sm:h-11">
              {/* Icons only on a phone: font-size 0 hides the words but keeps them as the buttons' names. */}
              <span className="contents max-sm:[&_button]:w-11 max-sm:[&_button]:gap-0 max-sm:[&_button]:px-0 max-sm:[&_button]:text-[0px]">
                <AddToListPicker symbol={symbol} companyName={name} />
                <AlertDialog symbol={symbol} companyName={name} />
              </span>
            </div>
          </div>
        </header>

        <AssetHeadline name={name} symbol={symbol} type={type} commodity={commodity} status={status} move={move} calm={calm} fmt={fmt} />
        <StockBullNote ticker={ticker} name={name} stats={null} move={move} calm={calm} facts={facts} source={t('assetNextSource')} />
        <AssetLedger ticker={ticker} commodity={commodity} move={move} fmt={fmt} />

        <div className="mt-10">
          <StockStage
            ticker={ticker}
            name={name}
            move={move}
            calm={calm}
            fund
            price={fmt}
            label={symbol}
            second={commodity ? { label: t('assetNextViewOwn'), render: (toggle) => <OwnView ticker={ticker} commodity={commodity} move={move} fmt={fmt} toggle={toggle} /> } : undefined}
          />
        </div>

        <AssetNextTo ticker={ticker} symbol={symbol} name={name} type={type} commodity={commodity} move={move} />
        <AssetUpClose ticker={ticker} name={name} type={type} commodity={commodity} move={move} fmt={fmt} />
        <AssetDeeper symbol={symbol} name={name} type={type} commodity={commodity} description={profile?.description} />
      </main>
    </div>
  );
}
