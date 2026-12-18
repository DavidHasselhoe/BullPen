/**
 * What an ETF holds, from SEC filings: free, no TwelveData credits (its ETF
 * endpoints need the Ultra plan, a 403 on ours).
 *
 *  - Holdings: the fund's latest public N-PORT-P (quarterly, ~60 days after
 *    the quarter ends). Every position with its share count, weight, country.
 *  - Yearly fee: the latest 485BPOS prospectus, inline XBRL
 *    oef:ExpensesOverAssets for this share class.
 *  - Tickers: cusip_ticker_map (the 13F feature's), then the free name match
 *    for US-listed companies filed with no CUSIP (Accenture, Trane).
 *
 * The filed weights are months old, and that is too old to show: VOO's Sep 30
 * weights put 9.5% of the fund in the wrong place against State Street's live
 * S&P 500 weights on Dec 11 (NVIDIA 8.4% vs 5.1%). The filed share counts
 * times the latest daily_closes brought it to 1.4%, the top 10 within 0.02
 * points. So stock funds are repriced to the latest close, and the page says
 * which day that is. Tested on 11 funds on 2026-12-18, see the memory note
 * project_etf_sec_data_accuracy.
 *
 * Not covered: unit trusts (SPY, DIA) and grantor trusts (GLD) file no N-PORT.
 */

import { getCached, getCachedStale, setCached } from '@/lib/cache/market-data-cache';
import { coalesce } from '@/lib/cache/request-coalesce';
import { rget, rset } from '@/lib/cache/redis-cache';
import { secFetch } from '@/lib/edgar/sec-fetch';
import { getDisplayNames } from '@/lib/market-data/display-names';
import { selectInChunks } from '@/lib/supabase/paging';
import { createServerClient } from '@/lib/supabase/client';

export interface FundHolding {
  name: string;
  /** Share classes of one company (GOOGL, GOOG) are one row; the biggest line first. */
  tickers: string[];
  /** % of the fund at the latest close (or as filed when the fund isn't repriced). */
  weight: number;
  /** % of the fund in the filing. */
  filedWeight: number;
  kind: 'stock' | 'bond' | 'other';
  country: string | null;
  sector: string | null;
}

export interface FundInside {
  ticker: string;
  fundName: string;
  /** 'sec': the fund's N-PORT filing. 'issuer': the issuer's daily holdings file (SPY, DIA). */
  source: 'sec' | 'issuer';
  /** The filing's report date (YYYY-MM-DD) and the day SEC published it. */
  asOf: string;
  filed: string;
  /** The close the weights are repriced to, null when shown as filed. */
  pricedOn: string | null;
  /** Net assets on asOf. */
  netAssets: number;
  /** The filing covers every share class (Vanguard: Admiral, Investor and ETF), so netAssets is the whole fund. */
  allClasses: boolean;
  /** Yearly fee, % of what you hold. */
  fee: number | null;
  kind: 'stocks' | 'bonds' | 'mixed';
  /** Companies (or issuers) inside, counted once per company. */
  count: number;
  /** The biggest positions, up to HOLDINGS_KEPT. */
  holdings: FundHolding[];
  /** Everything after them. */
  rest: { weight: number; count: number };
  /** Kinds of business, % of the stocks inside. */
  sectors: Array<{ name: string; weight: number }>;
  /** Where the companies are based (ISO 3166 alpha-2), % of the stocks inside. */
  countries: Array<{ code: string; weight: number }>;
  /** What the fund holds by type: stocks, government bonds, company bonds... % of the fund. */
  mix: Array<{ kind: string; weight: number }>;
  /** Share of the stocks we could name a ticker / a kind of business for. */
  coverage: { ticker: number; sector: number };
}

const HOLDINGS_KEPT = 120;
const TTL_SECONDS = 12 * 60 * 60;
const cacheKey = (ticker: string) => `etf-inside:v4:${ticker}`;
/** The name match the 13F resolver uses (lib/institutions/resolve-cusip.ts), stricter: no review step here. */
const NAME_MATCH_MIN = 0.8;
const NAME_MATCH_MAX_CALLS = 40;

const tag = (xml: string, t: string) => xml.match(new RegExp(`<(?:\\w+:)?${t}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${t}>`))?.[1]?.trim() ?? null;
const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
const realCusip = (c: string | null) => (c && /^[0-9A-Z]{9}$/.test(c) && c !== '000000000' ? c : null);

interface SeriesRef { seriesId: string; classId: string; classes: number }

/** Ticker -> SEC series and share class, from sec.gov's fund ticker file. null for a ticker that has none (SPY, GLD). */
async function seriesFor(ticker: string): Promise<SeriesRef | null> {
  const key = `etf-series:${ticker}`;
  const hit = await rget<SeriesRef | { none: true }>(key);
  if (hit) return 'none' in hit ? null : hit;
  const res = await secFetch('https://www.sec.gov/files/company_tickers_mf.json');
  if (!res.ok) throw new Error(`sec fund tickers ${res.status}`);
  const { fields, data } = (await res.json()) as { fields: string[]; data: Array<Array<string | number>> };
  const [iSeries, iClass, iSymbol] = ['seriesId', 'classId', 'symbol'].map((f) => fields.indexOf(f));
  const row = data.find((r) => String(r[iSymbol]).toUpperCase() === ticker);
  const ref = row ? { seriesId: String(row[iSeries]), classId: String(row[iClass]), classes: new Set(data.filter((r) => r[iSeries] === row[iSeries]).map((r) => r[iClass])).size } : null;
  await rset(key, ref ?? { none: true }, 7 * 86_400);
  return ref;
}

/** The newest filing of a form for a series or class: its folder and date. */
async function latestFiling(id: string, form: string): Promise<{ href: string; filed: string }[]> {
  const res = await secFetch(`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${id}&type=${form}&dateb=&owner=include&count=10&output=atom`);
  if (!res.ok) throw new Error(`sec ${form} list ${res.status}`);
  const atom = await res.text();
  const hrefs = [...atom.matchAll(/<filing-href>([^<]+)<\/filing-href>/g)].map((m) => m[1]);
  const dates = [...atom.matchAll(/<filing-date>([^<]+)<\/filing-date>/g)].map((m) => m[1]);
  return hrefs.map((href, i) => ({ href, filed: dates[i] ?? '' }));
}

/** The class's yearly fee from its latest prospectuses that carry one. */
async function feeFor(ref: SeriesRef): Promise<number | null> {
  const filings = (await latestFiling(ref.classId, '485BPOS')).slice(0, 4);
  for (const f of filings) {
    const index = await (await secFetch(f.href)).text();
    const docs = [...index.matchAll(/href="(?:\/ix\?doc=)?(\/Archives\/edgar\/data\/[^"]+\.htm)"/g)].map((m) => m[1]).filter((d) => !/index|ex99|ex-99/i.test(d)).slice(0, 2);
    for (const doc of docs) {
      const html = await (await secFetch(`https://www.sec.gov${doc}`)).text();
      const facts = [...html.matchAll(/<ix:nonFraction[^>]*name="oef:ExpensesOverAssets"[^>]*>[\s\S]*?<\/ix:nonFraction>/g)].map((m) => m[0]);
      if (!facts.length) continue;
      // The class is either in the context's id (Vanguard) or in the context's member (Schwab, ARK use ids like "c2").
      const contexts = new Set([...html.matchAll(/<(?:\w+:)?context\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/(?:\w+:)?context>/g)].filter((m) => m[2].includes(ref.classId)).map((m) => m[1]));
      const fact = facts.find((x) => x.includes(ref.classId))
        ?? facts.find((x) => contexts.has(x.match(/contextRef="([^"]+)"/)?.[1] ?? ''))
        ?? (facts.length === 1 ? facts[0] : null);
      if (!fact) continue;
      const scale = Number(fact.match(/scale="(-?\d+)"/)?.[1] ?? '-2');
      const value = Number(fact.replace(/<[^>]+>/g, '').trim()) * 10 ** (scale + 2);
      if (Number.isFinite(value) && value >= 0 && value < 5) return Math.round(value * 1000) / 1000;
    }
  }
  return null;
}

interface Row { name: string; cusip: string | null; pct: number; assetCat: string | null; issuerCat: string | null; country: string | null; ticker?: string }

interface Source {
  rows: Row[];
  fundName: string | null;
  asOf: string;
  filed: string;
  netAssets: number;
  allClasses: boolean;
  fee: number | null;
  source: FundInside['source'];
}

/** The fund's latest N-PORT-P and prospectus fee. null when SEC has no series for the ticker. */
async function fromSec(ticker: string): Promise<Source | null> {
  const ref = await seriesFor(ticker);
  if (!ref) return null;
  const [nport] = await latestFiling(ref.seriesId, 'NPORT-P');
  if (!nport) return null;
  const res = await secFetch(nport.href.replace(/[^/]+$/, '') + 'primary_doc.xml');
  if (!res.ok) throw new Error(`sec nport ${res.status}`);
  const xml = await res.text();
  const fee = await feeFor(ref).catch(() => null);
  // Cash collateral and money funds (IWM lends out its shares: 12.7% of the filing) and derivatives are not what the fund is in.
  const rows: Row[] = (xml.match(/<(?:\w+:)?invstOrSec>[\s\S]*?<\/(?:\w+:)?invstOrSec>/g) ?? []).map((b) => ({
    name: decode(tag(b, 'name') ?? tag(b, 'title') ?? ''),
    cusip: realCusip(tag(b, 'cusip')),
    pct: Number(tag(b, 'pctVal')) || 0,
    assetCat: tag(b, 'assetCat'),
    issuerCat: tag(b, 'issuerCat'),
    country: tag(b, 'invCountry'),
  })).filter((r) => r.pct > 0 && r.assetCat !== 'STIV' && r.assetCat !== 'DE' && r.name);
  return {
    rows,
    fundName: decode(tag(xml, 'seriesName') ?? '') || null,
    asOf: tag(xml, 'repPdDate') ?? '',
    filed: nport.filed,
    netAssets: Number(tag(xml, 'netAssets')) || 0,
    allClasses: ref.classes > 1,
    fee,
    source: 'sec',
  };
}

/**
 * SPY and DIA are unit trusts: no N-PORT. Their weights come from State
 * Street's daily holdings file, which the weekly index sync already stores
 * (index_weights, lib/market-data/index-events.ts). No country, size or fee.
 */
const ISSUER_FILES: Record<string, string> = { SPY: 'sp500', DIA: 'dow30' };
async function fromIssuerFile(ticker: string): Promise<Source | null> {
  const indexId = ISSUER_FILES[ticker];
  if (!indexId) return null;
  const { data, error } = await createServerClient().from('index_weights').select('ticker, weight_pct, as_of').eq('index_id', indexId);
  if (error) throw new Error(`index_weights ${error.message}`);
  if (!data?.length) return null;
  const names = await getDisplayNames(data.map((r) => r.ticker)).catch(() => new Map<string, string>());
  const asOf = data.reduce((m, r) => (r.as_of > m ? r.as_of : m), '');
  return {
    rows: data.map((r) => ({ name: names.get(r.ticker) ?? r.ticker, cusip: null, pct: Number(r.weight_pct), assetCat: 'EC', issuerCat: null, country: null, ticker: r.ticker })).filter((r) => r.pct > 0),
    fundName: null,
    asOf,
    filed: asOf,
    netAssets: 0,
    allClasses: false,
    fee: null,
    source: 'issuer',
  };
}

const BOND_KINDS: Record<string, string> = { UST: 'government', USGA: 'agency', USGSE: 'agency', MUN: 'municipal', NUSS: 'foreignGovernment', CORP: 'company' };
function kindOf(r: Row): string {
  if (r.assetCat === 'EC' || r.assetCat === 'EP') return 'stocks';
  if (r.assetCat?.startsWith('ABS')) return 'mortgage';
  if (r.assetCat === 'DBT') return BOND_KINDS[r.issuerCat ?? ''] ?? 'otherBonds';
  if (r.assetCat === 'SN') return 'notes';
  return 'other';
}

/** What the cache holds: FundInside plus every company's weight, for overlap. Server only: VTI has 3,600. */
type FundFull = FundInside & { weights: Record<string, number> };
/** One key per company, the same for its share classes in every fund. */
const companyKey = (tickers: string[]) => [...tickers].sort()[0];

async function build(ticker: string): Promise<FundFull | null> {
  const src = (await fromIssuerFile(ticker)) ?? (await fromSec(ticker));
  if (!src || src.rows.length === 0) return null;
  const { rows, asOf } = src;

  const supabase = createServerClient();
  // Tickers by CUSIP.
  const cusips = [...new Set(rows.map((r) => r.cusip).filter((c): c is string => !!c))];
  const mapped = await selectInChunks<{ cusip: string; symbol: string | null }, string>(cusips, (slice) => supabase.from('cusip_ticker_map').select('cusip, symbol').in('cusip', slice));
  const symbolOf = new Map(mapped.rows.filter((m) => m.symbol).map((m) => [m.cusip, m.symbol!]));
  const stocks = rows.filter((r) => kindOf(r) === 'stocks');
  const stockWeight = stocks.reduce((s, r) => s + r.pct, 0);
  const tickerFor = new Map<Row, string>();
  for (const r of stocks) {
    if (r.ticker) tickerFor.set(r, r.ticker);
    else if (r.cusip && symbolOf.has(r.cusip)) tickerFor.set(r, symbolOf.get(r.cusip)!);
  }
  // US-listed companies based abroad are often filed with no CUSIP, only an ISIN. Only in a mostly-US fund:
  // in a world fund the name match would pin Samsung on whatever US company is spelled closest.
  const mappedWeight = stocks.filter((r) => tickerFor.has(r)).reduce((s, r) => s + r.pct, 0);
  if (stockWeight > 0 && mappedWeight / stockWeight >= 0.5) {
    const missing = stocks.filter((r) => !tickerFor.has(r)).sort((a, b) => b.pct - a.pct).slice(0, NAME_MATCH_MAX_CALLS);
    await Promise.all(missing.map(async (r) => {
      const { data } = await supabase.rpc('match_company_index_by_name' as never, { query_name: r.name, min_similarity: NAME_MATCH_MIN } as never);
      const hit = (data as Array<{ ticker: string; similarity: number }> | null)?.[0];
      if (hit) tickerFor.set(r, hit.ticker);
    }));
  }

  // Kinds of business, from the screener and the sectors the 13F feature filled in.
  const tickers = [...new Set(tickerFor.values())];
  const [stats, extra] = await Promise.all([
    selectInChunks<{ ticker: string; sector: string | null }, string>(tickers, (slice) => supabase.from('screener_stats').select('ticker, sector').in('ticker', slice)),
    selectInChunks<{ ticker: string; sector: string | null }, string>(tickers, (slice) => supabase.from('ticker_sectors' as never).select('ticker, sector').in('ticker', slice) as never),
  ]);
  const sectorOf = new Map<string, string>();
  for (const s of [...extra.rows, ...stats.rows]) if (s.sector) sectorOf.set(s.ticker, s.sector);

  // Reprice to the latest close: filed weight x (close now / close on the report day). Stocks with no
  // close in daily_closes (outside the S&P 500 and Nasdaq-100) move with the average of the priced ones.
  let pricedOn: string | null = null;
  const ratio = new Map<string, number>();
  const { data: latest } = await supabase.from('daily_closes' as never).select('date').order('date', { ascending: false }).limit(1) as { data: Array<{ date: string }> | null };
  const { data: onReport } = asOf
    ? await supabase.from('daily_closes' as never).select('date').lte('date', asOf).order('date', { ascending: false }).limit(1) as { data: Array<{ date: string }> | null }
    : { data: null };
  const to = latest?.[0]?.date, from = onReport?.[0]?.date;
  if (to && from && to > from && tickers.length) {
    const read = (date: string) => selectInChunks<{ ticker: string; close: number }, string>(tickers, (slice) => supabase.from('daily_closes' as never).select('ticker, close').eq('date', date).in('ticker', slice) as never);
    const [a, b] = await Promise.all([read(from), read(to)]);
    const then = new Map(a.rows.map((r) => [r.ticker, Number(r.close)]));
    for (const r of b.rows) { const p = then.get(r.ticker); if (p && p > 0) ratio.set(r.ticker, Number(r.close) / p); }
  }
  const pricedWeight = stocks.filter((r) => ratio.has(tickerFor.get(r) ?? '')).reduce((s, r) => s + r.pct, 0);
  const total = rows.reduce((s, r) => s + r.pct, 0);
  const reprice = stockWeight / total >= 0.5 && pricedWeight / stockWeight >= 0.5;
  const avgRatio = reprice ? stocks.reduce((s, r) => s + r.pct * (ratio.get(tickerFor.get(r) ?? '') ?? 0), 0) / pricedWeight : 1;
  if (reprice) pricedOn = to!;
  const nowWeight = (r: Row) => (reprice ? r.pct * (ratio.get(tickerFor.get(r) ?? '') ?? avgRatio) : r.pct);
  const nowTotal = rows.reduce((s, r) => s + nowWeight(r), 0);
  const share = (r: Row) => (nowWeight(r) / nowTotal) * 100;

  // One row per company: share classes and several bond lines of one issuer are filed under one name.
  const groups = new Map<string, FundHolding & { lines: Array<{ t: string | null; w: number }> }>();
  for (const r of rows) {
    const kind = kindOf(r);
    const g = groups.get(r.name) ?? { name: r.name, tickers: [], weight: 0, filedWeight: 0, kind: kind === 'stocks' ? 'stock' as const : kind === 'other' || kind === 'notes' ? 'other' as const : 'bond' as const, country: r.country, sector: null, lines: [] };
    const t = tickerFor.get(r) ?? null;
    g.weight += share(r);
    g.filedWeight += (r.pct / total) * 100;
    g.lines.push({ t, w: share(r) });
    if (t && !g.sector) g.sector = sectorOf.get(t) ?? null;
    groups.set(r.name, g);
  }
  const all = [...groups.values()].map(({ lines, ...g }) => ({ ...g, tickers: [...new Set(lines.sort((x, y) => y.w - x.w).map((l) => l.t).filter((t): t is string => !!t))] }))
    .sort((a, b) => b.weight - a.weight);
  const kept = all.slice(0, HOLDINGS_KEPT);

  const sum = (pairs: Array<[string | null, number]>) => {
    const m = new Map<string, number>();
    for (const [k, w] of pairs) if (k) m.set(k, (m.get(k) ?? 0) + w);
    return [...m.entries()].map(([k, w]) => ({ k, w })).sort((a, b) => b.w - a.w);
  };
  const stockNow = stocks.reduce((s, r) => s + share(r), 0);
  const round = (v: number) => Math.round(v * 100) / 100;
  const mix = sum(rows.map((r) => [kindOf(r), share(r)]));
  const stocksShare = mix.find((m) => m.k === 'stocks')?.w ?? 0;
  const sectorCoverage = stockWeight ? (stocks.filter((r) => sectorOf.has(tickerFor.get(r) ?? '')).reduce((s, r) => s + r.pct, 0) / stockWeight) * 100 : 0;

  return {
    ticker,
    fundName: src.fundName ?? ticker,
    source: src.source,
    asOf,
    filed: src.filed,
    pricedOn,
    netAssets: src.netAssets,
    allClasses: src.allClasses,
    fee: src.fee,
    kind: stocksShare >= 80 ? 'stocks' : stocksShare <= 20 ? 'bonds' : 'mixed',
    count: all.length,
    holdings: kept.map((h) => ({ ...h, weight: round(h.weight), filedWeight: round(h.filedWeight) })),
    rest: { weight: round(all.slice(HOLDINGS_KEPT).reduce((s, h) => s + h.weight, 0)), count: Math.max(all.length - HOLDINGS_KEPT, 0) },
    // A split of 6% of a world fund (VXUS) would read as the whole: none rather than a wrong one.
    sectors: stockNow > 0 && sectorCoverage >= 80 ? sum(stocks.map((r) => [sectorOf.get(tickerFor.get(r) ?? '') ?? null, share(r)])).map(({ k, w }) => ({ name: k, weight: round((w / stockNow) * 100) })) : [],
    countries: stockNow > 0 ? sum(stocks.map((r) => [r.country, share(r)])).map(({ k, w }) => ({ code: k, weight: round((w / stockNow) * 100) })) : [],
    mix: mix.map(({ k, w }) => ({ kind: k, weight: round(w) })),
    coverage: {
      ticker: stockWeight ? round((stocks.filter((r) => tickerFor.has(r)).reduce((s, r) => s + r.pct, 0) / stockWeight) * 100) : 0,
      sector: round(sectorCoverage),
    },
    weights: Object.fromEntries(all.filter((h) => h.kind === 'stock' && h.tickers.length).map((h) => [companyKey(h.tickers), Math.round(h.weight * 1e4) / 1e4])),
  };
}

/** Cached 12 hours: the filing changes quarterly, the repricing daily. A failed build serves the last good copy. */
async function loadFund(rawTicker: string): Promise<FundFull | null> {
  const ticker = rawTicker.toUpperCase();
  if (!/^[A-Z0-9.\-]{1,12}$/.test(ticker)) return null;
  const key = cacheKey(ticker);
  const cached = await getCached<FundFull | { none: true }>(key);
  if (cached) return 'none' in cached ? null : cached;
  return coalesce(key, async () => {
    try {
      const inside = await build(ticker);
      await setCached(key, ticker, 'etf_inside', inside ?? { none: true }, TTL_SECONDS);
      return inside;
    } catch (err) {
      console.error('[etf-inside] build failed', ticker, err);
      const stale = await getCachedStale<FundFull | { none: true }>(key);
      return stale && !('none' in stale) ? stale : null;
    }
  });
}

/**
 * The fund's holdings, fee and size, or null when SEC has none for it (a unit
 * or grantor trust, a stock, a typo). Without the full weights: those stay on the server.
 */
export async function getFundInside(ticker: string): Promise<FundInside | null> {
  const full = await loadFund(ticker);
  if (!full) return null;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- dropped from what the browser gets
  const { weights, ...inside } = full;
  return inside;
}

/** A fund set beside this one: its fee and size, and how much of the two is the same companies. */
export interface FundPair {
  ticker: string;
  fee: number | null;
  count: number;
  kind: FundInside['kind'];
  /** % of the money in both that sits in the same companies in the same amounts (the sum of the smaller weight of each). null for bond funds. */
  overlap: number | null;
}

/** Each of `others` beside `ticker`, from every company each fund holds, not only the biggest. Funds SEC has nothing for are left out. */
export async function compareFunds(ticker: string, others: string[]): Promise<FundPair[]> {
  const [self, ...rest] = await Promise.all([ticker, ...others].map((t) => loadFund(t).catch(() => null)));
  const hasStocks = (f: FundFull) => f.kind !== 'bonds' && Object.keys(f.weights).length > 0;
  return rest.flatMap((f) => {
    if (!f) return [];
    const overlap = self && hasStocks(self) && hasStocks(f)
      ? Object.entries(f.weights).reduce((s, [k, w]) => s + Math.min(w, self.weights[k] ?? 0), 0)
      : null;
    return [{ ticker: f.ticker, fee: f.fee, count: f.count, kind: f.kind, overlap: overlap == null ? null : Math.round(overlap * 10) / 10 }];
  });
}
