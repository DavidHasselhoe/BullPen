/**
 * WsManager — global singleton that maintains ONE persistent TwelveData WebSocket
 * connection and fans price ticks out to all registered SSE listeners.
 *
 * TwelveData Venture plan allows:
 *   - 3 connections max across all environments (prod / stage / local)
 *   - No per-connection symbol limit (1 MB message cap per subscribe call)
 *   - 1 WS credit per subscribed symbol, 500 in total for the whole account:
 *     every Vercel instance, preview and local dev server draws on the same 500
 *
 * Past 500, TwelveData refuses the symbols that come last and says so only in
 * the `fails` list of subscribe-status. So the manager asks for at most
 * MAX_WS_SYMBOLS, small streams first, and quotes whatever is not streaming
 * once a minute so it never freezes at its first price.
 * Check: npm run test-ws-cap.
 *
 * The instance lives in `globalThis` so it survives across warm Vercel invocations
 * on the same process / Node.js instance.
 *
 * Uses Node's built-in WebSocket (global since Node 22; Vercel runs 24.x).
 */

const WS_URL = 'wss://ws.twelvedata.com/v1/quotes/price';

// Heartbeat interval recommended by TwelveData docs to keep connection stable
const HEARTBEAT_MS = 10_000;
// Reconnect delay on unexpected close
const RECONNECT_DELAY_MS = 3_000;
// ponytail: fixed headroom of 20 credits for stock pages served by other
// instances. Coordinate through Redis if several instances stream at once often.
const MAX_WS_SYMBOLS = 480;
// Symbols without a stream are quoted this often, at 1 API credit each...
const POLL_MS = 60_000;
// ...and at most this many per round (of 610 credits/min), taking turns.
const POLL_MAX = 60;

export interface PriceTick {
  symbol: string;
  price: number;
  change?: number;
  changePercent?: number;
  previousClose: number;
  dayVolume?: number;
}

export interface WsListener {
  id: string;
  symbols: Set<string>;
  onTick: (tick: PriceTick) => void;
}

interface TwelveDataPriceEvent {
  event?: string;
  symbol?: string;
  price?: number;
  day_volume?: number;
  /** Legacy fields still sent by some instruments */
  close?: string;
  change?: string;
  percent_change?: string;
  previous_close?: string;
  /** On subscribe-status: the symbols TwelveData refused */
  fails?: { symbol?: string; message?: string }[];
}

// ---- singleton state (survives warm restarts) ----

interface ManagerState {
  ws: WebSocket | null;
  listeners: Map<string, WsListener>;
  /** Current set of symbols the WS is subscribed to */
  subscribed: Set<string>;
  /** Symbols we may hold now: MAX_WS_SYMBOLS, or fewer when other instances use the credits */
  limit: number;
  pollTimer: ReturnType<typeof setInterval> | null;
  /** Previous-close map used to compute change when not provided */
  prevClose: Map<string, number>;
  heartbeatTimer: ReturnType<typeof setInterval> | null;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  destroyed: boolean;
}

declare global {
  var __wsManagerState: ManagerState | undefined;
}

function getState(): ManagerState {
  if (!global.__wsManagerState) {
    global.__wsManagerState = {
      ws: null,
      listeners: new Map(),
      subscribed: new Set(),
      limit: MAX_WS_SYMBOLS,
      pollTimer: null,
      prevClose: new Map(),
      heartbeatTimer: null,
      reconnectTimer: null,
      destroyed: false,
    };
  }
  return global.__wsManagerState;
}

// ---- helpers ----

function getApiKey(): string {
  const k = process.env.TWELVE_DATA_API_KEY;
  if (!k) throw new Error('TWELVE_DATA_API_KEY not set');
  return k;
}

function parseTick(raw: TwelveDataPriceEvent, state: ManagerState): PriceTick | null {
  if (!raw.symbol) return null;

  // Accept both `event:"price"` format and legacy close-field format
  const priceRaw = raw.price != null ? raw.price : parseFloat(raw.close ?? '');
  if (!priceRaw || isNaN(priceRaw) || priceRaw <= 0) return null;

  let pc = parseFloat(raw.previous_close ?? '');
  let hasPrevClose = pc > 0;
  if (!hasPrevClose) {
    const cached = state.prevClose.get(raw.symbol);
    if (cached != null && cached > 0) {
      pc = cached;
      hasPrevClose = true;
    } else {
      pc = priceRaw;
    }
  } else {
    state.prevClose.set(raw.symbol, pc);
  }

  const change =
    raw.change != null
      ? parseFloat(raw.change as string)
      : hasPrevClose
        ? priceRaw - pc
        : undefined;

  const pct =
    raw.percent_change != null
      ? parseFloat(raw.percent_change as string)
      : hasPrevClose && pc > 0
        ? ((priceRaw - pc) / pc) * 100
        : undefined;

  // Rounded to 4 decimals: the UI shows 2, and raw float math (1.2300000000000182)
  // doubled the size of every tick streamed to the browser.
  const round4 = (n: number | undefined) => (n == null ? n : Math.round(n * 1e4) / 1e4);

  return {
    symbol: raw.symbol,
    price: priceRaw,
    change: round4(change),
    changePercent: round4(pct),
    previousClose: hasPrevClose ? pc : 0,
    dayVolume: raw.day_volume,
  };
}

function send(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

/** Every requested symbol, smallest listener first: a stock page outranks the heatmap. */
function wantedSymbols(state: ManagerState): string[] {
  const listeners = [...state.listeners.values()].sort((a, b) => a.symbols.size - b.symbols.size);
  return [...new Set(listeners.flatMap((l) => [...l.symbols]))];
}

function unstreamedSymbols(state: ManagerState): string[] {
  return wantedSymbols(state).filter((s) => !state.subscribed.has(s));
}

function fanOut(state: ManagerState, tick: PriceTick): void {
  for (const listener of state.listeners.values()) {
    if (!listener.symbols.has(tick.symbol)) continue;
    try {
      listener.onTick(tick);
    } catch {
      // Listener may have closed — harmless
    }
  }
}

function syncSubscriptions(state: ManagerState): void {
  const ws = state.ws;
  if (!ws || ws.readyState !== WebSocket.OPEN) return;

  const wanted = new Set(wantedSymbols(state).slice(0, state.limit));

  // Drop first: the new symbols may need the credits this frees
  const toDrop = [...state.subscribed].filter((s) => !wanted.has(s));
  if (toDrop.length > 0) {
    send(ws, { action: 'unsubscribe', params: { symbols: toDrop.join(',') } });
    for (const s of toDrop) state.subscribed.delete(s);
  }

  const toAdd = [...wanted].filter((s) => !state.subscribed.has(s));
  if (toAdd.length > 0) {
    send(ws, { action: 'subscribe', params: { symbols: toAdd.join(',') } });
    for (const s of toAdd) state.subscribed.add(s);
  }
}

function handleRefused(state: ManagerState, fails: { symbol?: string; message?: string }[]): void {
  for (const f of fails) if (f.symbol) state.subscribed.delete(f.symbol);

  // Out of credits (an unknown symbol is refused without this message): keep to
  // what we hold, and re-sync so the smallest listeners get those slots.
  if (fails.some((f) => /credits/i.test(f.message ?? '')) && state.subscribed.size < state.limit) {
    console.warn(`[WsManager] Out of WebSocket credits, ${fails.length} symbols refused, streaming ${state.subscribed.size}`);
    state.limit = state.subscribed.size;
    syncSubscriptions(state);
  }
}

/** Real quotes for the symbols without a stream, then another try at streaming them. */
async function pollUnstreamed(state: ManagerState): Promise<void> {
  const missing = unstreamedSymbols(state);
  if (missing.length > 0) {
    const round = Math.floor(Date.now() / POLL_MS) % Math.ceil(missing.length / POLL_MAX);
    try {
      // Imported here because seed-prices imports this file.
      const { seedPrices } = await import('./seed-prices');
      await seedPrices(missing.slice(round * POLL_MAX, (round + 1) * POLL_MAX), (symbol, { volume, ...quote }) => {
        if (!state.subscribed.has(symbol)) fanOut(state, { symbol, ...quote, dayVolume: volume });
      });
    } catch (err) {
      console.warn('[WsManager] Polling unstreamed symbols failed', err);
    }
  }
  state.limit = MAX_WS_SYMBOLS;
  syncSubscriptions(state);
}

// ---- connection management ----

function connect(state: ManagerState): void {
  if (state.destroyed) return;

  let apiKey: string;
  try {
    apiKey = getApiKey();
  } catch {
    console.error('[WsManager] Cannot connect — TWELVE_DATA_API_KEY not set');
    return;
  }

  const ws = new WebSocket(`${WS_URL}?apikey=${encodeURIComponent(apiKey)}`);
  state.ws = ws;

  ws.addEventListener('open', () => {
    state.subscribed.clear();
    state.limit = MAX_WS_SYMBOLS;
    syncSubscriptions(state);

    // Heartbeat — TwelveData docs recommend every ~10s
    if (state.heartbeatTimer) clearInterval(state.heartbeatTimer);
    state.heartbeatTimer = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        send(ws, { action: 'heartbeat' });
      }
    }, HEARTBEAT_MS);
  });

  ws.addEventListener('message', (event) => {
    if (state.ws !== ws) return; // replaced by a newer connection
    try {
      // TwelveData sends text frames; anything else is not a price event.
      if (typeof event.data !== 'string') return;
      const raw = JSON.parse(event.data) as TwelveDataPriceEvent;
      if (raw.fails?.length) handleRefused(state, raw.fails);
      // Only forward actual price events
      if (!raw.symbol || raw.event === 'subscribe-status' || raw.event === 'unsubscribe-status') return;

      const tick = parseTick(raw, state);
      if (!tick) return;

      fanOut(state, tick);
    } catch {
      // Ignore malformed frames
    }
  });

  ws.addEventListener('error', (event) => {
    console.error('[WsManager] WebSocket error', (event as ErrorEvent).message ?? event.type);
  });

  ws.addEventListener('close', ({ code, reason }) => {
    console.warn(`[WsManager] Connection closed (${code} ${reason})`);
    // A viewer can arrive while the old socket is still closing. Without this its
    // close event wiped the new connection's state, and that connection stayed
    // open, untracked, holding its credits.
    if (state.ws !== ws) return;
    if (state.heartbeatTimer) {
      clearInterval(state.heartbeatTimer);
      state.heartbeatTimer = null;
    }
    state.ws = null;
    state.subscribed.clear();

    // Reconnect if there are still listeners
    if (!state.destroyed && state.listeners.size > 0) {
      state.reconnectTimer = setTimeout(() => connect(state), RECONNECT_DELAY_MS);
    }
  });
}

function ensureConnected(state: ManagerState): void {
  if (
    state.ws &&
    (state.ws.readyState === WebSocket.OPEN || state.ws.readyState === WebSocket.CONNECTING)
  ) {
    return;
  }
  if (state.reconnectTimer) {
    clearTimeout(state.reconnectTimer);
    state.reconnectTimer = null;
  }
  connect(state);
}

// ---- public API ----

export const WsManager = {
  /**
   * Register an SSE listener. The manager opens (or reuses) the shared WS
   * connection and subscribes to the listener's symbols.
   */
  addListener(listener: WsListener): void {
    const state = getState();
    state.listeners.set(listener.id, listener);
    ensureConnected(state);
    syncSubscriptions(state);
    state.pollTimer ??= setInterval(() => void pollUnstreamed(state), POLL_MS);
  },

  /**
   * Deregister a listener. Unsubscribes any symbols no longer needed by other listeners.
   * Closes the WS connection when the last listener leaves.
   */
  removeListener(id: string): void {
    const state = getState();
    state.listeners.delete(id);

    if (state.listeners.size === 0) {
      // No more clients — close cleanly
      if (state.heartbeatTimer) {
        clearInterval(state.heartbeatTimer);
        state.heartbeatTimer = null;
      }
      if (state.reconnectTimer) {
        clearTimeout(state.reconnectTimer);
        state.reconnectTimer = null;
      }
      if (state.pollTimer) {
        clearInterval(state.pollTimer);
        state.pollTimer = null;
      }
      state.ws?.close();
      state.ws = null;
      state.subscribed.clear();
    } else {
      // Unsubscribe symbols no longer needed
      syncSubscriptions(state);
    }
  },

  /** Current number of registered SSE listeners (useful for debugging). */
  get listenerCount(): number {
    return getState().listeners.size;
  },

  /** Current number of subscribed symbols. */
  get subscribedCount(): number {
    return getState().subscribed.size;
  },

  /** Requested symbols with no live stream; these are quoted every POLL_MS instead. */
  unstreamedSymbols(): string[] {
    return unstreamedSymbols(getState());
  },

  /** Returns true if prevClose is already seeded for this symbol. */
  hasPrevClose(symbol: string): boolean {
    return getState().prevClose.has(symbol);
  },

  /**
   * Seed a previous-close price so parseTick can compute change/changePercent
   * on the first WebSocket tick for this symbol (TwelveData WS never sends prevClose).
   * Only sets the value if one isn't already cached.
   */
  seedPrevClose(symbol: string, prevClose: number): void {
    if (prevClose > 0) {
      const state = getState();
      if (!state.prevClose.has(symbol)) {
        state.prevClose.set(symbol, prevClose);
      }
    }
  },
};
