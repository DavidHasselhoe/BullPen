'use client';

import { useState, type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/hooks/use-auth';
import { isOpenPosition } from '@/lib/holdings/open-position';
import { cn } from '@/lib/utils';
import { GainChart } from './GainChart';
import { TodayMap } from './TodayMap';
import { saveSetting } from './save-setting';

type View = 'chart' | 'map';

/** A map of one to three boxes says nothing the headline hasn't. */
const MAP_FROM = 4;

const icon = { 'aria-hidden': true, viewBox: '0 0 16 16', className: 'h-3.5 w-3.5 shrink-0', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 } as const;

/** The page's one big picture: the gain over time, or what each holding did today. */
export function Stage({ cashValue, lastSession, ...shared }: Omit<ComponentProps<typeof GainChart> & ComponentProps<typeof TodayMap>, 'active'>) {
  const { t } = useTranslation('holdings');
  const { user } = useAuth();
  const [picked, setPicked] = useState<View | null>(null);
  const [failed, setFailed] = useState(false);

  const held = new Set(shared.holdings.filter(isOpenPosition).map((h) => h.symbol)).size;
  const small = held < MAP_FROM;
  const saved = (user?.settings as Record<string, unknown> | undefined)?.holdings_view;
  const view: View = small ? 'chart' : picked ?? (saved === 'map' ? 'map' : 'chart');

  const pick = (next: View) => {
    if (next === view || !user) return;
    setPicked(next);
    setFailed(false);
    // The view changes either way. Only remembering it for next time can fail.
    saveSetting(user.id, { holdings_view: next }).catch(() => setFailed(true));
  };

  const period = lastSession ? 'last' : 'today';
  const layer = (on: boolean) => cn('col-start-1 row-start-1 flex min-w-0 flex-col transition-opacity duration-[350ms] ease-out', !on && 'pointer-events-none opacity-0');

  return (
    <section aria-label={t('nextStageTitle')} className="hn-stage relative px-4 pb-[18px] pt-[18px] sm:px-6 sm:pb-6 sm:pt-[22px]">
      <div className="mb-1.5 sm:absolute sm:right-6 sm:top-[18px] sm:z-10 sm:mb-0">
        {small ? (
          !shared.isLoading && <p className="text-xs text-muted-foreground sm:leading-[38px]">{t('nextMapFrom', { count: MAP_FROM })}</p>
        ) : (
          <div role="group" aria-label={t('nextStageView')} className="relative inline-grid grid-cols-2 rounded-full bg-secondary p-[3px]">
            <span aria-hidden className="hn-thumb" style={{ transform: `translateX(${view === 'map' ? 100 : 0}%)` }} />
            {(['chart', 'map'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={v === view}
                onClick={() => pick(v)}
                className={cn('hn-hit z-[1] inline-flex h-8 items-center justify-center gap-[7px] whitespace-nowrap rounded-full px-4 text-[13px] font-medium transition-colors duration-300', v === view ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}
              >
                {v === 'chart' ? (
                  <svg {...icon}><path d="M1.5 11.5l4-4 3 2.5 6-6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                ) : (
                  <svg {...icon}><rect x="1.5" y="1.5" width="7" height="13" rx="1.5" /><rect x="10.5" y="1.5" width="4" height="6" rx="1.2" /><rect x="10.5" y="9.5" width="4" height="5" rx="1.2" /></svg>
                )}
                {t(v === 'chart' ? 'nextViewChart' : `nextViewMap_${period}`)}
              </button>
            ))}
          </div>
        )}
        {failed && <p role="alert" className="mt-1 text-xs text-destructive sm:text-right">{t('nextViewFailed')}</p>}
      </div>

      {/* Both views share one cell, so switching fades between them without the page moving. */}
      <div className="grid">
        <div className={layer(view === 'chart')} inert={view !== 'chart'}>
          <GainChart {...shared} active={view === 'chart'} />
        </div>
        {!small && (
          <div className={layer(view === 'map')} inert={view !== 'map'}>
            <TodayMap {...shared} cashValue={cashValue} lastSession={lastSession} active={view === 'map'} />
          </div>
        )}
      </div>
    </section>
  );
}
