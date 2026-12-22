import { ImageResponse } from 'next/og';
import { formatCurrency, type CurrencyCode } from '@/lib/currency/currency-conversion';
import { loadOgFont } from '@/lib/render/og-fonts';
import type { PortfolioShare } from '@/lib/shares/get-share';

const WIDTH = 1200;
const HEIGHT = 630;
const CHART_HEIGHT = 150;

function chartPoints(values: number[]): string {
  const min = Math.min(...values);
  const range = Math.max(...values) - min || 1;
  return values
    // 4px of air top and bottom, so the stroke is never cut at the high or the low.
    .map((v, i) => `${((i / (values.length - 1)) * WIDTH).toFixed(1)},${(CHART_HEIGHT - 4 - ((v - min) / range) * (CHART_HEIGHT - 8)).toFixed(1)}`)
    .join(' ');
}

/**
 * The picture for /share/[id], in the same Paper look as app/opengraph-image.tsx
 * (hex of the oklch tokens, since Satori cannot read CSS variables). Chat apps
 * show it about 400px wide, so nothing on it is smaller than 30px.
 */
export async function renderShareCard(
  share: Pick<PortfolioShare, 'username' | 'date' | 'pct' | 'pnl_usd' | 'currency' | 'sparkline' | 'anonymous'>,
): Promise<ImageResponse> {
  const ink = '#0e1c14';    // paper-ink
  const body = '#3b463d';   // paper-body
  const muted = '#60655c';  // paper-muted
  const accent = '#1f8959'; // paper-gain
  const flat = Math.abs(share.pct) < 0.005; // rounds to 0.00%: neither a gain nor a loss
  const positive = share.pct >= 0;
  const text = flat ? ink : positive ? '#0e653f' : '#ba2d1f'; // --gain-text / --loss-text
  const mark = flat ? muted : positive ? accent : '#d64938';     // --gain / --loss

  // share.username is the display handle snapshotted when the share was made:
  // never a live lookup, absent when it was made anonymous, and already
  // carrying its own "@" when it is a username (see /api/shares).
  const handle = !share.anonymous && share.username ? share.username : 'A BullPen investor';
  const dateLabel = new Date(share.date + 'T12:00:00Z').toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  });
  const sign = flat ? '' : positive ? '+' : '−';
  // Percent only, unless the sharer turned on "Include dollar amount".
  const amount = share.pnl_usd == null ? null
    : `${share.pnl_usd >= 0 ? '+' : '−'}${formatCurrency(Math.abs(share.pnl_usd), share.currency as CurrencyCode, { round: true })}`;
  const points = share.sparkline.length > 1 ? chartPoints(share.sparkline) : null;

  const [displayFont, sansFont, sansBold] = await Promise.all([
    loadOgFont('Newsreader', 500),
    loadOgFont('Geist', 400),
    loadOgFont('Geist', 700),
  ]);

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%', height: '100%', display: 'flex', flexDirection: 'column', position: 'relative',
          padding: '52px 72px 0', backgroundColor: '#f9f5ee', color: ink, fontFamily: 'Geist',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ display: 'flex', width: 14, height: 14, borderRadius: 7, backgroundColor: accent }} />
            <div style={{ display: 'flex', fontSize: 34, fontWeight: 700, letterSpacing: -0.5 }}>BullPen</div>
          </div>
          <div style={{ display: 'flex', fontSize: 30, color: muted }}>{dateLabel}</div>
        </div>

        <div style={{ display: 'flex', marginTop: 40, fontSize: 44, color: body }}>
          <div style={{ display: 'block', maxWidth: 750, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{handle}</div>
          <div style={{ display: 'flex', flexShrink: 0, whiteSpace: 'nowrap', marginLeft: 12 }}>{`is ${flat ? 'flat' : positive ? 'up' : 'down'} today`}</div>
        </div>
        {/* The sign has space built in on its left; pull it back to the margin. */}
        <div style={{ display: 'flex', marginTop: 40, marginLeft: flat ? -6 : -14, fontFamily: 'Newsreader', fontSize: 190, fontWeight: 500, lineHeight: 0.8, letterSpacing: -6, color: text }}>
          {`${sign}${Math.abs(share.pct).toFixed(2)}%`}
        </div>
        {amount && <div style={{ display: 'flex', marginTop: 30, fontSize: 48, fontWeight: 700, color: text }}>{amount}</div>}

        {points && (
          <svg
            width={WIDTH} height={CHART_HEIGHT} viewBox={`0 0 ${WIDTH} ${CHART_HEIGHT}`}
            style={{ position: 'absolute', left: 0, bottom: 0 }}
          >
            <polygon points={`0,${CHART_HEIGHT} ${points} ${WIDTH},${CHART_HEIGHT}`} fill={mark} fillOpacity="0.12" />
            <polyline points={points} fill="none" stroke={mark} strokeWidth="5" strokeLinejoin="round" />
          </svg>
        )}
      </div>
    ),
    {
      width: WIDTH,
      height: HEIGHT,
      fonts: [
        { name: 'Newsreader', data: displayFont, weight: 500, style: 'normal' },
        { name: 'Geist', data: sansFont, weight: 400, style: 'normal' },
        { name: 'Geist', data: sansBold, weight: 700, style: 'normal' },
      ],
      headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
    },
  );
}
