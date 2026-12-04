/**
 * Which followed companies a headline is about, read from the headline itself.
 *
 * The news feed's `related` field is the ticker that was queried, not what the
 * story covers (an Nvidia headline came back tagged AAPL), so it cannot pick
 * the logo or the label. A headline names its companies by ticker ("INTC, AMD") or by
 * name ("Costco Is Down 10%"), and that is what this matches. No match means no
 * logo and no label, never a guess.
 */

export interface FollowedCompany {
  symbol: string;
  name: string | null;
}

const SUFFIX = /\b(incorporated|inc|corporation|corp|company|co|holdings|holding|group|plc|ltd|limited|class [a-c]|common stock|n\.?v|s\.?a|ag|se)\b\.?/gi;
/** First words too generic to stand for one company on their own. */
// ponytail: a hand list of everyday first words; check against a dictionary if wrong labels keep turning up.
const GENERIC = new Set([
  'advanced', 'american', 'general', 'united', 'first', 'international', 'national', 'global', 'the', 'new',
  'bank', 'best', 'capital', 'digital', 'direct', 'dollar', 'eastern', 'energy', 'financial', 'gold', 'health', 'home',
  'johnson', 'life', 'live', 'micro', 'morgan', 'northern', 'open', 'public', 'real', 'republic', 'rocket', 'royal',
  'silver', 'smart', 'southern', 'standard', 'super', 'taiwan', 'texas', 'trade', 'union', 'universal', 'western', 'world',
]);
/** Tickers that are everyday headline words ("AI Stocks Soar"): those companies match by name only. */
const WORD_TICKERS = new Set(['AI', 'IT', 'TV', 'PC']);

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function nameKeys(name: string): string[] {
  const clean = name.replace(/^the\s+/i, '').replace(SUFFIX, ' ').replace(/[,.]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const keys = [clean];
  const first = clean.split(' ')[0];
  if (first.length >= 4 && !GENERIC.has(first.toLowerCase()) && first !== clean) keys.push(first);
  return keys;
}

export function matchFollowed(headline: string, followed: FollowedCompany[]): FollowedCompany[] {
  return followed.filter((c) => {
    // Tickers are matched case-sensitively and as whole words: "AMD" yes, "amd" or "T" in "TSLA" no.
    const sym = c.symbol.split('/')[0];
    if (
      sym.length >= 2 && !WORD_TICKERS.has(sym) &&
      new RegExp(`(^|[^A-Za-z0-9$])\\$?${escape(sym)}(?![A-Za-z0-9])`).test(headline)
    ) return true;
    // Names match in any case but must start like a name: "Nvidia" for "NVIDIA", never
    // "target" for Target, and "Price Target" is not the retailer.
    return (c.name ? nameKeys(c.name) : []).some((key) =>
      [...headline.matchAll(new RegExp(`(?<!price )\\b${escape(key)}(?![A-Za-z])`, 'gi'))].some(
        ([m]) => m[0] === key[0] || m[0] !== m[0].toLowerCase(),
      ),
    );
  });
}
