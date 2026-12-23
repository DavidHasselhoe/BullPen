/**
 * The maths behind "Your 2026 in stocks" (/2026). Pure and client-safe: every
 * input is a stored daily close. Percent only, never what a person earned: no
 * account existed for the whole year.
 */

import type { PersonFacts } from '@/lib/year/year-person';

/** The launch switch, on since 2026-12-23. Off hides the Home link and the sitemap entry. */
export const YEAR_LIVE: boolean = true;
/** With the switch off, the pages open on localhost only and are a 404 once deployed. */
export const YEAR_OPEN = YEAR_LIVE || process.env.NODE_ENV !== 'production';

export const YEAR = 2026;
/** The close the year is measured from, and the last day it can run to. */
export const YEAR_BASE = '2025-12-31';
export const YEAR_END = '2026-12-31';
/** Home stops linking to the page after this day. */
export const YEAR_HOME_UNTIL = '2027-01-31';

export const MIN_PICKS = 3;
export const MAX_PICKS = 5;

/** A fall has to reach this far below the start before a recovery is called a comeback. */
const COMEBACK_FALL = 0.9;
/** Points kept for a slide's line, enough for a phone-width chart. */
const LINE_POINTS = 60;

export interface YearSeries {
  ticker: string;
  name: string;
  /** From YEAR_BASE to the latest close, ascending. */
  closes: { date: string; close: number }[];
}

export interface YearCompany {
  ticker: string;
  name: string;
  /** Price change since YEAR_BASE, percent. */
  pct: number;
  /** What one share cost at YEAR_BASE and at the latest close, in dollars. */
  first: number;
  last: number;
}

export interface YearStory {
  /** Best year first. */
  companies: YearCompany[];
  /** companies[0]'s year as a line. */
  best: { line: number[] };
  /** The market's year (SPY, percent) and which of the companies did better. */
  market: { pct: number; beat: string[] } | null;
  comeback: { ticker: string; name: string; low: number; lowDate: string; last: number; rise: number; line: number[] } | null;
}

/**
 * Drops a lone bad close: over 40% away from both the day before and the day
 * after. TwelveData has LB at 19.63 on 2026-06-22, between 63.95 and 63.93,
 * which read as the year's biggest comeback. Real one-day swings that reverse
 * stayed under 25% in 2026.
 */
const off = (a: number, b: number) => Math.abs(a / b - 1) > 0.4;
const dropBadCloses = (s: YearSeries): YearSeries => ({
  ...s,
  closes: s.closes.filter(({ close }, i, all) => i === 0 || i === all.length - 1 || !(off(close, all[i - 1].close) && off(close, all[i + 1].close))),
});

/** What only the signed-in person's own slides say. */
export interface MyYear {
  person: PersonFacts;
  /** Stocks they own; false when these are the ones they follow. */
  own: boolean;
  /** The kind of company most of them are, and which ones. */
  favorite: { sector: string; tickers: string[] } | null;
  /** All positions together against what was paid, percent. Null unless every position counts. */
  sinceBought: number | null;
  /** Owned, but without a full year of closes. */
  skipped: string[];
}

/** The most common sector, if at least two stocks share it and no other sector ties. */
export function favoriteSector(stocks: { ticker: string; sector: string | null }[]): MyYear['favorite'] {
  const groups = new Map<string, string[]>();
  for (const { ticker, sector } of stocks) if (sector) groups.set(sector, [...(groups.get(sector) ?? []), ticker]);
  const [first, second] = [...groups].sort((a, b) => b[1].length - a[1].length);
  return first && first[1].length >= 2 && first[1].length !== second?.[1].length ? { sector: first[0], tickers: first[1] } : null;
}

const ends = (s: YearSeries) => ({ first: s.closes[0].close, last: s.closes[s.closes.length - 1].close });

function thin(s: YearSeries): number[] {
  const step = Math.max(1, Math.ceil(s.closes.length / LINE_POINTS));
  // Counted from the end, so the line always finishes on the real last close.
  return s.closes.filter((_, i) => (s.closes.length - 1 - i) % step === 0).map((c) => c.close);
}

/** `market`: the market's own year in percent. */
export function buildYearStory(raw: YearSeries[], market: number | null): YearStory {
  const series = raw.map(dropBadCloses);
  const companies = series
    .map((s): YearCompany => {
      const { first, last } = ends(s);
      return { ticker: s.ticker, name: s.name, pct: (last / first - 1) * 100, first, last };
    })
    .sort((a, b) => b.pct - a.pct);

  const of = (ticker: string) => series.find((s) => s.ticker === ticker)!;
  const best = of(companies[0].ticker);

  // Not the best company: it already has its own slide.
  const comeback = series
    .filter((s) => s !== best)
    .flatMap((s) => {
      const { first, last } = ends(s);
      const low = s.closes.reduce((m, c) => (c.close < m.close ? c : m));
      if (low.close > first * COMEBACK_FALL || last <= first) return [];
      return [{ ticker: s.ticker, name: s.name, low: low.close, lowDate: low.date, last, rise: (last / low.close - 1) * 100, line: thin(s) }];
    })
    .sort((a, b) => b.rise - a.rise)[0];

  return {
    companies,
    market: market == null ? null : { pct: market, beat: companies.filter((c) => c.pct > market).map((c) => c.ticker) },
    best: { line: thin(best) },
    comeback: comeback ?? null,
  };
}

/** One address per set of companies, whatever order they were picked in. */
export const picksSlug = (tickers: string[]) => [...tickers].sort().join('-').toLowerCase();

/** The tickers in a /2026/<slug> address, or null when it is not 1 to 5 of them. */
export function parsePicks(slug: string): string[] | null {
  const tickers = [...new Set(slug.toUpperCase().split('-'))].sort();
  // From 1: someone who owns one stock can share its year. The picker asks for MIN_PICKS.
  const ok = tickers.length <= MAX_PICKS && tickers.every((t) => /^[A-Z]{1,5}(\.[A-Z])?$/.test(t));
  return ok ? tickers : null;
}
