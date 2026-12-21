'use client';

import { useTranslation } from 'react-i18next';
import { AiPaywallDialog } from '@/components/billing/AiPaywallDialog';
import { RefreshIcon } from '@/components/icons/refresh';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { fmtAbsolute, fmtRelative } from './DeepDiveHero';
import type { DeepDive } from './useDeepDive';

/** The paywall, "you already have one", and the check before a regenerate. */
export function DeepDiveDialogs({ dive }: { dive: DeepDive }) {
  const { t } = useTranslation('tools');
  const locale = useIntlLocale();
  const {
    symbol, report, createdAt, quotaLine, generate,
    paywallQuota, setPaywallQuota, showExistingDialog, setShowExistingDialog, confirmRegenerate, setConfirmRegenerate,
  } = dive;
  return (
    <>
      <AiPaywallDialog
        open={paywallQuota !== null}
        onOpenChange={(o) => !o && setPaywallQuota(null)}
        featureName={t('deepDiveFeatureName', 'Deep Dive')}
        preview="Deep Dive"
        quota={paywallQuota ?? undefined}
        previewContext={{ ticker: symbol, companyName: report?.companyName }}
      />

      <Dialog open={showExistingDialog} onOpenChange={setShowExistingDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('deepDiveExistingTitle', 'Already generated for {{symbol}}', { symbol })}</DialogTitle>
            <DialogDescription>
              {createdAt
                ? t('deepDiveExistingDescriptionWithDate', "You generated a deep dive for {{symbol}} {{when}}. Here it is below, or regenerate for a fresh take with today's data.", { symbol, when: fmtRelative(createdAt, locale) })
                : t('deepDiveExistingDescription', "You've already generated a deep dive for {{symbol}}. Here it is below, or regenerate for a fresh take with today's data.", { symbol })}
              {quotaLine && <> {quotaLine}</>}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowExistingDialog(false)}>
              {t('deepDiveExistingViewButton', 'View existing')}
            </Button>
            <Button
              onClick={() => { setShowExistingDialog(false); generate(); }}
              className="gap-1.5 rounded-full animate-ai-pill-shine"
            >
              <RefreshIcon className="h-3.5 w-3.5" /> {t('deepDiveExistingRegenerateButton', 'Regenerate')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={confirmRegenerate} onOpenChange={setConfirmRegenerate}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('deepDiveRegenerateConfirmTitle')}</DialogTitle>
            <DialogDescription>
              {createdAt && t('deepDiveRegenerateConfirmReplace', { date: fmtAbsolute(createdAt, locale) })}
              {quotaLine && <> {quotaLine}</>}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmRegenerate(false)}>
              {t('deepDiveCancelButton')}
            </Button>
            <Button onClick={() => { setConfirmRegenerate(false); generate(); }} className="gap-1.5">
              <RefreshIcon className="h-3.5 w-3.5" aria-hidden /> {t('deepDiveRegenerateButton')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
