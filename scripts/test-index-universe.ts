/**
 * Every S&P 500 and Nasdaq-100 member must be in the active screener universe.
 * Read-only, against the live database. Run: npx tsx scripts/test-index-universe.ts
 *
 * A member acquired since the last index sync can fail here until Monday's run.
 */
import { config } from 'dotenv';
config({ path: '.env.local' });

async function main() {
  const { getActiveUniverse } = await import('../lib/market-data/screener-universe');
  const { SP500_TICKERS } = await import('../lib/market-data/sp500');
  const { NASDAQ100_TICKERS } = await import('../lib/market-data/nasdaq100');

  const active = new Set(await getActiveUniverse());
  const missing = [...new Set([...SP500_TICKERS, ...NASDAQ100_TICKERS])].filter((t) => !active.has(t));
  if (missing.length > 0) {
    console.error(`Index members with no tier-1 row: ${missing.join(', ')}`);
    process.exit(1);
  }
  console.log(`All index members are in the active universe (${active.size} tickers).`);
}

main();
