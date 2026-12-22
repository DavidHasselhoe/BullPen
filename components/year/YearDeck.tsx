'use client';

/**
 * The year as full-screen slides, one fact each, like a music app's yearly
 * recap. A gain fills the screen green and a loss red; everything else is black or white.
 * /2026 opens it on the signed-in person's stocks (`mine`); /2026/<picks> is
 * the same deck for a shared link, worded for a stranger.
 *
 * Numbers count up and logos pop in on purpose (David, 2026-12-04: "seamless,
 * stupidly easy and fun"). Each is an answer to a tap; reduced motion shows the
 * final state. Not a licence for entrance animations on data pages.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { CheckIcon } from '@/components/icons/check';
import { DownloadIcon } from '@/components/icons/download';
import { ShareIcon } from '@/components/icons/share';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { useResumeAction, useSignupGate } from '@/components/auth/SignupGate';
import { Button } from '@/components/ui/button';
import { StoryViewer, type StorySlide } from '@/components/ui/StoryViewer';
import { Sparkline } from '@/components/viz/Sparkline';
import { useAuth } from '@/hooks/use-auth';
import { useAddToWatchlist, useWatchlist } from '@/hooks/use-watchlist';
import { trackEvent } from '@/lib/analytics/track';
import { intlLocale } from '@/lib/dates/clock';
import { cn } from '@/lib/utils';
import { MAX_PICKS, picksSlug, YEAR_BASE, type MyYear, type YearCompany, type YearStory } from '@/lib/year/year-story';

const DECK_ID = 'year-deck';
// Black on a bright screen: the frame's buttons, progress bar and line chart read these tokens.
const INK =
  'text-foreground [--foreground:#0a0a0a] [--muted-foreground:#262626] [--primary:#0a0a0a] [--primary-foreground:#fff] [--accent:rgb(0_0_0/0.1)] [--accent-foreground:#0a0a0a] [--muted:rgb(0_0_0/0.1)] [--gain:#0a0a0a] [--loss:#0a0a0a] [--border:rgb(0_0_0/0.2)]';
const tone = (pct: number) => `${INK} ${pct >= 0 ? 'bg-emerald-400' : 'bg-red-400'}`;
const signed = (pct: number) => `${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(1)}%`;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function YearDeck({ story, mine }: { story: YearStory & { end: string }; mine?: MyYear }) {
  const { t, i18n } = useTranslation('year');
  const router = useRouter();
  const [guess, setGuess] = useState<string | null>(null);
  const { companies, best, comeback, market, end } = story;
  const top = companies[0];
  const last = companies[companies.length - 1];
  const slug = picksSlug(companies.slice(0, MAX_PICKS).map((c) => c.ticker));
  // Best-first order would give the guess away.
  const byName = [...companies].sort((a, b) => a.name.localeCompare(b.name));
  const follow = useFollowAll(companies, slug);
  const day = (d: string, year = false) =>
    new Intl.DateTimeFormat(intlLocale(i18n.language), { month: 'short', day: 'numeric', year: year ? 'numeric' : undefined, timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));
  const exit = () => router.push(mine ? '/dashboard' : '/2026');

  useEffect(() => { trackEvent('year_story_viewed', { source: mine ? (mine.own ? 'holdings' : 'following') : 'link' }); }, [mine]);

  const slides: StorySlide[] = [];
  const add = (key: string, body: StorySlide['body'], className?: string) => slides.push({ key, body, className });

  if (mine) {
    add('intro', (
      <Slide>
        <Logos companies={byName.slice(0, 12)} size={64} />
        <Big>{t('pickTitle')}</Big>
        <Line>{t(mine.own ? 'introOwn' : 'introFollow')}</Line>
      </Slide>
    ));
  }
  if (companies.length >= 3 && top.pct >= 0) {
    // The winner, two near it and the last one, in a fixed order that gives nothing away.
    const options = [...new Set([companies[0], companies[1], companies[2], last])].sort((a, b) => a.name.localeCompare(b.name));
    add('guess', (next) => (
      <Slide>
        <Big>{t('guessTitle')}</Big>
        <div className="grid w-full max-w-md grid-cols-2 gap-3">
          {options.map((c) => (
            <button
              key={c.ticker}
              type="button"
              onClick={() => {
                setGuess(c.ticker);
                next();
                // This button is about to go, and the arrow keys need the focus to stay in the deck.
                document.getElementById(DECK_ID)?.focus();
              }}
              className="flex min-h-32 cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border border-border bg-card p-4 transition-[transform,border-color] duration-150 hover:border-foreground/40 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <CompanyLogo ticker={c.ticker} name={c.name} size={48} decorative />
              <span className="text-balance text-base font-semibold leading-tight">{c.name}</span>
            </button>
          ))}
        </div>
      </Slide>
    ));
  }
  add('best', (
    <Slide company={top}>
      {guess === top.ticker && <GotIt text={t('guessRight')} />}
      {/* One stock has nothing to be the best of. */}
      <Big>{t(companies.length === 1 ? 'onlyTitle' : top.pct >= 0 ? 'bestTitle' : 'leastBadTitle', { name: top.name })}</Big>
      <Count pct={top.pct} />
      <Sparkline data={best.line} baseline={best.line[0]} width={320} height={80} strokeWidth={2.5} className="h-20 w-full max-w-md" ariaLabel={t('lineLabel', { name: top.name })} />
      <Line>{t('bestWorth', { worth: Math.round(best.worth) })}</Line>
    </Slide>
  ), tone(top.pct));
  if (comeback) {
    add('comeback', (
      <Slide company={comeback}>
        <Big>{t('comebackTitle', { name: comeback.name })}</Big>
        <div>
          <Count pct={comeback.rise} />
          <p className="mt-2 text-base text-muted-foreground">{t('comebackFrom')}</p>
        </div>
        <Sparkline data={comeback.line} baseline={comeback.line[0]} width={320} height={80} strokeWidth={2.5} className="h-20 w-full max-w-md" ariaLabel={t('lineLabel', { name: comeback.name })} />
        <Line>{t('comebackBody', { low: comeback.low.toFixed(2), lowDate: day(comeback.lowDate), last: comeback.last.toFixed(2), end: day(end) })}</Line>
      </Slide>
    ), tone(comeback.rise));
  }
  if (companies.length > 1 && last.pct < 0) {
    add('hardest', (
      <Slide company={last}>
        <Big>{t('hardestTitle', { name: last.name })}</Big>
        <Count pct={last.pct} />
        <Line>{t('bestWorth', { worth: Math.round(100 + last.pct) })}</Line>
      </Slide>
    ), tone(last.pct));
  }
  if (market && companies.length > 1) {
    const beat = companies.filter((c) => market.beat.includes(c.ticker));
    const rest = companies.filter((c) => !market.beat.includes(c.ticker));
    add('market', (
      <Slide>
        <Big>{t('marketTitle', { beat: beat.length, of: companies.length })}</Big>
        <div className="space-y-6">
          {beat.length > 0 && <div><p className="mb-3 text-base font-semibold">{t('marketBeat')}</p><Logos companies={beat} size={52} /></div>}
          {rest.length > 0 && <div><p className="mb-3 text-base text-muted-foreground">{t('marketRest')}</p><Logos companies={rest} size={40} /></div>}
        </div>
        <Line>{t('marketBody', { pct: signed(market.pct) })}</Line>
      </Slide>
    ), `${INK} bg-white`);
  }
  if (mine?.favorite) {
    const { sector, tickers } = mine.favorite;
    const group = companies.filter((c) => tickers.includes(c.ticker));
    add('favorite', (
      <Slide>
        <Big>{t('favoriteTitle', { sector: t(`sectors.${sector}`, { defaultValue: sector }) })}</Big>
        <Logos companies={group.slice(0, 12)} size={72} />
        <Line>{t('favoriteBody', { n: group.length, of: companies.length })}</Line>
      </Slide>
    ));
  }
  if (mine?.sinceBought != null) {
    add('bought', (
      <Slide>
        <Big>{t('boughtTitle')}</Big>
        <Count pct={mine.sinceBought} />
        <Line>{t('boughtBody', { end: day(end) })}</Line>
      </Slide>
    ), tone(mine.sinceBought));
  }
  add('share', (
    <Slide>
      <Big>{t(mine ? 'shareMine' : 'shareTitle')}</Big>
      <Share slug={slug} follow={mine ? null : follow} />
      <p className="max-w-md text-balance text-xs leading-relaxed text-muted-foreground">
        {t('footnote', { from: day(YEAR_BASE, true), to: day(end, true) })}
        {mine && mine.skipped.length > 0 && ` ${t('skipped', { list: mine.skipped.join(', ') })}`}
      </p>
      {mine && <Link href="/2026?pick=1" className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">{t('pickOthers')}</Link>}
    </Slide>
  ));

  return (
    <>
    {/* The dialog only exists in the browser: this is what the server sends, so nothing light flashes first. */}
    <div className="dark fixed inset-0 z-50 bg-background"><h1 className="sr-only">{t(mine ? 'pickTitle' : 'storyTitle')}</h1></div>
    {/* Not the app's Dialog: that one closes itself on every page change, and this is the page. */}
    <DialogPrimitive.Root open onOpenChange={(open) => { if (!open) exit(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => { e.preventDefault(); document.getElementById(DECK_ID)?.focus(); }}
          // The sign-up dialog opens over this one; a click in it is not a click outside to close.
          onInteractOutside={(e) => e.preventDefault()}
          className="dark fixed inset-0 z-50 flex flex-col overflow-hidden bg-background text-foreground outline-none"
        >
          <StoryViewer
            id={DECK_ID}
            slides={slides}
            header={<DialogPrimitive.Title className="text-sm font-semibold">{t('storyTitle')}</DialogPrimitive.Title>}
            onClose={exit}
            onEnd={exit}
            endLabel={t(mine ? 'done' : 'seeOwn')}
            endVariant="outline"
            labels={{ close: t('close'), prev: t('back'), next: t('next'), progress: (current, total) => t('progress', { current, total }) }}
          />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
    </>
  );
}

// ─── Pieces ──────────────────────────────────────────────────────────────────

/** One slide, centered. */
function Slide({ company, children }: { company?: { ticker: string; name: string }; children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-14rem)] max-w-xl flex-col items-center justify-center gap-6 text-center">
      {company && (
        <div className="rounded-full ring-1 ring-foreground/15 motion-safe:animate-in motion-safe:zoom-in-50 motion-safe:duration-300">
          <CompanyLogo ticker={company.ticker} name={company.name} size={88} decorative />
        </div>
      )}
      {children}
    </div>
  );
}

const Big = ({ children }: { children: ReactNode }) => <h2 className="text-balance text-3xl font-bold leading-tight tracking-tight sm:text-5xl">{children}</h2>;
const Line = ({ children }: { children: ReactNode }) => <p className="max-w-md text-balance text-lg leading-relaxed">{children}</p>;

function Logos({ companies, size, className }: { companies: YearCompany[]; size: number; className?: string }) {
  return (
    <ul className={cn('flex flex-wrap justify-center gap-3', className)}>
      {companies.map((c, i) => (
        <li
          key={c.ticker}
          title={c.name}
          // The ring keeps black logos visible.
          className="rounded-full ring-1 ring-foreground/15 motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-50 motion-safe:duration-300"
          style={{ animationDelay: `${i * 60}ms`, animationFillMode: 'backwards' }}
        >
          <CompanyLogo ticker={c.ticker} name={c.name} size={size} />
        </li>
      ))}
    </ul>
  );
}

/** The slide's number, counting up from zero. Screen readers get the final value. */
function Count({ pct }: { pct: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion()) return;
    let frame = 0;
    let start = 0;
    const tick = (now: number) => {
      start ||= now;
      const p = Math.min(1, (now - start) / 900);
      el.textContent = signed(p === 1 ? pct : pct * (1 - (1 - p) ** 4));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); el.textContent = signed(pct); };
  }, [pct]);
  return (
    <p className="text-7xl font-bold tabular-nums tracking-tight sm:text-8xl">
      <span ref={ref} aria-hidden>{signed(pct)}</span>
      <span className="sr-only">{signed(pct)}</span>
    </p>
  );
}

function GotIt({ text }: { text: string }) {
  useEffect(() => {
    if (reducedMotion()) return;
    let reset: (() => void) | undefined;
    let gone = false;
    void import('canvas-confetti').then(({ default: confetti }) => {
      if (gone) return;
      // Main-thread instance, as in the Academy: the worker one is refused by the app's CSP.
      const fire = confetti.create(undefined, { resize: true, useWorker: false });
      fire({ particleCount: 90, spread: 80, origin: { y: 0.4 }, colors: ['#34d399', '#d4d4d4', '#737373'], scalar: 0.9, ticks: 180 });
      reset = () => fire.reset();
    });
    return () => { gone = true; reset?.(); };
  }, []);
  return <p className="text-xl font-semibold">{text}</p>;
}

/** Puts every company on the watchlist. On the deck, not the last slide: someone back from signing up is on the first one. */
function useFollowAll(companies: YearCompany[], slug: string) {
  const { t } = useTranslation('year');
  const { isAuthenticated } = useAuth();
  const { data: watchlist, isSuccess } = useWatchlist();
  const openGate = useSignupGate();
  const add = useAddToWatchlist();
  const [state, setState] = useState<'saving' | 'failed' | null>(null);
  const watched = new Set((watchlist ?? []).map((w) => w.symbol));
  const missing = companies.filter((c) => !watched.has(c.ticker));

  const save = async () => {
    setState('saving');
    try {
      // One at a time: each add rewrites the same cached list.
      for (const c of missing) await add.mutateAsync({ symbol: c.ticker, company_name: c.name });
      trackEvent('year_story_followed', { count: missing.length });
      setState(null);
    } catch {
      setState('failed');
    }
  };

  useResumeAction('year', (value) => {
    if (value !== slug) return false;
    void save();
    return true;
  }, isSuccess);

  return {
    failed: state === 'failed',
    busy: state === 'saving' || (isAuthenticated && !isSuccess),
    done: isAuthenticated && isSuccess && missing.length === 0 && state === null,
    run: () => (isAuthenticated ? void save() : openGate({ source: 'year_story', context: t('followContext'), resume: `year:${slug}` })),
  };
}

function Share({ slug, follow }: { slug: string; follow: ReturnType<typeof useFollowAll> | null }) {
  const { t } = useTranslation('year');
  const [shared, setShared] = useState<'copied' | 'failed' | null>(null);
  const image = `/api/og/year/${slug}`;

  const share = async () => {
    const url = `${window.location.origin}/2026/${slug}`;
    trackEvent('year_story_shared');
    if (navigator.share) {
      // Closing the share sheet rejects too, and is not a failure.
      await navigator.share({ title: t('storyTitle'), url }).catch(() => {});
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setShared('copied');
    } catch {
      setShared('failed');
    }
  };

  return (
    <div className="flex w-full max-w-md flex-col items-center gap-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- the exact picture that gets shared, already sized */}
      <img src={image} alt={t('imageAlt')} width={1200} height={630} className="h-auto w-full rounded-xl border border-border" />
      <p className="text-balance text-sm text-muted-foreground">{t('shareNote')}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button type="button" className="h-11 gap-2" onClick={share}><ShareIcon className="size-4" aria-hidden /> {t('share')}</Button>
        <Button asChild variant="outline" className="h-11 gap-2">
          <a href={image} download={`2026-${slug}.png`}><DownloadIcon className="size-4" aria-hidden /> {t('savePicture')}</a>
        </Button>
        {follow && (
          <Button type="button" variant="outline" className="h-11 gap-2" disabled={follow.busy || follow.done} onClick={follow.run}>
            {follow.done && <CheckIcon className="size-4" aria-hidden />} {t(follow.done ? 'following' : 'follow')}
          </Button>
        )}
      </div>
      {shared === 'copied' && <p role="status" className="text-sm text-muted-foreground">{t('copied')}</p>}
      {shared === 'failed' && <p role="alert" className="text-sm text-destructive">{t('copyFailed')}</p>}
      {follow?.failed && <p role="alert" className="text-sm text-destructive">{t('followFailed')}</p>}
    </div>
  );
}
