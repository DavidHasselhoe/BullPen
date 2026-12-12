'use client';

import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { AiPaywallDialog } from '@/components/billing/AiPaywallDialog';
import { FREE_ACTIVE_ALERT_LIMIT } from '@/types/alerts';

/** Shown when creating or resuming an alert would pass the free plan's stock limit. */
export function AlertLimitDialog(props: Pick<ComponentProps<typeof AiPaywallDialog>, 'open' | 'onOpenChange' | 'previewContext'>) {
  const { t } = useTranslation('alerts');
  return (
    <AiPaywallDialog
      {...props}
      featureName="Price Alerts"
      preview="Price Alerts"
      headline={t('limitReachedTitle', { limit: FREE_ACTIVE_ALERT_LIMIT })}
      note={t('limitReachedNote')}
    />
  );
}
