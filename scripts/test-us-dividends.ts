/**
 * Assert-based check that the dividend calendar keeps only US-listed rows. No framework.
 *   npm run test-us-dividends
 *
 * Pinned against the live case 2026-12-03: the calendar showed McDonald's
 * paying $129.87 on Dec 1, a foreign listing that shares the MCD ticker.
 */

import assert from 'node:assert/strict';
import { usDividendRows } from '../lib/twelvedata/twelvedata-client';
import { calendarDayKey } from '../lib/market-data/calendar-days';

const ex_date = '2026-12-01';
const rows = usDividendRows([
  { symbol: 'MCD', mic_code: 'XBUE', ex_date, amount: 129.87346 },
  { symbol: 'MCD', mic_code: 'XNYS', ex_date, amount: 1.93 },
  { symbol: 'IBKR', mic_code: 'XNGS', ex_date, amount: '0.15' },
  { symbol: 'CHDRF', mic_code: 'PINX', ex_date, amount: 6.6091323 }, // OTC: currency unknown
  { symbol: 'MTB', ex_date, amount: 35.3862 }, // no exchange: cannot be confirmed
]);

assert.deepEqual(rows, [
  { symbol: 'MCD', ex_dividend_date: ex_date, dividend_amount: 1.93 },
  { symbol: 'IBKR', ex_dividend_date: ex_date, dividend_amount: 0.15 },
]);

// Days cached before the filter hold foreign rows with no exchange to filter on, so they must never be read again.
assert.notEqual(calendarDayKey('dividends', ex_date), `calendar-day:dividends:${ex_date}`);

console.log('test-us-dividends: ok');
