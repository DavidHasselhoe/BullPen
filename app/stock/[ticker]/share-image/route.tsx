import { ImageResponse } from 'next/og';
import { loadOgFont } from '@/lib/render/og-fonts';
import { getDisplayNames } from '@/lib/market-data/display-names';
import { getLastPrices } from '@/lib/market-data/last-price-cache';
import { readHealthRow } from '@/lib/stock/glance-extras';
import { SITE_HOST } from '@/lib/site';

export const runtime = 'nodejs';

const TICKER_RE = /^[A-Z0-9.\-]{1,15}$/;

/**
 * GET /stock/<ticker>/share-image: the card a link to a stock page unfurls
 * into (lib/stock/share-image.ts). Name, last price, day move and Health
 * Score.
 *
 * Cache and database reads only (the shared last-price cache, screener_stats),
 * never TwelveData or the model: social crawlers fetch this for any link
 * anyone pastes, so it must cost nothing. A missing price or score is left
 * off the card, never filled in. CDN-cached for 30 minutes, like the page.
 */
export async function GET(_request: Request, context: { params: Promise<{ ticker: string }> }): Promise<Response> {
  const ticker = (await context.params).ticker.toUpperCase();
  if (!TICKER_RE.test(ticker)) return new Response('Not found', { status: 404 });

  const [names, prices, health, monoFont, sansFont] = await Promise.all([
    getDisplayNames([ticker]).catch(() => new Map<string, string>()),
    getLastPrices([ticker]).catch(() => new Map()),
    readHealthRow(ticker),
    loadOgFont('Geist Mono', 600),
    loadOgFont('Geist', 700),
  ]);
  const name = names.get(ticker);
  // Unknown to the catalogue and the screener: no card rather than a card about nothing.
  if (!name && !health) return new Response('Not found', { status: 404 });

  const seed = prices.get(ticker);
  const pct = seed?.changePercent ?? null;
  // DESIGN.md: emerald and red mean gain and loss, and nothing else on the card.
  const moveColor = pct == null ? '#a1a1a1' : pct >= 0 ? '#34d399' : '#f87171';
  const bg = '#070b09';
  const fg = '#fafafa';
  const muted = '#a1a1a1';
  const usd = (v: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(v);

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 80px', backgroundColor: bg, color: fg, fontFamily: 'Geist Mono' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, position: 'absolute', top: 48, left: 56 }}>
          <div style={{ display: 'flex', width: 10, height: 10, borderRadius: 5, backgroundColor: '#34d399' }} />
          <div style={{ display: 'flex', fontSize: 20, letterSpacing: 4, color: muted }}>BULLPEN</div>
        </div>

        <div style={{ display: 'flex', fontSize: 30, color: muted }}>{ticker}</div>
        <div style={{ display: 'flex', fontFamily: 'Geist', fontSize: name && name.length > 22 ? 64 : 84, fontWeight: 700, letterSpacing: -2, lineHeight: 1.05, maxWidth: 1040 }}>
          {name ?? ticker}
        </div>

        {seed && (
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 24, marginTop: 28 }}>
            <div style={{ display: 'flex', fontSize: 52 }}>{usd(seed.price)}</div>
            {pct != null && (
              <div style={{ display: 'flex', fontSize: 40, color: moveColor }}>{`${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`}</div>
            )}
          </div>
        )}

        {health?.health_score != null && (
          <div style={{ display: 'flex', fontSize: 30, color: muted, marginTop: 20 }}>
            {`Health Score ${health.health_score}/100${health.health_score_grade ? `, grade ${health.health_score_grade}` : ''}`}
          </div>
        )}

        <div style={{ display: 'flex', position: 'absolute', bottom: 44, left: 56, fontSize: 20, color: muted }}>
          {`${SITE_HOST}/stock/${ticker}`}
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      fonts: [
        { name: 'Geist Mono', data: monoFont, weight: 600, style: 'normal' },
        { name: 'Geist', data: sansFont, weight: 700, style: 'normal' },
      ],
      headers: { 'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=86400' },
    },
  );
}
