import { UpgradePage } from '@/components/billing/UpgradeContent';
import { getLandingBrief } from '@/lib/landing/live-cards';
import { getLandingStocks } from '@/lib/landing/stock-answers';

/** Per request: the brief and the story are today's. */
export const dynamic = 'force-dynamic';

/** Plain words here: no bold, no dollar sign before a ticker. */
const plain = (s: string) => s.replace(/\*\*/g, '').replace(/\$([A-Z]{1,5})\b/g, '$1');

/** The new upgrade page: real writing where the old one shows screenshots. Served at /upgrade while the Paper and Night preview is on (middleware.ts). */
export default async function UpgradeNext() {
  const [brief, stocks] = await Promise.all([getLandingBrief(), getLandingStocks()]);
  const s = stocks.find((x) => x.story);
  return <UpgradePage live={{ brief: brief && { ...brief, title: plain(brief.title), text: plain(brief.text) }, story: s ? { ticker: s.ticker, name: s.name, changePct: s.changePct, date: s.date, text: s.text } : null }} />;
}
