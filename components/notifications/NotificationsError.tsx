'use client';

import { useTranslation } from 'react-i18next';
import { RefreshIcon } from '@/components/icons/refresh';
import { Button } from '@/components/ui/button';

/**
 * A failed load. Both the page and the bell used to fall through to their
 * empty state here and tell the reader they had no notifications.
 */
export function NotificationsError({ onRetry, retrying }: { onRetry: () => void; retrying?: boolean }) {
  const { t } = useTranslation('navigation');
  return (
    <div role="alert" className="px-6 py-10 text-center">
      <p className="text-sm font-medium">{t('notifErrorTitle')}</p>
      <p className="mt-1 text-sm text-muted-foreground">{t('notifErrorBody')}</p>
      <Button variant="outline" size="sm" onClick={onRetry} disabled={retrying} className="mt-4 gap-1.5">
        <RefreshIcon className={retrying ? 'h-3.5 w-3.5 animate-spin motion-reduce:animate-none' : 'h-3.5 w-3.5'} />
        {t('notifRetry')}
      </Button>
    </div>
  );
}
