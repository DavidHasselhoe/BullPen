'use client';

import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { chev } from '@/components/screener-next/parts';
import { Bracket } from '../compare/CompareSentence';

/** Where a pick goes. ?new=1 says "write one", so an older report is offered instead of silently shown. */
export const reportHref = (ticker: string) => `/tools/deep-dive/${ticker}?new=1`;

/** "What should I know about [a company]?" Picking one opens its page; nothing is written until the reader asks. */
export function AskSentence({ ticker, name }: { ticker?: string; name?: string }) {
  const { t } = useTranslation('tools');
  const router = useRouter();
  return (
    <div className="mt-5 flex flex-wrap items-center gap-2.5 text-[17px] text-(--body) sm:mt-7 sm:text-lg">
      <span>{t('ddNextAsk')}</span>
      <Bracket
        taken={ticker ? [ticker] : []}
        label={name ? t('cmpNextChange', { name }) : undefined}
        onPick={(picked) => router.push(reportHref(picked))}
      >
        {ticker && <CompanyLogo name={name ?? ticker} ticker={ticker} size={24} className="shrink-0" />}
        {name ?? t('cmpNextPick')}
        {chev}
      </Bracket>
    </div>
  );
}
