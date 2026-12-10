'use client';

import Link from 'next/link';
import { PlusIcon } from '@/components/icons/plus';
import { UploadIcon } from '@/components/icons/upload';
import { Button } from '@/components/ui/button';
import { BullAiIcon } from '@/components/ai/BullAiIcon';
import { useAIPanel } from '@/components/ai/AIPanelProvider';
import { useTranslation } from 'react-i18next';

const PROMISES = [
  { title: 'A sentence about your day', body: "Up or down, in dollars, since yesterday's close." },
  { title: 'Who moved your portfolio', body: 'Which holdings added money and which took it away.' },
  { title: 'Coming up for your holdings', body: 'Earnings and dividends for the things you own.' },
];

/** A brand-new account: one clear way in, and what the page will do once it knows the holdings. */
export function EmptyHoldings({ onAddClick, onImportClick, onConnect, canConnect, brokerageConfigured }: {
  onAddClick: () => void;
  onImportClick: () => void;
  onConnect: () => void;
  canConnect: boolean;
  brokerageConfigured: boolean;
}) {
  const { t } = useTranslation('holdings');
  const { open } = useAIPanel();
  return (
    <div className="space-y-10 py-6">
      <div className="max-w-2xl space-y-4">
        <p className="text-3xl font-bold tracking-tight sm:text-[2rem]">Let&apos;s add what you own.</p>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Once BullPen knows your holdings, this page opens every day with one sentence: how much you made or lost since yesterday&apos;s close, and which holdings did it.
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-2">
          <Button onClick={onAddClick} className="min-h-10">
            <PlusIcon className="h-4 w-4" aria-hidden />
            Add a holding
          </Button>
          <Button variant="outline" onClick={() => open({ hint: t('holdingsTableTellBullPlaceholder') })} className="min-h-10">
            <BullAiIcon pose="wave" size={20} />
            Tell Bull what you own
          </Button>
          <Button variant="ghost" onClick={onImportClick} className="min-h-10">
            <UploadIcon className="h-4 w-4" aria-hidden />
            Import a CSV
          </Button>
        </div>
        {brokerageConfigured && (
          <p className="text-sm text-muted-foreground">
            Own a lot already?{' '}
            {canConnect ? (
              <button type="button" onClick={onConnect} className="font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground">
                Connect your brokerage
              </button>
            ) : (
              <Link href="/upgrade" className="font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground">
                Connect your brokerage with Pro
              </Link>
            )}{' '}
            and everything comes in at once.
          </p>
        )}
      </div>
      <div className="space-y-3">
        <p className="text-xs text-muted-foreground">What this page will show you</p>
        <ul className="grid gap-6 border-t border-border pt-4 sm:grid-cols-3">
          {PROMISES.map((p) => (
            <li key={p.title} className="space-y-1">
              <p className="text-sm font-semibold">{p.title}</p>
              <p className="text-sm text-muted-foreground">{p.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
