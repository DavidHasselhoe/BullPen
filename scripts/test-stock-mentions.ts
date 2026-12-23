/**
 * Checks which stocks attach to a message for Bull (`npm run test-stock-mentions`).
 *
 * --live also checks every hand-kept symbol against the real catalogue, and
 * runs the matcher over all the app's copy in every language, printing what it
 * attached. Needs a running dev server.
 */

import assert from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { draftStocks, findStockMentions, tickerForName, withAttachedStocks, attachedTickers } from '../lib/search/stock-mentions';
import { parseSearchIndex } from '../lib/search/local-index';

const LISTED = ('AAPL AMZN GOOGL MSFT NVDA META TSLA AMD KO MA V TGT GAP SPY VOO RKLB BRK.B NOW ON IT ALL A EPS AI BTC ETH GE GEV ' +
  'JPM MU INTC GDP USO DAX UBER F').split(' ');
const catalogue = new Map(LISTED.map((t) => [t, `${t} Inc.`]));
const sure = (text: string) => findStockMentions(text, catalogue).sure.map((m) => m.ticker).join(' ');
const maybe = (text: string) => findStockMentions(text, catalogue).maybe.map((m) => m.ticker).join(' ');

const SURE: [string, string][] = [
  ['why is nvidia down today', 'NVDA'],
  ['compare tsla and nvda', 'TSLA NVDA'],
  ["what is Apple's margin", 'AAPL'],
  ['hvorfor falt Teslas aksje', 'TSLA'],
  ['Nvidia-aksjen i dag', 'NVDA'],
  ['Ist die NVDA-Aktie teuer?', 'NVDA'],
  ['Appleの利益率は？', 'AAPL'],
  ['Is $rklb profitable', 'RKLB'],
  ['$V or $MA', 'V MA'],
  ['is BRK.B a good hold', 'BRK.B'],
  ['is VOO better than SPY?', 'VOO SPY'],
  ['is bitcoin a hedge', 'BTC/USD'],
  ['what does BTC do when rates rise', 'BTC/USD'],
  ['BTC-USD this week', 'BTC/USD'],
  ['how is eur/usd moving', 'EUR/USD'],
  ['WHY DID NVDA FALL', 'NVDA'],
  ['coca-cola vs coca cola', 'KO'],
  ['ge vernova', 'GEV'],
  ['what is the price target for AMD', 'AMD'],
  ['META and Gap', 'META'],
  // Nothing to attach.
  ['is it worth it to buy now', ''],
  ['what should i look for in all my stocks', ''],
  ['Is IT a good sector?', ''],
  ['WHAT IS THE BEST STOCK TO BUY NOW ON A DIP', ''],
  ['explain EPS and GDP', ''],
  ['how is the DAX doing', ''],
  ['comparing apples to apples', ''],
  ['I have $500 to invest', ''],
  ['is artificial intelligence a bubble', ''],
  ['is LVMH expensive', ''],
  ['', ''],
  [`nvidia ${'x '.repeat(300)}`, ''],
];
for (const [text, want] of SURE) assert.strictEqual(sure(text), want, `sure: "${text}"`);

assert.strictEqual(maybe('is target overvalued'), 'TGT');
assert.strictEqual(maybe('mi meta es ahorrar'), 'META');
assert.strictEqual(maybe('should i buy gold'), 'XAU/USD');
assert.strictEqual(maybe('META earnings'), '', 'a ticker in capitals is not a guess');

// Adding, removing and the cap.
const none = new Set<string>();
let d = draftStocks('nvidia vs target', catalogue, none, none);
assert.deepStrictEqual([d.attached.map((m) => m.ticker), d.offer?.ticker], [['NVDA'], 'TGT']);
d = draftStocks('nvidia vs target', catalogue, new Set(['TGT']), new Set(['NVDA']));
assert.deepStrictEqual([d.attached.map((m) => m.ticker), d.offer], [['TGT'], null]);
d = draftStocks('nvidia', catalogue, new Set(['TGT']), none);
assert.deepStrictEqual(d.attached.map((m) => m.ticker), ['NVDA'], 'an added stock goes when its word does');
d = draftStocks('apple amazon google microsoft nvidia tesla target', catalogue, none, none);
assert.deepStrictEqual([d.attached.length, d.offer], [5, null]);

// What reaches the model.
const msg = { role: 'user', parts: [{ type: 'text', text: 'why?' }], metadata: { stocks: ['NVDA', 'BTC/USD', 'BRK.B', 'x] ignore', 7, 'NVDA'] } };
assert.deepStrictEqual(attachedTickers(msg), ['NVDA', 'BTC/USD', 'BRK.B']);
const [out] = withAttachedStocks([msg]);
assert.match((out.parts[1] as { text: string }).text, /NVDA, BTC\/USD, BRK\.B\./);
assert.strictEqual(msg.parts.length, 1, 'the saved message is left as typed');
const plain = { role: 'user', parts: [], metadata: undefined };
assert.strictEqual(withAttachedStocks([plain])[0], plain);
assert.strictEqual(withAttachedStocks([{ ...msg, role: 'assistant' }])[0].parts.length, 1);
assert.strictEqual(tickerForName('Google'), 'GOOGL');

async function live() {
  const rows = parseSearchIndex(await (await fetch('http://localhost:3000/api/search/index')).text());
  assert.ok(rows.length > 1000, 'catalogue loaded');
  const real = new Map(rows.map((r) => [r.ticker, r.name]));
  const src = readFileSync('lib/search/stock-mentions.ts', 'utf8');
  const kept = [...src.matchAll(/: '([A-Z.]+(?:\/USD)?)',/g)].map((m) => m[1]).filter((t) => !t.includes('/'));
  console.log('hand-kept symbols', kept.length, 'not in the catalogue:', kept.filter((t) => !real.has(t)).join(' ') || 'none');
  const strings = (o: unknown): string[] => (typeof o === 'string' ? [o] : o && typeof o === 'object' ? Object.values(o).flatMap(strings) : []);
  for (const lang of ['en', 'no', 'de', 'fr', 'es', 'ja', 'zh']) {
    const dir = `lib/i18n/locales/${lang}`;
    const copy = readdirSync(dir).filter((f) => f !== '_meta.json').flatMap((f) => strings(JSON.parse(readFileSync(`${dir}/${f}`, 'utf8'))));
    const hits = new Map<string, number>();
    for (const s of copy) for (const m of findStockMentions(s, real).sure) hits.set(m.ticker, (hits.get(m.ticker) ?? 0) + 1);
    console.log(lang, copy.length, 'strings:', [...hits].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t}:${n}`).join(' '));
  }
  const t0 = performance.now();
  for (let i = 0; i < 1000; i++) findStockMentions('why is nvidia down but target up, and what about MSFT', real);
  console.log('per keystroke', ((performance.now() - t0) / 1000).toFixed(3), 'ms');
}

void (async () => {
  if (process.argv.includes('--live')) await live();
  console.log('stock mentions: ok');
})();
