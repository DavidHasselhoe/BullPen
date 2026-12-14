'use client';

import { useCallback, useSyncExternalStore } from 'react';

export interface LivePrice {
  symbol: string;
  price: number;
  change?: number;
  changePercent?: number;
  previousClose: number;
  dayVolume?: number;
  /** When this tick arrived (ms). */
  at?: number;
}

export type LivePriceMap = Map<string, LivePrice>;

/**
 * Subscribe to real-time price ticks for a list of symbols via SSE backed by
 * the TwelveData WebSocket singleton (WsManager).
 *
 * Connections are SHARED. Every caller asking for the same symbol set attaches
 * to one EventSource, ref-counted, and the stream closes once the last of them
 * unmounts. This used to open a fresh EventSource per call site, so a single
 * page could hold several connections to the same endpoint for the same
 * symbol: a deep dive report subscribes for its verdict bar while the price
 * panel inside it subscribes for the chart, and opening the advanced chart
 * over a stock page does the same thing. Each of those is a long-lived
 * serverless invocation, which is exactly the cost this app has already been
 * bitten by.
 *
 * Sharing is keyed on the whole symbol set, not per symbol. Two callers asking
 * for identical sets share; ["NVDA"] and ["NVDA","MSFT"] still get their own
 * streams. Splitting and merging subscriptions per symbol would dedupe those
 * too, at the cost of real bookkeeping, and the overlapping-set case is rare
 * next to the identical-set one this fixes.
 *
 * Reconnect strategy: a released channel is held open for a grace period
 * before closing, so a symbol change or a remount hands over without a gap in
 * ticks, and a re-subscribe inside that window reuses the warm stream.
 */

/** How long a channel with no listeners stays open before closing. */
const RELEASE_GRACE_MS = 250;

interface Channel {
  es: EventSource;
  /** Latest tick per symbol, so a late joiner isn't blank until the next one. */
  prices: LivePriceMap;
  listeners: Set<() => void>;
  closeTimer: ReturnType<typeof setTimeout> | null;
  /** Pending publish of `prices` to listeners; see FLUSH_MS. */
  flushTimer: ReturnType<typeof setTimeout> | null;
}

/**
 * Ticks are published to React at most this often. The stream opens with one
 * message per symbol (25 on Discover), and each used to publish a new Map and
 * notify synchronously; useSyncExternalStore can't batch those, so the page
 * re-rendered 25 times back to back: a ~2s long task on a mid-range phone,
 * two thirds of Discover's Total Blocking Time (Lighthouse, 2026-10-21).
 */
const FLUSH_MS = 100;

const channels = new Map<string, Channel>();

/**
 * Last prices of channels closed because the tab went away, so the stream that
 * reopens on return starts from them instead of blank until its first flush.
 * Only away-closes are kept, so this holds at most the streams that were open
 * when the tab was hidden.
 */
const awaySnapshots = new Map<string, LivePriceMap>();

/** Stable identity so an unsubscribed caller doesn't re-render on every pass. */
const EMPTY: LivePriceMap = new Map();

function acquire(key: string, listener: () => void): Channel {
  const existing = channels.get(key);
  if (existing) {
    // Someone wants it again inside the grace window: keep the warm stream.
    if (existing.closeTimer) {
      clearTimeout(existing.closeTimer);
      existing.closeTimer = null;
    }
    existing.listeners.add(listener);
    return existing;
  }

  const es = new EventSource(`/api/market/prices/stream?symbols=${encodeURIComponent(key)}`);
  const seed = awaySnapshots.get(key);
  awaySnapshots.delete(key);
  const channel: Channel = { es, prices: seed ?? new Map(), listeners: new Set([listener]), closeTimer: null, flushTimer: null };
  // Ticks land here first; `prices` (the published snapshot) is replaced from
  // it once per flush.
  const latest: LivePriceMap = new Map(seed);

  es.onmessage = (e) => {
    try {
      const tick = JSON.parse(e.data) as LivePrice;
      if (!tick?.symbol) return;
      tick.at = Date.now();
      latest.set(tick.symbol, tick);
      channel.flushTimer ??= setTimeout(() => {
        channel.flushTimer = null;
        // New Map per publish. useSyncExternalStore compares snapshots by
        // identity, so mutating in place would never re-render.
        channel.prices = new Map(latest);
        for (const l of channel.listeners) l();
      }, FLUSH_MS);
    } catch {
      // ignore malformed frames
    }
  };

  // The browser reconnects an errored EventSource on its own.
  es.onerror = () => {};

  channels.set(key, channel);
  return channel;
}

function release(key: string, listener: () => void): void {
  const channel = channels.get(key);
  if (!channel) return;

  channel.listeners.delete(listener);
  if (channel.listeners.size > 0) return;

  channel.closeTimer = setTimeout(() => {
    // Re-check: a new subscriber may have arrived during the grace window.
    if (channel.listeners.size === 0) {
      if (tabAway) awaySnapshots.set(key, channel.prices);
      channel.es.close();
      if (channel.flushTimer) clearTimeout(channel.flushTimer);
      channels.delete(key);
    }
  }, RELEASE_GRACE_MS);
}

/**
 * A tab hidden for this long lets its streams go. Every open stream is a
 * server function handling ticks and reconnecting every 290s, so a BullPen
 * tab left in the background all day cost CPU and memory-hours for nobody
 * (Vercel Hobby Fluid CPU over quota, 2026-10-21). Short enough to matter,
 * long enough that a quick tab switch keeps the warm stream. Coming back
 * reopens immediately, and the stream's first message per symbol refills
 * the prices.
 */
const HIDDEN_RELEASE_MS = 30_000;

let tabAway = false;
let awayTimer: ReturnType<typeof setTimeout> | null = null;
const visibilityListeners = new Set<() => void>();

function onVisibilityChange(): void {
  if (awayTimer) clearTimeout(awayTimer);
  awayTimer = null;
  if (document.visibilityState === 'hidden') {
    awayTimer = setTimeout(() => {
      tabAway = true;
      for (const l of visibilityListeners) l();
    }, HIDDEN_RELEASE_MS);
  } else if (tabAway) {
    tabAway = false;
    for (const l of visibilityListeners) l();
  }
}

function subscribeTabAway(listener: () => void): () => void {
  if (visibilityListeners.size === 0) {
    document.addEventListener('visibilitychange', onVisibilityChange);
    // A tab opened in the background never fires the event until shown.
    if (document.visibilityState === 'hidden' && !awayTimer && !tabAway) onVisibilityChange();
  }
  visibilityListeners.add(listener);
  return () => {
    visibilityListeners.delete(listener);
    if (visibilityListeners.size === 0) {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      // With nobody listening, nothing would reset these when the tab is
      // shown again, and the next mount would read a stale "away".
      if (awayTimer) clearTimeout(awayTimer);
      awayTimer = null;
      tabAway = false;
    }
  };
}

/** True once the tab has been hidden for HIDDEN_RELEASE_MS; streams close while it is. */
export function useTabAway(): boolean {
  return useSyncExternalStore(subscribeTabAway, () => tabAway, () => false);
}

/**
 * useSyncExternalStore rather than useState plus an effect: the channel map IS
 * an external store, and this is the primitive built for reading one. It also
 * avoids the cascading render that calling setState in an effect body causes,
 * and gives a late joiner the channel's current prices on its very first
 * render instead of leaving it blank until the next tick.
 */
export function useLivePrices(symbols: string[]): LivePriceMap {
  const away = useTabAway();
  // Stable key — avoids resubscribing on every render. Empty while the tab is
  // away, which releases the stream.
  const symbolsKey = away ? '' : [...symbols].sort().join(',');

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (!symbolsKey) return () => {};
      acquire(symbolsKey, onStoreChange);
      return () => release(symbolsKey, onStoreChange);
    },
    [symbolsKey]
  );

  // Must return a stable reference between ticks or this re-renders forever:
  // channel.prices is only reassigned when a tick lands, and EMPTY is a
  // module-level constant.
  const getSnapshot = useCallback(
    () => (symbolsKey ? channels.get(symbolsKey)?.prices ?? EMPTY : EMPTY),
    [symbolsKey]
  );

  // The server has no channels, and no ticks to report.
  const getServerSnapshot = useCallback(() => EMPTY, []);

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
