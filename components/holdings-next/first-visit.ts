import { useEffect, useState, useSyncExternalStore } from 'react';

/** Per page: opening Home first doesn't use up the Holdings opening. */
const keyFor = (page: string) => `${page}_intro_day`;
const today = () => new Date().toDateString();

function playedToday(page: string): boolean {
  try {
    return localStorage.getItem(keyFor(page)) === today();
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
const noSubscribe = () => () => {};

export function useCalm(shown: boolean, page = 'holdings'): boolean {
  // Read once per mount, and never on the server: a server-rendered page (the
  // stock page) hydrates as "not played", then settles, instead of mismatching.
  const [readOnce] = useState(() => {
    let played: boolean | undefined;
    return () => (played ??= playedToday(page));
  });
  const calm = useSyncExternalStore(noSubscribe, readOnce, () => false);
  useEffect(() => {
    if (!shown) return;
    try {
      localStorage.setItem(keyFor(page), today());
    } catch {
      // Storage is blocked: it plays every time.
    }
  }, [shown, page]);
  return calm;
}
