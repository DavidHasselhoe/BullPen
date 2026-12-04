/**
 * The shared price stream must fit TwelveData's 500 WebSocket credits, which the
 * whole account shares. Runs the real WsManager against a fake TwelveData that
 * follows the rules measured live on 2026-12-04: symbols are accepted in order,
 * the rest come back in `fails`, and an unsubscribe frees its credits at once.
 *
 * Run: npm run test-ws-cap   (no network, no credits)
 */
import assert from 'node:assert/strict';
import { WsManager } from '@/lib/market-data/ws-manager';
import { SP500_TICKERS } from '@/lib/market-data/sp500';

process.env.TWELVE_DATA_API_KEY = 'test';

let freeCredits = 500;
const sockets: FakeSocket[] = [];

class FakeSocket extends EventTarget {
  static CONNECTING = 0;
  static OPEN = 1;
  readyState = 0;
  held = new Set<string>();
  refusals = 0;
  constructor() {
    super();
    sockets.push(this);
    setTimeout(() => {
      this.readyState = 1;
      this.dispatchEvent(new Event('open'));
    }, 1);
  }
  send(raw: string) {
    const { action, params } = JSON.parse(raw);
    const symbols: string[] = params?.symbols?.split(',') ?? [];
    const fails: { symbol: string; message: string }[] = [];
    for (const symbol of symbols) {
      if (action === 'unsubscribe' && this.held.delete(symbol)) freeCredits++;
      if (action !== 'subscribe') continue;
      if (freeCredits > 0) {
        freeCredits--;
        this.held.add(symbol);
      } else {
        fails.push({ symbol, message: 'Unfortunately, no credits are left to subscribe to any new symbols.' });
      }
    }
    this.refusals += fails.length;
    if (action === 'subscribe') {
      setTimeout(() => this.dispatchEvent(new MessageEvent('message', {
        data: JSON.stringify({ event: 'subscribe-status', status: fails.length ? 'warning' : 'ok', success: [], fails }),
      })), 1);
    }
  }
  close() {
    this.readyState = 2;
    // The close event lands after the handshake, not inside close().
    setTimeout(() => {
      this.readyState = 3;
      freeCredits += this.held.size;
      this.held.clear();
      this.dispatchEvent(Object.assign(new Event('close'), { code: 1005, reason: '' }));
    }, 5);
  }
}
globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;

const settle = () => new Promise((resolve) => setTimeout(resolve, 40));
const listen = (id: string, symbols: string[]) =>
  WsManager.addListener({ id, symbols: new Set(symbols), onTick: () => {} });

async function main() {
  // 1. The heatmap alone stays under the limit, and what is left out is known.
  assert.ok(SP500_TICKERS.length > 500, 'the case this guards against');
  listen('heatmap', SP500_TICKERS);
  await settle();
  const ws = sockets[0];
  assert.equal(ws.refusals, 0, 'heatmap must not ask for more than the plan allows');
  assert.ok(ws.held.size < 500, 'room is left for other server instances');
  assert.deepEqual(
    new Set([...ws.held, ...WsManager.unstreamedSymbols()]),
    new Set(SP500_TICKERS),
    'every ticker is either streamed or polled'
  );

  // 2. A stock page opened next to the heatmap gets its live price.
  listen('stock-page', ['IBIT', 'ZTS']);
  await settle();
  assert.ok(ws.held.has('IBIT') && ws.held.has('ZTS'), 'small streams win over the heatmap');
  assert.equal(ws.refusals, 0);

  // 3. Another server instance holds most credits: refused symbols are not
  //    recorded as live, and a new stock page still takes a heatmap slot.
  WsManager.removeListener('heatmap');
  WsManager.removeListener('stock-page');
  await settle();
  freeCredits = 20;
  listen('heatmap', SP500_TICKERS);
  await settle();
  assert.equal(sockets[1].held.size, 20);
  assert.equal(WsManager.subscribedCount, 20, 'refused symbols must not count as subscribed');
  assert.equal(WsManager.unstreamedSymbols().length, SP500_TICKERS.length - 20);
  listen('stock-page', ['IBIT']);
  await settle();
  assert.ok(sockets[1].held.has('IBIT'));

  // 4. A viewer arriving while the last connection is still closing must not
  //    leave a second connection open that nothing tracks or closes.
  WsManager.removeListener('heatmap');
  WsManager.removeListener('stock-page');
  listen('next-viewer', ['AAPL']);
  await settle();
  assert.equal(WsManager.subscribedCount, 1, 'old socket closing must not wipe the new one');
  WsManager.removeListener('next-viewer');
  await settle();
  assert.equal(sockets.filter((s) => s.readyState === 1).length, 0, 'no orphaned connection');

  console.log('ws-cap: all checks passed');
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
