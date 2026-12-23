import { ImageResponse } from 'next/og';
import { NextRequest, NextResponse } from 'next/server';
import { loadOgFont } from '@/lib/render/og-fonts';
import { loadLogos, PersonTall, pictureStock } from '@/lib/render/year-card';
import { checkRateLimit, getClientIdentifier } from '@/lib/security/rate-limiter';
import { getMyYear } from '@/lib/year/my-year';
import { getYearMoves } from '@/lib/year/year-data';
import { YEAR_OPEN } from '@/lib/year/year-story';

export const runtime = 'nodejs';

/** The signed-in person's own picture. Read from their session, so no fact about them is in an address, and never stored by a cache. */
export async function GET(request: NextRequest): Promise<Response> {
  const headers = { 'Cache-Control': 'private, no-store' };
  const limit = await checkRateLimit(`${getClientIdentifier(request)}:og-year`, { windowMs: 60_000, maxRequests: 30 });
  if (!limit.allowed) return NextResponse.json({ error: 'rate_limited' }, { status: 429, headers });

  const [my, year] = YEAR_OPEN ? await Promise.all([getMyYear(), getYearMoves()]) : [null, null];
  if (!my || !year) return NextResponse.json({ error: 'not_found' }, { status: 404, headers });

  const { person } = my.mine;
  const stock = pictureStock(person, my.story, year.moves);
  const [sans, bold, logos] = await Promise.all([loadOgFont('Geist', 400), loadOgFont('Geist', 700), loadLogos([stock])]);
  return new ImageResponse(<PersonTall person={person} stock={stock} end={my.story.end} logos={logos} />, {
    width: 1080,
    height: 1920,
    fonts: [
      { name: 'Geist', data: sans, weight: 400, style: 'normal' },
      { name: 'Geist', data: bold, weight: 700, style: 'normal' },
    ],
    headers,
  });
}
