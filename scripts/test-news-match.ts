/**
 * Checks Home's headline-to-company matcher (lib/dashboard/news-match.ts).
 * Run: npx tsx scripts/test-news-match.ts
 */
import assert from 'node:assert/strict';
import { matchFollowed, type FollowedCompany } from '../lib/dashboard/news-match';

const followed: FollowedCompany[] = [
  { symbol: 'COST', name: 'Costco Wholesale Corp' },
  { symbol: 'AMD', name: 'Advanced Micro Devices Inc.' },
  { symbol: 'NVDA', name: 'NVIDIA Corporation' },
  { symbol: 'AAPL', name: 'Apple Inc.' },
  { symbol: 'T', name: 'AT&T Inc.' },
  { symbol: 'BTC/USD', name: 'Bitcoin' },
];
const sym = (h: string) => matchFollowed(h, followed)[0]?.symbol ?? null;

assert.equal(sym('Should You Invest $1,000 in Costco Stock in October?'), 'COST');
assert.equal(sym('INTC, AMD, MU, SNDK, SOXX: Chips Slip Premarket'), 'AMD');
assert.equal(sym('Nvidia, Palantir, and Alphabet Are Sending Shockwaves'), 'NVDA');
assert.equal(sym('The Apple HomePad Pricing Vacuum'), 'AAPL');
assert.equal(sym('Bitcoin climbs past $120,000'), 'BTC/USD');
// "Advanced" alone is too generic to mean AMD, and a one-letter ticker never matches.
assert.equal(sym('Advanced packaging is the next bottleneck'), null);
assert.equal(sym('T-Mobile and Verizon cut prices'), null);
// Lowercase words are not tickers.
assert.equal(sym('Why amd shares are moving'), null);
// Not part of a longer word.
assert.equal(sym('Applebee owner reports earnings'), null);

// The label names the stock in words, so a wrong match reads as a false claim.
followed.push({ symbol: 'TGT', name: 'Target Corporation' }, { symbol: 'AI', name: 'C3.ai, Inc.' });
assert.equal(sym('Nvidia Price Target Raised at Morgan Stanley'), 'NVDA');
assert.equal(sym('Analysts lift their price targets'), null);
assert.equal(sym('AI Stocks Soar After Fed Decision'), null);
assert.equal(sym('Target Cuts Its Holiday Forecast'), 'TGT');
// A first word that is everyday English is not the company.
followed.push(
  { symbol: 'BBY', name: 'Best Buy Co., Inc.' }, { symbol: 'TTD', name: 'The Trade Desk, Inc.' },
  { symbol: 'HD', name: 'The Home Depot, Inc.' }, { symbol: 'BAC', name: 'Bank of America Corporation' },
  { symbol: 'KO', name: 'The Coca-Cola Company' }, { symbol: 'PLTR', name: 'Palantir Technologies Inc.' },
);
assert.equal(sym('2 Best Stocks to Buy Now'), null);
assert.equal(sym('Trade War Fears Return as Home Prices Fall and Bank Stocks Slide'), null);
assert.equal(sym('Coca-Cola Lands Cinema Deal'), 'KO');
assert.equal(sym('Home Depot Beats Estimates'), 'HD');
assert.equal(sym('Palantir Wins Army Contract'), 'PLTR');
// Every followed company in the headline is named, not only the first.
assert.deepEqual(matchFollowed('Nvidia and AMD Lead Chips Higher', followed).map((c) => c.symbol), ['AMD', 'NVDA']);

console.log('ok - news-match');
