import { UpgradePage, type UpgradeLive } from '@/components/billing/UpgradeContent';
import { toTeaser } from '@/lib/briefs/teaser';
import { getLandingStocks } from '@/lib/landing/stock-answers';
import { createServerClient } from '@/lib/supabase/client';

/** Per request: the brief and the story are today's. */
export const dynamic = 'force-dynamic';

/** The latest brief that has a short version. Only the part free accounts read on Home (toTeaser). */
async function latestBrief(): Promise<UpgradeLive['brief']> {
  const { data } = await createServerClient().from('daily_briefs').select('title, content, published_date')
    .order('published_date', { ascending: false }).limit(5);
  for (const b of data ?? []) {
    const text = toTeaser(b).content.replace(/^## TL;DR\s*/, '').replace(/\*\*/g, '').replace(/\$([A-Z]{1,5})\b/g, '$1');
    if (text) return { title: b.title.replace(/\$([A-Z]{1,5})\b/g, '$1'), text, date: b.published_date };
  }
  return null;
}

/** The new upgrade page: real writing where the old one shows screenshots. Served at /upgrade while the Paper and Night preview is on (middleware.ts). */
export default async function UpgradeNext() {
  const [brief, stocks] = await Promise.all([latestBrief().catch(() => null), getLandingStocks()]);
  const s = stocks.find((x) => x.story);
  return <UpgradePage live={{ brief, story: s ? { ticker: s.ticker, name: s.name, changePct: s.changePct, date: s.date, text: s.text } : null }} />;
}
