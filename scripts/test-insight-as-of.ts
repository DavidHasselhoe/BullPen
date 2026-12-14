/**
 * "Today on your stocks" stores a fact once and shows it all day, next to live
 * figures. A fact read off the live price must therefore say what time it was
 * true. Two checks, no network:
 *  1. Move every price and see which facts' numbers change: exactly those must
 *     be marked by readsLivePrice(), so a new price-based type can't be missed.
 *  2. The sentence opens with that time, in English and Norwegian.
 *
 * Run: npx tsx scripts/test-insight-as-of.ts
 */
import assert from 'node:assert/strict';
import i18next from 'i18next';
import en from '../lib/i18n/locales/en/holdings.json';
import no from '../lib/i18n/locales/no/holdings.json';
import { setClock } from '../lib/dates/clock';
import { allCandidates, readsLivePrice, FACT_TYPES, type InsightInput } from '../lib/holdings/insights/facts';
import { factSentence, formatters } from '../components/holdings/TodayInsightCard';

const TODAY = '2026-12-14';
const day = (i: number) => new Date(Date.parse('2026-03-01') + i * 86_400_000).toISOString().slice(0, 10);
// Two stocks that always move together (twin_bet) and SPY, up to yesterday.
const series = (base: number) => Array.from({ length: 288 }, (_, i) => ({ date: day(i), close: base + i + (i % 2) * 3 }));
// Four 10% drops, each followed by more than a month of calm.
const longCloses = Array.from({ length: 300 }, (_, i) => 100 * 0.9 ** Math.floor(i / 60));

/** `k` scales today's prices; nothing else differs between two inputs. */
function input(k: number): InsightInput {
  const pos = (symbol: string, price: number, changePct: number, avgPrice: number, purchased: string | null) =>
    ({ symbol, shares: 10, avgPrice, purchased, price: price * k, changePct: changePct * k, sector: 'Technology' });
  return {
    today: TODAY,
    sessionToday: true,
    positions: [
      pos('AVGO', 350, 6, 100, '2024-12-12'),
      pos('NVDA', 180, 0.2, 170, null),
      { ...pos('MU', 100, -6, 90, null), shares: 5 },
      { ...pos('KO', 60, 0.1, 55, null), shares: 60 / k, sector: 'Consumer' },
    ],
    closes: new Map([['AVGO', series(50)], ['NVDA', series(60)], ['SPY', series(400)]]),
    earnings: new Map([['NVDA', [
      { symbol: 'NVDA', date: '2026-12-18', hour: 'amc', epsActual: null, epsEstimate: 1 },
      ...['2026-09-01', '2026-06-01', '2026-03-10', '2025-12-01'].map((date) => ({ symbol: 'NVDA', date, hour: 'amc', epsActual: 2, epsEstimate: 1 })),
    ]]]) as unknown as InsightInput['earnings'],
    dividends: new Map(),
    congress: [{ symbol: 'AVGO', tradeType: 'buy', disclosureDate: TODAY, transactionDate: '2026-12-01', displayName: 'A', slug: 'a', assetType: 'Stock', amountRange: '$1' }] as unknown as InsightInput['congress'],
    fundMoves: [{ symbol: 'AVGO', period: '2026-09-30', fund: { slug: 'f', name: 'F' }, status: 'new', sharesChangePct: null, valueUsd: 1 }] as unknown as InsightInput['fundMoves'],
    health: new Map([['AVGO', [{ date: '2026-01-01', grade: 'B', method: 3 }, { date: '2026-12-01', grade: 'A', method: 3 }]]]),
    longCloses: new Map([['MU', longCloses]]),
  };
}

const numbersOf = (k: number) => {
  const out = new Map<string, string>();
  for (const c of allCandidates(input(k))) out.set(c.type, `${out.get(c.type) ?? ''}${c.key}${JSON.stringify(c.numbers)}`);
  return out;
};
const before = numbersOf(1);
const after = numbersOf(1.1);
const sample = new Map(allCandidates(input(1)).map((c) => [c.type, c]));
// dividend_income multiplies shares by announced dividends; it never reads a price.
for (const type of FACT_TYPES.filter((x) => x !== 'dividend_income')) {
  const c = sample.get(type);
  assert.ok(c, `the test portfolio no longer produces ${type}`);
  assert.equal(readsLivePrice(type, c.numbers), before.get(type) !== after.get(type), `${type}: readsLivePrice() disagrees with what a price move does to it`);
}
assert.equal(readsLivePrice('milestone', { kind: 'anniversary', years: 1, gainPct: null }), false, 'an anniversary with no gain has no price in it');

(async () => {
  await i18next.init({ resources: { en: { holdings: en }, no: { holdings: no } }, lng: 'en', interpolation: { escapeValue: false } });
  // The card from 2026-12-14: stored 09:50 New York, still on screen that evening.
  const card = {
    kind: 'fact' as const, type: 'day_attribution' as const, symbols: ['AVGO'], asOf: '2026-12-14T14:50:40Z',
    numbers: { symbol: 'AVGO', share: 54, portfolioPct: 3.43, symbolPct: 4.14 },
  };
  const say = (lang: string, locale: string, hour12: boolean, c: typeof card | Omit<typeof card, 'asOf'>) => {
    setClock({ timeZone: 'Europe/Oslo', hour12, locale });
    return factSentence(c, i18next.getFixedT(lang, 'holdings'), formatters(locale, 'USD', 1)).replace(/[  ]/g, ' ');
  };
  const enText = say('en', 'en-US', true, card);
  const noText = say('no', 'nb', false, card);
  assert.match(enText, /^As of 3:50 PM: AVGO made up 54% of your portfolio's \+3\.4% move today\./);
  assert.match(noText, /^Per kl\. 15[:.]50: AVGO utgjorde 54 % av porteføljens bevegelse på \+3,4 % i dag\./);
  const { asOf: _asOf, ...undated } = card;
  assert.match(say('en', 'en-US', true, undated), /^AVGO made up/);
  console.log(`${enText}\n${noText}\ninsight as-of ok`);
})();
