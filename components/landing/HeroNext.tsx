'use client';

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import Link from 'next/link';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { ChevronDownIcon } from '@/components/icons/chevron';
import { PauseIcon } from '@/components/icons/pause';
import { PlayIcon } from '@/components/icons/play';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { slugToAssetPath } from '@/lib/assets/asset-type';
import { trackEvent } from '@/lib/analytics/track';
import type { LandingStock } from '@/lib/landing/stock-answers';
import { HeroSearch } from './Hero';
import { Icon } from './Icon';

/** "on Monday" within a week, "on December 3" before that. Date-only values, so formatted in UTC. */
function dayWords(date: string): string {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  if (date === today) return 'today';
  const recent = Date.parse(today) - Date.parse(date) < 7 * 86_400_000;
  return `on ${new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...(recent ? { weekday: 'long' } : { month: 'long', day: 'numeric' }) })}`;
}

/** A signed move: colour, arrow and a word for screen readers. */
function Move({ pct, digits = 1 }: { pct: number; digits?: number }) {
  return (
    <span className={`ln-move ${pct < 0 ? 'down' : 'up'}`}>
      <span aria-hidden>{pct < 0 ? '▼' : '▲'}&nbsp;</span>
      <span className="sr-only">{pct < 0 ? 'down ' : 'up '}</span>
      {Math.abs(pct).toFixed(digits)}%
    </span>
  );
}

function Answer({ s, shown, onSignUp }: { s: LandingStock; shown: boolean; onSignUp: () => void }) {
  return (
    <article className="ln-answer" data-shown={shown || undefined} inert={!shown} aria-label={s.name}>
      <div className="ln-say" data-dir={s.changePct < 0 ? 'down' : 'up'}>
        <h2 className="ln-headline">
          {s.name} {s.closed ? 'closed' : 'was'} {s.changePct < 0 ? 'down' : 'up'}{' '}
          <span className={`ln-move ${s.changePct < 0 ? 'down' : 'up'}`}>
            <span aria-hidden>{s.changePct < 0 ? '▼' : '▲'}&nbsp;</span>{Math.abs(s.changePct).toFixed(2)}%
          </span>{' '}
          {dayWords(s.date)}.
        </h2>
        <p className="ln-why">{s.text}</p>
        <p className="ln-source">
          {s.story ? "Written by BullPen from the day's news and filings. AI can get things wrong." : 'Worked out from the numbers below.'}
        </p>
      </div>
      <dl className="ln-facts">
        <div><dt>Is it healthy?</dt><dd>{s.health}, grade {s.grade}</dd><dd className="ln-note">Out of 100</dd></div>
        <div><dt>Is it growing?</dt><dd><Move pct={s.growthPct} /></dd><dd className="ln-note">Sales, last quarter vs a year before</dd></div>
        <div>
          <dt>Is it expensive?</dt><dd>${s.pe.toFixed(2)}</dd>
          <dd className="ln-note">For $1 of yearly profit.{s.typicalPe != null && ` Similar companies: $${s.typicalPe.toFixed(2)}`}</dd>
        </div>
        <div>
          <dt>Is it off its high?</dt>
          <dd>{s.offHighPct < 0.05 ? 'No' : <Move pct={-s.offHighPct} />}</dd>
          <dd className="ln-note">From its 1-year high of ${s.high.toFixed(2)}</dd>
        </div>
      </dl>
      <div className="ln-act">
        <Link href={slugToAssetPath(s.ticker)} className="ln-link" onClick={() => trackEvent('landing_demo_click', { card: 'hero', href: slugToAssetPath(s.ticker) })}>
          Open {s.name}&apos;s page, no account needed
        </Link>
        <button type="button" onClick={onSignUp} className="btn btn-primary">
          Follow {s.name} for free
          <Icon name="arrowRight" size={14} />
        </button>
      </div>
    </article>
  );
}

/**
 * The hero of the new landing page: the stock in the headline is a picker and
 * its answer sits right under it.
 *
 * It moves to the next stock by itself. The clock is the thin bar in the
 * active chip, a CSS animation whose end picks the next one, so pausing it
 * (hover, keyboard focus, off screen, the pause button) is one CSS property
 * and reduced motion, where the bar is not drawn, never starts it. Picking a
 * stock by hand stops it: from there the visitor is in charge.
 */
export function HeroNext({ stocks, index, setIndex, onSignUp }: {
  stocks: LandingStock[];
  /** Held by the page: the cards further down show the same stock. */
  index: number;
  setIndex: Dispatch<SetStateAction<number>>;
  onSignUp: () => void;
}) {
  const [auto, setAuto] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  // Each name measures itself (again if the font lands late) and the pill eases to that width.
  const [width, setWidth] = useState<number>();
  const measure = useCallback((el: HTMLSpanElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.offsetWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const stage = useRef<HTMLDivElement>(null);
  const current = stocks[index];

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    // Away once only a strip at the top is left: by then the cards below, which show the same stock, are being read.
    const io = new IntersectionObserver(([e]) => el.toggleAttribute('data-away', !e.isIntersecting), { rootMargin: '-40% 0px 0px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const pick = (ticker: string) => {
    setAuto(false);
    setIndex(Math.max(0, stocks.findIndex((s) => s.ticker === ticker)));
    trackEvent('landing_why_pick', { ticker });
  };

  return (
    <section id="top" className="ln-hero">
      <div className="wrap" ref={stage} data-paused={!auto || menuOpen || undefined}>
        <div className="ln-title">
          <h1>
            Finally understand
            <span className={current ? 'sr-only' : undefined}> your stocks</span>
          </h1>
          {current && (
            <DropdownMenu modal={false} open={menuOpen} onOpenChange={setMenuOpen}>
              <DropdownMenuTrigger className="ln-pick" aria-label={`Showing ${current.name}. Pick another stock`}>
                <span className="ln-pick-label" style={{ width }}>
                  <span key={current.ticker} ref={measure} className="ln-pick-word">
                    <CompanyLogo ticker={current.ticker} name={current.name} size={64} className="ln-pick-logo" />
                    {current.name}
                  </span>
                </span>
                <ChevronDownIcon className="ln-pick-chevron" aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="min-w-56">
                <DropdownMenuRadioGroup value={current.ticker} onValueChange={pick}>
                  {stocks.map((s) => (
                    <DropdownMenuRadioItem key={s.ticker} value={s.ticker} className="min-h-11">
                      <CompanyLogo ticker={s.ticker} name={s.name} size={22} /> {s.name}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        <p className="ln-sub">
          Pick a stock you own or like. BullPen tells you why it moved, if the company is healthy and what the numbers mean, in plain English.
        </p>

        <div className="ln-picks">
          {current && (
            <div className="ln-chips" role="group" aria-label="Pick a stock">
              {stocks.map((s, i) => (
                <button key={s.ticker} type="button" className="ln-chip" aria-pressed={i === index} onClick={() => pick(s.ticker)}>
                  <CompanyLogo ticker={s.ticker} name={s.name} size={22} />
                  <span className="ln-chip-name">{s.name}</span>
                  {i === index && auto && stocks.length > 1 && (
                    <span className="ln-clock" aria-hidden onAnimationEnd={() => setIndex((n) => (n + 1) % stocks.length)} />
                  )}
                </button>
              ))}
              {stocks.length > 1 && (
                <button type="button" className="ln-pause" aria-label={auto ? 'Stop changing stocks' : 'Change stocks by itself'} onClick={() => setAuto((a) => !a)}>
                  {auto ? <PauseIcon size={20} aria-hidden /> : <PlayIcon size={20} aria-hidden />}
                </button>
              )}
            </div>
          )}
          <HeroSearch />
        </div>
        <p className="ln-trust">Free plan, no card needed. Stocks, ETFs, crypto and commodities.</p>

        {current ? (
          // All answers share one cell: the card is as tall as the longest, so nothing below ever jumps.
          <div className="ln-stage">
            {stocks.map((s, i) => <Answer key={s.ticker} s={s} shown={i === index} onSignUp={onSignUp} />)}
          </div>
        ) : (
          <button type="button" onClick={onSignUp} className="btn btn-primary hero-cta">Start for free<Icon name="arrowRight" size={16} /></button>
        )}
      </div>
    </section>
  );
}
