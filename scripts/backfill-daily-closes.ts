/**
 * One-time fill of daily_closes for the S&P 500, back to 2025-12-30 so YTD 2026
 * and every 1W / 1M base have a close. One /time_series call per stock.
 *
 *   npx tsx scripts/backfill-daily-closes.ts --measure   one call, prints its real credit cost
 *   npx tsx scripts/backfill-daily-closes.ts             the whole index (~503 credits, ~2 min)
 *   npx tsx scripts/backfill-daily-closes.ts --only=ABC,XYZ
 *
 * Paced through the shared cron credit bucket (400/min), so it never pushes
 * the account past 610/min. Safe to re-run: rows upsert on (ticker, date).
 */
import { config } from 'dotenv';
config({ path: '.env.local' });

const FROM = '2025-12-30';
const CONCURRENCY = 6;

/** api-credits-used is the account's running total for the minute, so the cost is the difference between two back-to-back calls. */
async function measure(): Promise<void> {
  const call = async (symbol: string) => {
    const url = new URL('https://api.twelvedata.com/time_series');
    url.search = new URLSearchParams({
      symbol,
      interval: '1day',
      start_date: `${FROM} 00:00:00`,
      timezone: 'America/New_York',
      outputsize: '5000',
      apikey: process.env.TWELVE_DATA_API_KEY ?? '',
    }).toString();
    const res = await fetch(url);
    const body = (await res.json()) as { values?: unknown[] };
    return { bars: body.values?.length ?? 0, used: Number(res.headers.get('api-credits-used')) };
  };
  const a = await call('MSFT');
  const b = await call('NVDA');
  console.log(`${b.bars} bars per stock; minute total ${a.used} -> ${b.used}: ${b.used - a.used} credit(s) per call`);
}

async function main(): Promise<void> {
  if (process.argv.includes('--measure')) return measure();

  const { SP500_TICKERS } = await import('../lib/market-data/sp500');
  const { backfillTicker } = await import('../lib/market-data/daily-closes');
  const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
  const queue = [...(only ?? SP500_TICKERS)];
  const failed: string[] = [];
  let rows = 0;
  let done = 0;

  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      for (let ticker = queue.shift(); ticker; ticker = queue.shift()) {
        try {
          const n = await backfillTicker(ticker, FROM); // not `rows += await`: that reads rows before the await
          rows += n;
        } catch (err) {
          failed.push(`${ticker} (${err instanceof Error ? err.message : String(err)})`);
        }
        if (++done % 50 === 0) console.log(`${done} done, ${rows} rows`);
      }
    })
  );

  console.log(`Finished: ${done} tickers, ${rows} rows, ${failed.length} failed`);
  if (failed.length) console.log(`Failed:\n  ${failed.join('\n  ')}\nRe-run with --only=${failed.map((f) => f.split(' ')[0]).join(',')}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
