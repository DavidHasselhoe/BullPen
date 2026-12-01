'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import { commodityIcon } from '@/lib/assets/asset-type';
import { withLogoVersion } from '@/lib/logos/logo-version';

export interface CompanyLogoProps {
  name: string;
  ticker: string;
  logoUrl?: string | null;
  size?: number;
  className?: string;
  /**
   * Defaults to 'lazy' so nothing existing changes. Surfaces that render many
   * logos at once above the fold (the market calendar's tile grids) pass
   * 'eager': combined with a direct storage `logoUrl` — no /api/logo redirect
   * chain — that is what makes a grid appear in one wave instead of filling in
   * tile by tile as the browser gets round to each deferred request.
   */
  loading?: 'lazy' | 'eager';
  /** Empty alt where the name is already printed beside the logo, or screen readers say it twice. */
  decorative?: boolean;
}

function getInitialsColor(ticker: string): string {
  let hash = 0;
  for (let i = 0; i < ticker.length; i++) {
    hash = ticker.charCodeAt(i) + ((hash << 5) - hash);
  }
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue}, 35%, 45%)`;
}

export function CompanyLogo({ name, ticker, logoUrl, size = 40, className, loading = 'lazy', decorative = false }: CompanyLogoProps) {
  const [imageError, setImageError] = useState(false);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setImageError(false); }, [ticker]);

  const handleImageError = useCallback(() => setImageError(true), []);
  // The src that has finished loading. Until the current one has, a neutral
  // letter fills the box: a lazy logo left an empty gap in screener and
  // Discover rows on phones. Keyed on src, so a new ticker starts unloaded.
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  // An image already in the browser cache can finish before hydration attaches onLoad.
  const imgRef = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth > 0) setLoadedSrc(img.getAttribute('src'));
  }, []);

  // Logo resolution cascade:
  //  1. Caller passed `logoUrl` explicitly → use it directly (instant).
  //  2. No URL → fall back to the self-healing `/api/logo/[ticker]` proxy
  //     which 302-redirects to the resolved CDN URL and caches the result.
  //  3. On image error (proxy 404'd or upstream broke) → initials.
  //
  // We use a plain <img> instead of next/image because the optimizer struggles
  // to follow redirects to dynamically-resolved upstream image hosts and 400s
  // even when the destination is whitelisted in remotePatterns. These logos
  // are tiny (22–40px) so the optimization gain isn't worth the breakage.
  // Spot commodities (gold, oil) have no company logo anywhere, so their
  // bundled icons are resolved here, ahead of the proxy, for every surface.
  const resolvedUrl =
    logoUrl ?? (ticker ? commodityIcon(ticker) ?? `/api/logo/${encodeURIComponent(ticker)}` : null);
  const effectiveUrl = resolvedUrl ? withLogoVersion(resolvedUrl) : null;
  const showFallback = !effectiveUrl || imageError;
  const loaded = !!effectiveUrl && loadedSrc === effectiveUrl;

  const displayText = ticker.toUpperCase();
  const initialsColor = useMemo(() => getInitialsColor(ticker), [ticker]);
  const fontSize = useMemo(() => {
    const base = size * 0.38;
    if (displayText.length > 4) return base * (4 / displayText.length);
    if (displayText.length === 4) return base * 0.9;
    return base;
  }, [size, displayText.length]);

  return (
    <div
      className={cn(
        'flex items-center justify-center shrink-0 relative rounded-full overflow-hidden',
        className
      )}
      style={{ width: size, height: size, minWidth: size, minHeight: size }}
    >
      {!showFallback && !loaded && (
        <div aria-hidden className="absolute inset-0 flex items-center justify-center bg-muted font-semibold text-muted-foreground" style={{ fontSize: size * 0.42 }}>
          {(name || ticker).charAt(0).toUpperCase()}
        </div>
      )}

      {effectiveUrl && !imageError && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imgRef}
          src={effectiveUrl}
          alt={decorative ? '' : `${name} logo`}
          width={size}
          height={size}
          loading={loading}
          decoding="async"
          fetchPriority={loading === 'eager' ? 'high' : undefined}
          className={cn('relative h-full w-full object-cover object-center transition-opacity duration-150', !loaded && 'opacity-0')}
          onLoad={() => setLoadedSrc(effectiveUrl)}
          onError={handleImageError}
        />
      )}

      {showFallback && (
        <div
          aria-hidden={decorative || undefined}
          className="flex items-center justify-center w-full h-full absolute inset-0 font-semibold text-white"
          style={{ backgroundColor: initialsColor, fontSize }}
        >
          {displayText}
        </div>
      )}
    </div>
  );
}
