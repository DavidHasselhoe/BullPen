/**
 * One calendar row per company, for companies listed under several share
 * classes (GOOG and GOOGL, BF.A and BF.B): they report once, for all of them.
 *
 * Matched on name and ticker together rather than a fixed list of pairs. Either
 * alone merges different companies: Fox (FOX) and Fox Factory (FOXF), or the two
 * banks called First Bancorp (FBP and FBNC).
 */

import { displayCompanyName } from './company-name';
import { isDuplicateShareClass } from './dual-class-shares';
import { SP500_TICKERS } from './sp500';

interface Listing {
  symbol: string;
  name?: string;
}

/** "Alphabet Inc. Class C Common Stock" and "Alphabet, Inc." both give "alphabet". */
function companyKey(name = ''): string {
  return displayCompanyName(name.replace(/\s+series [a-z]\b.*$/i, '')).toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Tickers that differ only by a class letter: BF.A and BF.B, UA and UAA, GEF and GEF.B. */
function differByClassLetter(a: string, b: string): boolean {
  if (a === b) return false;
  const [short, long] = [a.replace('.', ''), b.replace('.', '')].sort((x, y) => x.length - y.length);
  if (short.length < long.length) return long.slice(0, -1) === short;
  // Only the letters classes use, or Graham Holdings (GHC) and Graham Corporation (GHM) become one.
  return long.slice(0, -1) === short.slice(0, -1) && /[A-CK]$/.test(short) && /[A-CK]$/.test(long);
}

/** Two share classes of one company. */
export function isOtherShareClass(a: Listing, b: Listing): boolean {
  if (!differByClassLetter(a.symbol, b.symbol)) return false;
  const key = companyKey(a.name);
  return key !== '' && key === companyKey(b.name);
}

/** The class people know comes first: the S&P 500's (BRK.B), then a plain ticker over a dotted one (GEF, not GEF.B). */
function classRank({ symbol }: Listing): number {
  if (SP500_TICKERS.includes(symbol) && !isDuplicateShareClass(symbol)) return 0;
  return symbol.includes('.') ? 2 : 1;
}

/** Drops the other share classes of a company on the same day. Equally known classes keep the earlier row. */
export function onePerCompany<T extends Listing>(rows: T[], dayOf: (row: T) => string): T[] {
  const kept = new Map<string, T[]>();
  const dropped = new Set<T>();
  // A stable sort, so ties stay in the caller's order.
  for (const row of [...rows].sort((a, b) => classRank(a) - classRank(b))) {
    const key = `${dayOf(row)}|${companyKey(row.name)}`;
    const sameName = kept.get(key) ?? [];
    if (sameName.some((other) => isOtherShareClass(other, row))) dropped.add(row);
    else kept.set(key, [...sameName, row]);
  }
  return rows.filter((row) => !dropped.has(row));
}
