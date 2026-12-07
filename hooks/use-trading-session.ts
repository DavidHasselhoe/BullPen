'use client';

import { useEffect, useState } from 'react';
import { marketCloseMinutesET, tradingMinutesET } from '@/lib/market-data/trading-day';

export type TradingSession = 'pre-market' | 'regular' | 'after-hours' | 'closed';

/**
 * US equity session by the ET clock. Weekends and full-day holidays are
 * 'closed' all day. Half days close at 13:00, with after-hours to 17:00.
 */
export function getSessionState(now = new Date()): TradingSession {
  const etMins = tradingMinutesET(now);
  if (etMins == null) return 'closed';
  const close = marketCloseMinutesET(now);
  if (etMins >= 240 && etMins < 570) return 'pre-market';           // 4:00–9:30 AM ET
  if (etMins >= 570 && etMins < close) return 'regular';            // 9:30 AM–4:00 PM ET
  if (etMins >= close && etMins < close + 240) return 'after-hours'; // 4:00–8:00 PM ET
  return 'closed';
}

export function useTradingSession(): TradingSession {
  const [session, setSession] = useState<TradingSession>(getSessionState);
  useEffect(() => {
    const id = setInterval(() => setSession(getSessionState()), 60_000);
    return () => clearInterval(id);
  }, []);
  return session;
}
