import { ImageResponse } from 'next/og';
import { NextRequest, NextResponse } from 'next/server';
import { loadOgFont } from '@/lib/render/og-fonts';
import { checkRateLimit, getClientIdentifier } from '@/lib/security/rate-limiter';
import { getYearStory } from '@/lib/year/year-data';
import { parsePicks, YEAR_BASE, YEAR_OPEN } from '@/lib/year/year-story';

export const runtime = 'nodejs';

const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** The picture for /2026/<picks>: company names and price changes, nothing about the person. */
export async function GET(request: NextRequest, context: { params: Promise<{ picks: string }> }): Promise<Response> {
  const limit = await checkRateLimit(`${getClientIdentifier(request)}:og-year`, { windowMs: 60_000, maxRequests: 30 });
  if (!limit.allowed) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });

  const tickers = YEAR_OPEN ? parsePicks((await context.params).picks) : null;
  const story = tickers && (await getYearStory(tickers.join(',')));
  if (!story) return NextResponse.json({ error: 'not_found' }, { status: 404 });

  const [sans, bold] = await Promise.all([loadOgFont('Geist', 400), loadOgFont('Geist', 700)]);

  return new ImageResponse(
    (
      // The app's dark theme, resolved: Satori cannot read CSS variables (see app/api/og/share).
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', padding: '52px 72px', backgroundColor: '#070b09', color: '#fafafa', fontFamily: 'Geist' }}>
        <div style={{ display: 'flex', fontSize: 52, fontWeight: 700, letterSpacing: -1 }}>2026 in stocks</div>
        <div style={{ display: 'flex', flex: 1, flexDirection: 'column', justifyContent: 'center', gap: 14 }}>
          {story.companies.map((c) => (
            <div key={c.ticker} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'block', fontSize: 38, maxWidth: 760, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</div>
              <div style={{ display: 'flex', fontWeight: 700, fontSize: 42, color: c.pct >= 0 ? '#34d399' : '#f87171' }}>
                {`${c.pct >= 0 ? '+' : '−'}${Math.abs(c.pct).toFixed(1)}%`}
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
      width: 1200,
      height: 630,
      fonts: [
        { name: 'Geist', data: sans, weight: 400, style: 'normal' },
        { name: 'Geist', data: bold, weight: 700, style: 'normal' },
      ],
      headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=86400' },
    },
  );
}
