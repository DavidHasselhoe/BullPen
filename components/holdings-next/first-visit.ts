import { useEffect, useState } from 'react';

const KEY = 'holdings_intro_day';
const today = () => new Date().toDateString();

function playedToday(): boolean {
  try {
    return localStorage.getItem(KEY) === today();
  } catch {
    return false; // Storage is blocked, or this is the server.
  }
}

/**
 * The opening sequence (counter, light, words, line, boxes) plays on the first
 * visit of the day. True on later ones: the page opens settled, and only what
 * the reader sets off themselves still moves. Counted as played once the
 * numbers are on screen, so leaving while it loads doesn't use it up.
 */
export function useCalm(shown: boolean): boolean {
  const [calm] = useState(playedToday);
  useEffect(() => {
    if (!shown) return;
    try {
      localStorage.setItem(KEY, today());
    } catch {
      // Storage is blocked: it plays every time.
    }
  }, [shown]);
  return calm;
}
