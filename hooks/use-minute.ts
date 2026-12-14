'use client';

import { useSyncExternalStore } from 'react';

const everyMinute = (onChange: () => void) => {
  const id = setInterval(onChange, 60_000);
  return () => clearInterval(id);
};
const thisMinute = () => Math.floor(Date.now() / 60_000) * 60_000;

/** The current minute in ms, re-rendering as it passes. 0 on the server and through hydration. */
export function useMinute(): number {
  return useSyncExternalStore(everyMinute, thisMinute, () => 0);
}
