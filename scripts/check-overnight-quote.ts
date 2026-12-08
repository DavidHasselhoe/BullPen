/**
 * What TwelveData's /quote?prepost=true returns during the US overnight
 * session (9 PM to 4 AM New York). One call, 1 credit. Run it inside the
 * overnight session and paste the output into
 * docs/research/us-23-hour-trading-2026-12-08.md:
 *
 *   npx tsx scripts/check-overnight-quote.ts [SYMBOL]
 */
import { config } from 'dotenv';
import { isOvernightSessionET } from '../lib/market-data/trading-day';

config({ path: '.env.local' });

const symbol = (process.argv[2] ?? 'NVDA').toUpperCase();
const key = process.env.TWELVE_DATA_API_KEY;
if (!key) throw new Error('TWELVE_DATA_API_KEY missing from .env.local');

const now = new Date();
const et = (unix: number) => new Date(unix * 1000).toLocaleString('en-US', { timeZone: 'America/New_York' });

async function main() {
  const res = await fetch(`https://api.twelvedata.com/quote?symbol=${symbol}&prepost=true&apikey=${key}`);
  const q = await res.json();
  console.log(JSON.stringify({
    checkedAtET: now.toLocaleString('en-US', { timeZone: 'America/New_York' }),
    overnightSessionNow: isOvernightSessionET(now),
    creditsUsed: res.headers.get('api-credits-used'),
    symbol,
    datetime: q.datetime,
    close: q.close,
    previous_close: q.previous_close,
    is_market_open: q.is_market_open,
    extended_price: q.extended_price,
    extended_percent_change: q.extended_percent_change,
    extended_timestamp: q.extended_timestamp,
    extendedTradeAtET: q.extended_timestamp ? et(Number(q.extended_timestamp)) : null,
    // A trade time after 20:00 ET would mean TwelveData now carries overnight prints.
  }, null, 2));
}

main();
