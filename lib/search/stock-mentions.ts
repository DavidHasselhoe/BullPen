/**
 * Finds the stocks a person names while typing to Bull, so the chat can attach
 * the exact symbol instead of leaving Bull to guess.
 *
 * Precision over reach: about 8% of the ordinary lowercase English words in the
 * app's own copy are also tickers ("now", "all", "it"), so a match has to be a
 * hand-checked name, a ticker in capitals, or "$ticker". A name that is also an
 * ordinary word in one of the app's languages is only offered. Everything else
 * attaches nothing, and Bull reads the text as it always has.
 *
 * scripts/test-stock-mentions.ts runs this over all the app's copy.
 */

import { COMMODITIES, CRYPTO_MAJORS, FOREX_MAJORS } from '@/lib/assets/asset-type';
import { displayCompanyName } from '@/lib/market-data/company-name';

export interface StockMention {
  ticker: string;
  name: string;
}

/** Same as Compare's limit, the most Bull can put side by side. */
export const MAX_ATTACHED = 5;

/** Longer than this is a pasted article, not a question about a stock. */
const MAX_TEXT = 500;

/** What people call a company → its symbol. Attaches on its own, in any case. */
const NAMES: Record<string, string> = {
  apple: 'AAPL', amazon: 'AMZN', google: 'GOOGL', alphabet: 'GOOGL', microsoft: 'MSFT', nvidia: 'NVDA',
  broadcom: 'AVGO', facebook: 'META', 'meta platforms': 'META', spacex: 'SPCX', tsmc: 'TSM', tesla: 'TSLA',
  berkshire: 'BRK.B', 'berkshire hathaway': 'BRK.B', 'eli lilly': 'LLY', micron: 'MU', 'sk hynix': 'SKHY',
  walmart: 'WMT', amd: 'AMD', jpmorgan: 'JPM', 'jp morgan': 'JPM', 'johnson & johnson': 'JNJ', mastercard: 'MA',
  exxon: 'XOM', exxonmobil: 'XOM', abbvie: 'ABBV', costco: 'COST', cisco: 'CSCO', palantir: 'PLTR', chevron: 'CVX',
  'coca-cola': 'KO', 'coca cola': 'KO', oracle: 'ORCL', 'palo alto networks': 'PANW', 'procter & gamble': 'PG',
  arista: 'ANET', 'bank of america': 'BAC', 'general electric': 'GE', 'home depot': 'HD', intel: 'INTC',
  'philip morris': 'PM', unitedhealth: 'UNH', 'applied materials': 'AMAT', amgen: 'AMGN', astrazeneca: 'AZN',
  crowdstrike: 'CRWD', 'goldman sachs': 'GS', hsbc: 'HSBC', ibm: 'IBM', 'lam research': 'LRCX',
  'morgan stanley': 'MS', netflix: 'NFLX', novartis: 'NVS', toyota: 'TM', 'texas instruments': 'TXN',
  'wells fargo': 'WFC', 'american express': 'AXP', amex: 'AXP', alibaba: 'BABA', citigroup: 'C', disney: 'DIS',
  'ge vernova': 'GEV', gilead: 'GILD', "mcdonald's": 'MCD', 'mcdonald’s': 'MCD', mcdonalds: 'MCD', pepsico: 'PEP',
  pepsi: 'PEP', qualcomm: 'QCOM', shopify: 'SHOP', totalenergies: 'TTE', verizon: 'VZ', applovin: 'APP',
  blackrock: 'BLK', conocophillips: 'COP', marvell: 'MRVL', nextera: 'NEE', 'novo nordisk': 'NVO', pfizer: 'PFE',
  santander: 'SAN', sony: 'SONY', 'at&t': 'T', 't-mobile': 'TMUS', accenture: 'ACN',
  boeing: 'BA', blackstone: 'BX', salesforce: 'CRM', fortinet: 'FTNT',
  'lockheed martin': 'LMT', medtronic: 'MDT', altria: 'MO', cloudflare: 'NET', 'rio tinto': 'RIO',
  starbucks: 'SBUX', sanofi: 'SNY', spotify: 'SPOT', seagate: 'STX', uber: 'UBER', unilever: 'UL',
  'western digital': 'WDC', airbnb: 'ABNB', comcast: 'CMCSA', marriott: 'MAR', moderna: 'MRNA', newmont: 'NEM',
  petrobras: 'PBR', sandisk: 'SNDK', snowflake: 'SNOW', adobe: 'ADBE', carvana: 'CVNA', doordash: 'DASH',
  datadog: 'DDOG', equinor: 'EQNR', 'general motors': 'GM', honeywell: 'HON', mercadolibre: 'MELI',
  servicenow: 'NOW', 'northrop grumman': 'NOC', barclays: 'BCS', 'deutsche bank': 'DB', nike: 'NKE',
  coinbase: 'COIN', nebius: 'NBIS', 'rocket lab': 'RKLB', roblox: 'RBLX',
  asml: 'ASML', paypal: 'PYPL', sofi: 'SOFI', rivian: 'RIVN', nio: 'NIO', supermicro: 'SMCI',
  microstrategy: 'MSTR', coreweave: 'CRWV', ferrari: 'RACE', chipotle: 'CMG', lululemon: 'LULU', ford: 'F',
  bitcoin: 'BTC/USD', btc: 'BTC/USD', ethereum: 'ETH/USD', eth: 'ETH/USD', solana: 'SOL/USD', dogecoin: 'DOGE/USD',
  cardano: 'ADA/USD', xrp: 'XRP/USD',
};

/**
 * Also ordinary words ("price target", Spanish "meta" = goal, German "arm" =
 * poor), or places people mention without meaning the stock ("my Robinhood
 * account", "I read on Reddit"), so these are only offered.
 */
const ORDINARY: Record<string, string> = {
  target: 'TGT', gap: 'GAP', visa: 'V', meta: 'META', block: 'XYZ', unity: 'U', shell: 'SHEL', match: 'MTCH',
  arm: 'ARM', reddit: 'RDDT', robinhood: 'HOOD', 'charles schwab': 'SCHW', 'interactive brokers': 'IBKR',
  gold: 'XAU/USD', silver: 'XAG/USD',
};

/** Tickers people type in lowercase that are no word in any app language. */
const LOWERCASE = new Set(
  ('aapl amzn googl goog msft nvda tsla avgo pltr nflx intc crwd tsm orcl csco jpm wmt jnj xom cvx sbux nke pypl sofi ' +
    'rivn nio smci mstr rklb nbis eqnr nvo lly brk.b abnb coin mrna spy voo vti qqq qqqm schd vxus vt gld slv').split(' '),
);

/** Capitals that mean something else in a money question, though each is (or may become) a ticker. */
const NOT_TICKERS = new Set(
  ('AI IT ALL NOW ON CAN ARE SO BE OR OK EPS ETF ETFS CEO CFO PE PEG PB PS PER PBR USA IPO DCF ROE ROI ROA GDP YTD QTD ' +
    'USD EUR JPY NOK SEK DKK CAD GBP CHF AUD CNY CPI PPI PCE RSI SMA EMA MACD ATR WTI FCF CSV PDF API APP DRIP PM AM ' +
    'EU UK US UE IA EE MB HQ VS TV PC XP FAQ TTM YOY QOQ ATH IRA IVA TVA MVA BNP PIB VIX SPX NDX DAX DOW FED SEC ESG CF ' +
    'TAX NEW BUY SELL HOLD BEST LOW HIGH NYSE DE LA EL EN ES ET UN SA AG SE NO HE').split(' '),
);

const PAIRS = new Map<string, string>([
  ...CRYPTO_MAJORS.map((c) => [c.ticker, c.name] as const),
  ...COMMODITIES.map((c) => [c.ticker, c.name] as const),
  ...FOREX_MAJORS.map((p) => [p, p] as const),
]);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const names = Object.keys({ ...NAMES, ...ORDINARY }).sort((a, b) => b.length - a.length).map(escape).join('|');

// Edges are Latin letters rather than \b, so a name inside Japanese or Chinese
// text still counts ("Appleの利益率"). A hyphen may follow: "Nvidia-Aktie".
const BEFORE = String.raw`(?<![\p{Script=Latin}\d_-])`;
const AFTER = String.raw`(?![\p{Script=Latin}\d_])`;
const NAME = new RegExp(`${BEFORE}(${names})(['’]?s)?${AFTER}`, 'giu');
const PAIR = new RegExp(`${BEFORE}([A-Z]{3,4})[/-]([A-Z]{3})${AFTER}`, 'giu');
const DOLLAR = new RegExp(String.raw`(?<![\p{Script=Latin}\d$])\$([A-Z]{1,5}(?:\.[AB])?)${AFTER}`, 'giu');
const CAPS = new RegExp(String.raw`(?<![\p{Script=Latin}\d_$/&.-])([A-Z]{2,5}(?:\.[AB])?)(?![\p{Script=Latin}\d_/&]|-[A-Z\d]{2})`, 'gu');
const LOWER = new RegExp(String.raw`(?<![\p{Script=Latin}\d_$/&.-])([a-z]{2,5}(?:\.b)?)${AFTER}`, 'giu');

/** The symbol for what people call a company ("google" → GOOGL), when it differs from the listed name. */
export function tickerForName(name: string): string | undefined {
  const n = name.trim().toLowerCase();
  return NAMES[n] ?? ORDINARY[n];
}

/** What to call an attached symbol on screen. The symbol itself until the catalogue has loaded. */
export function mentionName(ticker: string, catalogue: ReadonlyMap<string, string>): string {
  const listed = catalogue.get(ticker);
  return PAIRS.get(ticker) ?? (listed ? displayCompanyName(listed, ticker) : ticker);
}

/**
 * The stocks named in `text`, in the order they appear: `sure` ones attach by
 * themselves, `maybe` ones are offered. `catalogue` is ticker → listed name;
 * nothing outside it (or the known pairs) is ever returned.
 */
export function findStockMentions(text: string, catalogue: ReadonlyMap<string, string>): { sure: StockMention[]; maybe: StockMention[] } {
  if (text.length > MAX_TEXT) return { sure: [], maybe: [] };
  const sure: { at: number; ticker: string }[] = [];
  const maybe: { at: number; ticker: string }[] = [];
  const listed = (ticker: string) => catalogue.has(ticker) || PAIRS.has(ticker);

  for (const m of text.matchAll(PAIR)) {
    const ticker = `${m[1]}/${m[2]}`.toUpperCase();
    if (PAIRS.has(ticker)) sure.push({ at: m.index, ticker });
  }
  const inPair = (at: number) => sure.some((s) => s.ticker.includes('/') && at >= s.at && at < s.at + s.ticker.length);

  for (const m of text.matchAll(NAME)) {
    const name = m[1].toLowerCase();
    // "Comparing apples to apples" is not about Apple.
    if (inPair(m.index) || (name === 'apple' && m[2]?.toLowerCase() === 's')) continue;
    if (NAMES[name]) sure.push({ at: m.index, ticker: NAMES[name] });
    // META and GAP in capitals are tickers, picked up below. "Meta" is a guess.
    else if (m[1] !== ORDINARY[name]) maybe.push({ at: m.index, ticker: ORDINARY[name] });
  }
  for (const m of text.matchAll(DOLLAR)) sure.push({ at: m.index, ticker: tickerOf(m[1]) });
  for (const m of text.matchAll(LOWER)) {
    if (LOWERCASE.has(m[1].toLowerCase())) sure.push({ at: m.index, ticker: m[1].toUpperCase() });
  }
  // In a message typed all in capitals, capitals say nothing.
  const shouting = !/\p{Ll}/u.test(text) && /\p{Lu}\S*\s+\S+\s+\S/u.test(text);
  if (!shouting) {
    for (const m of text.matchAll(CAPS)) {
      if (!NOT_TICKERS.has(m[1]) && !inPair(m.index)) sure.push({ at: m.index, ticker: tickerOf(m[1]) });
    }
  }

  const seen = new Set<string>();
  const take = (found: { at: number; ticker: string }[]) =>
    found
      .sort((a, b) => a.at - b.at)
      .filter(({ ticker }) => listed(ticker) && !seen.has(ticker) && seen.add(ticker))
      .map(({ ticker }) => ({ ticker, name: mentionName(ticker, catalogue) }));
  return { sure: take(sure), maybe: take(maybe) };
}

/** BTC and ETH are also listed funds; someone typing them means the coin. */
function tickerOf(symbol: string): string {
  const s = symbol.toUpperCase();
  return PAIRS.has(`${s}/USD`) ? `${s}/USD` : s;
}

export interface DraftStocks {
  attached: StockMention[];
  /** At most one question at a time. */
  offer: StockMention | null;
}

/** What the chat box shows for the text in it, after the person's own adds and removes. */
export function draftStocks(
  text: string,
  catalogue: ReadonlyMap<string, string>,
  added: ReadonlySet<string>,
  removed: ReadonlySet<string>,
): DraftStocks {
  const { sure, maybe } = findStockMentions(text, catalogue);
  const attached = [...sure, ...maybe.filter((m) => added.has(m.ticker))]
    .filter((m) => !removed.has(m.ticker))
    .slice(0, MAX_ATTACHED);
  const offer = attached.length < MAX_ATTACHED
    ? maybe.find((m) => !added.has(m.ticker) && !removed.has(m.ticker)) ?? null
    : null;
  return { attached, offer };
}

const SYMBOL = /^[A-Z][A-Z0-9]{0,9}(?:\.[A-Z]{1,2}|\/[A-Z]{3})?$/;

/** The symbols stored on a sent message. Client-supplied, so only symbol-shaped strings pass. */
export function attachedTickers(message: { metadata?: unknown }): string[] {
  const stocks = (message.metadata as { stocks?: unknown } | null | undefined)?.stocks;
  if (!Array.isArray(stocks)) return [];
  return [...new Set(stocks.filter((s): s is string => typeof s === 'string' && SYMBOL.test(s)))].slice(0, MAX_ATTACHED);
}

/**
 * Tells Bull which symbols each message had attached. In the message rather
 * than the system prompt, so follow-ups remember it and the cached history
 * stays valid. Only the model's copy: the saved conversation keeps the text as
 * typed. No price or position here, since the tools read those live.
 */
export function withAttachedStocks<M extends { role: string; parts: unknown[]; metadata?: unknown }>(messages: M[]): M[] {
  return messages.map((m) => {
    const tickers = m.role === 'user' ? attachedTickers(m) : [];
    if (tickers.length === 0) return m;
    const text = `[Attached to this message, by exact symbol: ${tickers.join(', ')}. These are what the user means here and in follow-ups, ahead of the page they are on.]`;
    return { ...m, parts: [...m.parts, { type: 'text', text }] };
  });
}
