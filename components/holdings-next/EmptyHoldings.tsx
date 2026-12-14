'use client';

import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { BullAiIcon } from '@/components/ai/BullAiIcon';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { SoldPositionsModal } from '@/components/holdings/SoldPositionsModal';
import { PlusIcon } from '@/components/icons/plus';
import { UploadIcon } from '@/components/icons/upload';
import { Button } from '@/components/ui/button';
import { textLink } from './UpCard';

const PROMISES = ['Day', 'Movers', 'Coming'] as const;
const link = 'font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground';

/** An account that owns nothing now: one clear way in, and what the page will do once it knows the holdings. */
export function EmptyHoldings({ onAddClick, onImportClick, onConnect, canConnect, brokerageConfigured, cash, onCashClick }: {
  onAddClick: () => void;
  onImportClick: () => void;
  onConnect: () => void;
  canConnect: boolean;
  brokerageConfigured: boolean;
  /** Someone who sold everything may still track cash here. Null when they don't. */
  cash: string | null;
  onCashClick: () => void;
}) {
  const { t } = useTranslation('holdings');
  const { open } = useAIPanel();
  return (
    <div className="space-y-10 py-6">
      <div className="max-w-2xl space-y-4">
        <p className="text-balance font-(family-name:--font-display) text-[28px] font-medium leading-[1.1] tracking-[-0.025em] sm:text-[36px] dark:font-semibold">{t('nextEmptyTitle')}</p>
        <p className="text-sm leading-relaxed text-muted-foreground">{t('nextEmptyBody')}</p>
        <div className="flex flex-wrap items-center gap-2 pt-2">
          <Button onClick={onAddClick} className="min-h-10 pointer-coarse:min-h-11">
            <PlusIcon className="h-4 w-4" aria-hidden />
            {t('nextEmptyAdd')}
          </Button>
          <Button variant="outline" onClick={() => open({ hint: t('holdingsTableTellBullPlaceholder') })} className="min-h-10 pointer-coarse:min-h-11">
            <BullAiIcon pose="wave" size={20} />
            {t('holdingsTableTellBull')}
          </Button>
          <Button variant="ghost" onClick={onImportClick} className="min-h-10 pointer-coarse:min-h-11">
            <UploadIcon className="h-4 w-4" aria-hidden />
            {t('nextEmptyImport')}
          </Button>
        </div>
        {brokerageConfigured && (
          <p className="text-sm text-muted-foreground">
            {t('nextEmptyMany')}{' '}
            {canConnect
              ? <button type="button" onClick={onConnect} className={link}>{t('nextEmptyConnect')}</button>
              : <Link href="/upgrade" className={link}>{t('nextEmptyConnectPro')}</Link>}{' '}
            {t('nextEmptyManyEnd')}
          </p>
        )}
        {/* Nothing is lost when the last share is sold: the cash and the sales are still here. */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 text-sm empty:hidden">
          {cash && (
            <p>
              {t('holdingsCash')} <span className="mx-1 font-medium tabular-nums">{cash}</span>{' '}
              <button type="button" onClick={onCashClick} aria-label={t('holdingsTableEditCash')} className={textLink}>{t('nextEdit')}</button>
            </p>
          )}
          <SoldPositionsModal />
        </div>
      </div>
      <div className="space-y-3">
        <p className="text-xs text-muted-foreground">{t('nextEmptyShows')}</p>
        <ul className="grid gap-6 border-t border-border pt-4 sm:grid-cols-3">
          {PROMISES.map((p) => (
            <li key={p} className="space-y-1">
              <p className="text-sm font-semibold">{t(`nextEmpty${p}`)}</p>
              <p className="text-sm text-muted-foreground">{t(`nextEmpty${p}Body`)}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
