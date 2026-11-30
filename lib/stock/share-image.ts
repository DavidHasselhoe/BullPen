/**
 * A stock page's social card (app/stock/[ticker]/share-image/route.tsx):
 * name, price, day move and Health Score instead of the site-wide card.
 *
 * Named explicitly because the signed-out copy of the page renders from
 * app/cached-stock, outside app/stock/[ticker], so a file-convention
 * opengraph-image there would only reach signed-in readers. A segment's
 * openGraph replaces the root's whole object, so siteName and type are
 * restated; Next still fills og:title and og:description from the page.
 */
export function stockShareMetadata(ticker: string) {
  const t = ticker.toUpperCase();
  return {
    openGraph: {
      siteName: 'BullPen',
      type: 'website' as const,
      images: [{ url: `/stock/${t}/share-image`, width: 1200, height: 630, alt: `${t} on BullPen: price, day move and Health Score` }],
    },
    twitter: { card: 'summary_large_image' as const },
  };
}
