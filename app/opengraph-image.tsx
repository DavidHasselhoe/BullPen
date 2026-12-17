import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { loadOgFont } from '@/lib/render/og-fonts';

export const runtime = 'nodejs';
export const alt = 'BullPen: investing, explained for you.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/**
 * Site-wide fallback social-share card. Next.js serves this for any page
 * that doesn't define its own opengraph-image (everything except
 * /share/[id], which has a per-share card at app/api/og/share/[id]/route.tsx).
 *
 * Built to be read as a chat preview, where Discord and WhatsApp show it
 * roughly 400px wide: at a third of its size the title is still ~40px. So
 * one big title, one short line, the mark, and nothing small that matters.
 *
 * Paper look from DESIGN.md (hex of the oklch tokens, since Satori wants
 * plain colors): ivory page, green-black ink, Newsreader on the whole title,
 * Signal Emerald only as the brand accent rule.
 */
export default async function OpengraphImage() {
  const bg = '#f9f5ee';     // paper-bg
  const ink = '#0e1c14';    // paper-ink
  const body = '#3b463d';   // paper-body
  const muted = '#60655c';  // paper-muted
  const accent = '#1f8959'; // paper-gain (mark step)

  const [displayFont, sansFont, sansBold, logo] = await Promise.all([
    loadOgFont('Newsreader', 500),
    loadOgFont('Geist', 400),
    loadOgFont('Geist', 700),
    readFile(join(process.cwd(), 'public', 'BullPenLogo.png')),
  ]);
  const logoSrc = `data:image/png;base64,${logo.toString('base64')}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%', height: '100%', display: 'flex', position: 'relative',
          backgroundColor: bg, color: ink, fontFamily: 'Geist',
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- Satori renders plain <img>, not next/image */}
        <img
          alt=""
          src={logoSrc}
          width={520}
          height={520}
          style={{ position: 'absolute', right: -20, bottom: -30 }}
        />

        <div style={{ display: 'flex', flexDirection: 'column', padding: '60px 0 0 80px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ display: 'flex', width: 14, height: 14, borderRadius: 7, backgroundColor: accent }} />
            <div style={{ display: 'flex', fontSize: 34, fontWeight: 700, letterSpacing: -0.5 }}>BullPen</div>
          </div>

          {/* Whole title in the display face, upright: DESIGN.md's Whole-Title Rule. */}
          <div
            style={{
              display: 'flex', flexDirection: 'column', marginTop: 40,
              fontFamily: 'Newsreader', fontSize: 124, fontWeight: 500,
              lineHeight: 0.98, letterSpacing: -3,
            }}
          >
            <div style={{ display: 'flex' }}>Investing,</div>
            <div style={{ display: 'flex' }}>explained</div>
            <div style={{ display: 'flex' }}>for you.</div>
          </div>

          <div style={{ display: 'flex', fontSize: 30, color: body, marginTop: 30 }}>
            Every stock in plain English.
          </div>
        </div>

        <div style={{ display: 'flex', position: 'absolute', right: 64, top: 74, fontSize: 24, color: muted }}>
          bullpeninvest.com
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: 'Newsreader', data: displayFont, weight: 500, style: 'normal' },
        { name: 'Geist', data: sansFont, weight: 400, style: 'normal' },
        { name: 'Geist', data: sansBold, weight: 700, style: 'normal' },
      ],
    }
  );
}
