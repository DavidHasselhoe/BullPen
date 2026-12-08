'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { isOvernightSessionET, marketCloseMinutesET, tradingMinutesET } from '@/lib/market-data/trading-day';

export type TradingSession = 'overnight' | 'pre-market' | 'regular' | 'after-hours' | 'closed';

/**
 * US equity session by the ET clock. Weekends and full-day holidays are
 * 'closed' all day, apart from the overnight session the night before a
 * trading day. Half days close at 13:00, with after-hours to 17:00.
 */
export function getSessionState(now = new Date()): TradingSession {
  // 9 PM to 4 AM ET ahead of a trading day. We have no overnight prices, so
  // data code treats it like 'closed'; only labels show it.
  if (isOvernightSessionET(now)) return 'overnight';
  const etMins = tradingMinutesET(now);
  if (etMins == null) return 'closed';
  const close = marketCloseMinutesET(now);
  if (etMins >= 240 && etMins < 570) return 'pre-market';           // 4:00–9:30 AM ET
  if (etMins >= 570 && etMins < close) return 'regular';            // 9:30 AM–4:00 PM ET
  if (etMins >= close && etMins < close + 240) return 'after-hours'; // 4:00–8:00 PM ET
  return 'closed';
}

/** No session with our prices is running, so a day's numbers are the last session's. */
export const isLastSession = (s: TradingSession): boolean => s === 'closed' || s === 'overnight';

export function useTradingSession(): TradingSession {
  const [session, setSession] = useState<TradingSession>(getSessionState);
  useEffect(() => {
    const id = setInterval(() => setSession(getSessionState()), 60_000);
    return () => clearInterval(id);
  }, []);
  return session;
}

const everyMinute = (onChange: () => void) => {
  const id = setInterval(onChange, 60_000);
  return () => clearInterval(id);
};
const overnightNow = () => isOvernightSessionET();

/**
 * Whether the overnight session is running, for labels. False on the server
 * and through hydration, then the client's clock: the server renders on its
 * own clock (or a cached page an hour old), so a label read straight from
 * getSessionState can disagree with the client's first render.
 */
export function useIsOvernight(): boolean {
  return useSyncExternalStore(everyMinute, overnightNow, () => false);
}
