/**
 * The person's own year on /2026: what they opened, asked and followed. Pure
 * and client-safe; the rows come from lib/year/year-person-data.ts.
 */

/** Page visits are stored since this day, Bull's chats since the second one. The last slide says so. */
export const VISITS_SINCE = '2026-04-12';
export const CHATS_SINCE = '2026-07-17';

/** Reloads and quick back-and-forth on one stock are one visit. */
const SAME_VISIT_MS = 10 * 60_000;
/** Fewer than this and "You asked Bull N questions" is a sad slide. */
export const MIN_QUESTIONS = 10;
const MIN_LESSONS_FACT = 5;
/** Gap fillers join until the story has this many slides. */
const FULL_STORY = 8;

export interface Opened {
  ticker: string;
  name: string;
  visits: number;
  days: number;
}

export interface PersonFacts {
  firstName: string | null;
  /** Up to four of the stocks they opened, most opened first. Only ones we have prices for. */
  opened: Opened[];
  /** Every different stock they opened. */
  openedCount: number;
  /** Questions to Bull. */
  bull: number;
  /** Finished Academy lessons. */
  lessons: number;
  followed: number;
  owned: number;
  /** Looked at or followed, never owned, and up a lot since. */
  missed: { ticker: string; name: string; visits: number; pct: number } | null;
  /** For someone who owns nothing: what rose most since they followed it. */
  find: { ticker: string; name: string; pct: number } | null;
}

export type YearType = 'checker' | 'asker' | 'learner' | 'explorer' | 'collector' | 'owner' | 'scout';

/** One line per stock, most opened first. `first` is the day it was first opened. */
export function countVisits(rows: { ticker: string; visited_at: string }[]): { ticker: string; visits: number; days: number; first: string }[] {
  const byTicker = new Map<string, string[]>();
  for (const { ticker, visited_at } of rows) {
    const t = ticker.toUpperCase();
    byTicker.set(t, [...(byTicker.get(t) ?? []), new Date(visited_at).toISOString()]);
  }
  return [...byTicker]
    .map(([ticker, times]) => {
      times.sort();
      const visits = times.filter((t, i) => i === 0 || Date.parse(t) - Date.parse(times[i - 1]) > SAME_VISIT_MS).length;
      return { ticker, visits, days: new Set(times.map((t) => t.slice(0, 10))).size, first: times[0].slice(0, 10) };
    })
    .sort((a, b) => b.visits - a.visits || b.days - a.days);
}

/** The stock they kept coming back to, if there is one. */
export function obsession(p: PersonFacts): Opened | null {
  const top = p.opened[0];
  return top && top.visits >= 5 && top.days >= 3 ? top : null;
}

/** What kind of investor they were. The first match wins; everyone is something. */
export function personType(p: PersonFacts): { type: YearType; n: number; name?: string } {
  const checked = [...p.opened].sort((a, b) => b.days - a.days)[0];
  if (checked && checked.days >= 20) return { type: 'checker', n: checked.days, name: checked.name };
  if (p.bull >= 20) return { type: 'asker', n: p.bull };
  if (p.lessons >= 10) return { type: 'learner', n: p.lessons };
  if (p.openedCount >= 15) return { type: 'explorer', n: p.openedCount };
  if (p.followed >= 10) return { type: 'collector', n: p.followed };
  if (p.owned > 0) return { type: 'owner', n: p.owned };
  return { type: 'scout', n: p.followed };
}

/** One more number for the picture, never the one the type already gave. */
export function pictureFact(p: PersonFacts): { kind: 'bull' | 'days' | 'lessons'; n: number } | null {
  const { type } = personType(p);
  const top = obsession(p);
  if (type !== 'asker' && p.bull >= MIN_QUESTIONS) return { kind: 'bull', n: p.bull };
  if (type !== 'checker' && top) return { kind: 'days', n: top.days };
  if (type !== 'learner' && p.lessons >= MIN_LESSONS_FACT) return { kind: 'lessons', n: p.lessons };
  return null;
}

/** Owning or following a few stocks is no story of its own: those keep the companies picture. */
export const hasOwnPicture = (p: PersonFacts) => obsession(p) !== null || !['owner', 'scout'].includes(personType(p).type);

const ORDER = ['intro', 'openGuess', 'opened', 'guess', 'best', 'comeback', 'hardest', 'market', 'favorite', 'bought', 'missed', 'find', 'bull', 'type', 'share'];
/** General slides, in the order they fill a short personal story. */
const FILLERS = ['guess', 'comeback', 'market', 'favorite'];

/** Slides that also make sense as a picture to a friend. Not the guess, and nothing on how the person's own money did. */
export const PICTURED = ['opened', 'best', 'comeback', 'hardest', 'favorite', 'missed', 'find', 'bull', 'type'] as const;
export type Pictured = (typeof PICTURED)[number];

/** The pictures a person can choose from, the summary first. 'me' and 'companies' are the two summaries. */
export function pictureKeys(shown: string[], own: boolean, companies: number): string[] {
  // With one stock, the companies picture is already its best year.
  const slides = shown.filter((k) => (PICTURED as readonly string[]).includes(k) && !(k === 'best' && companies === 1));
  return own ? ['me', ...slides, 'companies'] : ['companies', ...slides];
}

/** Which of the slides that have something to say are shown, in order. A stranger's deck shows them all. */
export function slideOrder(available: ReadonlySet<string>, mine: boolean): string[] {
  const all = ORDER.filter((k) => available.has(k));
  if (!mine) return all;
  const keep = new Set(all.filter((k) => !FILLERS.includes(k)));
  for (const k of FILLERS) {
    // One guess is enough.
    if (keep.size < FULL_STORY && available.has(k) && !(k === 'guess' && keep.has('openGuess'))) keep.add(k);
  }
  return all.filter((k) => keep.has(k));
}
