import { ImageResponse } from 'next/og';
import { NextRequest, NextResponse } from 'next/server';
import { loadOgFont } from '@/lib/render/og-fonts';
import { getLogoManifest, logoUrlFromManifest } from '@/lib/logos/logo-manifest';
import { withLogoVersion } from '@/lib/logos/logo-version';
import { downloadAndValidateLogo } from '@/lib/logos/resolve-logo';
import { checkRateLimit, getClientIdentifier } from '@/lib/security/rate-limiter';
import { getYearStory } from '@/lib/year/year-data';
import { parsePicks, YEAR_BASE, YEAR_OPEN, type YearCompany, type YearStory } from '@/lib/year/year-story';

export const runtime = 'nodejs';

const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

const signed = (pct: number) => `${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(1)}%`;

/** Inlined, so one logo that will not load costs a letter and not the picture. Satori draws only these two formats. */
async function loadLogos(companies: YearCompany[]): Promise<Map<string, string>> {
  const manifest = await getLogoManifest().catch(() => null);
  const out = new Map<string, string>();
  if (!manifest) return out;
  await Promise.all(companies.map(async ({ ticker }) => {
    const url = logoUrlFromManifest(manifest, ticker);
    const logo = url && (await downloadAndValidateLogo(withLogoVersion(url)));
    if (logo && /^image\/(png|jpeg)$/.test(logo.mimeType)) out.set(ticker, `data:${logo.mimeType};base64,${logo.buffer.toString('base64')}`);
  }));
  return out;
}

/** The story-sized picture: the best one on its slide's color, the others under it. */
function Tall({ story, logos }: { story: YearStory & { end: string }; logos: Map<string, string> }) {
  const [top, ...rest] = story.companies;
  const logo = (c: YearCompany, size: number) => logos.has(c.ticker)
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- drawn by Satori, not a browser
    ? <img src={logos.get(c.ticker)} width={size} height={size} style={{ borderRadius: size }} />
    : <div style={{ display: 'flex', width: size, height: size, borderRadius: size, alignItems: 'center', justifyContent: 'center', backgroundColor: '#262626', color: '#fafafa', fontWeight: 700, fontSize: size * 0.42 }}>{c.name.charAt(0)}</div>;
  const oneLine = { display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const;
  return (
    // 200px above and below stays clear of the story app's own buttons. emerald-400 / red-400, as on the slides.
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', padding: '200px 80px', backgroundColor: top.pct >= 0 ? '#00d492' : '#ff6467', color: '#0a0a0a', fontFamily: 'Geist' }}>
      <div style={{ display: 'flex', fontSize: 68, fontWeight: 700, letterSpacing: -2 }}>2026 in stocks</div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%' }}>
        {logo(top, 260)}
        {rest.length > 0 && <div style={{ display: 'flex', marginTop: 44, fontSize: 46 }}>{top.pct >= 0 ? 'The best year' : 'Fell the least'}</div>}
        <div style={{ display: 'block', lineClamp: 2, textAlign: 'center', maxWidth: 920, marginTop: rest.length > 0 ? 6 : 44, fontSize: top.name.length > 18 ? 68 : 84, lineHeight: 1.1, fontWeight: 700, letterSpacing: -3 }}>{top.name}</div>
        <div style={{ display: 'flex', fontSize: 210, fontWeight: 700, letterSpacing: -10, lineHeight: 1.1 }}>{signed(top.pct)}</div>
      </div>
      {rest.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', width: '100%', gap: 28, padding: '44px 48px', borderRadius: 48, backgroundColor: '#070b09', color: '#fafafa' }}>
          {rest.map((c) => (
            <div key={c.ticker} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
                {logo(c, 84)}
                <div style={{ ...oneLine, maxWidth: 480, fontSize: 44 }}>{c.name}</div>
              </div>
              <div style={{ display: 'flex', fontWeight: 700, fontSize: 48, color: c.pct >= 0 ? '#34d399' : '#f87171' }}>{signed(c.pct)}</div>
            </div>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, fontSize: 32 }}>
        <div style={{ display: 'flex', fontSize: 44, fontWeight: 700 }}>bullpeninvest.com/2026</div>
        <div style={{ display: 'flex' }}>{`Price change, ${day(YEAR_BASE)} to ${day(story.end)}`}</div>
      </div>
    </div>
  );
}

/**
 * The picture for /2026/<picks>: company names and price changes, nothing about
 * the person. Wide for link previews, ?tall=1 for the one people save and share.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ picks: string }> }): Promise<Response> {
  const limit = await checkRateLimit(`${getClientIdentifier(request)}:og-year`, { windowMs: 60_000, maxRequests: 30 });
  if (!limit.allowed) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });

  const tickers = YEAR_OPEN ? parsePicks((await context.params).picks) : null;
  const story = tickers && (await getYearStory(tickers.join(',')));
  if (!story) return NextResponse.json({ error: 'not_found' }, { status: 404 });

  const tall = request.nextUrl.searchParams.get('tall') === '1';
  const [sans, bold, logos] = await Promise.all([loadOgFont('Geist', 400), loadOgFont('Geist', 700), tall ? loadLogos(story.companies) : null]);

  return new ImageResponse(
    logos ? <Tall story={story} logos={logos} /> : (
      // The app's dark theme, resolved: Satori cannot read CSS variables (see lib/render/share-card.tsx).
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', padding: '52px 72px', backgroundColor: '#070b09', color: '#fafafa', fontFamily: 'Geist' }}>
        <div style={{ display: 'flex', fontSize: 52, fontWeight: 700, letterSpacing: -1 }}>2026 in stocks</div>
        <div style={{ display: 'flex', flex: 1, flexDirection: 'column', justifyContent: 'center', gap: 14 }}>
          {story.companies.map((c) => (
            <div key={c.ticker} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'block', fontSize: 38, maxWidth: 760, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</div>
              <div style={{ display: 'flex', fontWeight: 700, fontSize: 42, color: c.pct >= 0 ? '#34d399' : '#f87171' }}>
                {signed(c.pct)}
              </div>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 22, color: '#a1a1a1' }}>
          <div style={{ display: 'flex' }}>{`Price change, ${day(YEAR_BASE)} to ${day(story.end)}`}</div>
          <div style={{ display: 'flex' }}>bullpeninvest.com/2026</div>
        </div>
      </div>
    ),
    {
      width: tall ? 1080 : 1200,
      height: tall ? 1920 : 630,
      fonts: [
        { name: 'Geist', data: sans, weight: 400, style: 'normal' },
        { name: 'Geist', data: bold, weight: 700, style: 'normal' },
      ],
      headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=86400' },
    },
  );
}
