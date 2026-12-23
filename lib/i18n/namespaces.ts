/**
 * i18next namespace registry — shared by client config (lib/i18n/config.ts),
 * server locale resolution (lib/i18n/server.ts), and the codemod/extraction
 * tooling in Phase 1. One list so route→namespace mapping can't drift between
 * client and server the way SUPPORTED_LANGUAGES used to (see supported-languages.ts).
 *
 * Namespaces beyond `common`/`settings`/`languages` are added as each area of
 * Phase 1 is converted — declaring one here before its locale files exist is
 * safe (i18next just gets an empty resource) but pointless until then.
 */

export const NAMESPACES = ['common', 'settings', 'languages', 'tools', 'stock', 'holdings', 'user', 'ai', 'discover', 'market', 'auth', 'academy', 'billing', 'watchlist', 'navigation', 'alerts', 'command-palette', 'economy', 'year'] as const;
export type Namespace = (typeof NAMESPACES)[number];

/**
 * Always loaded for every route, regardless of path — small enough that
 * bundling them beats a waterfall on first paint. Everything else lazy-loads
 * per the route→namespace mapping below as Phase 1 adds namespaces.
 *
 * `navigation` is the one exception to "namespaces lazy-load unless mapped
 * to a route prefix": Navigation.tsx/MobileTabBar.tsx render immediately on
 * every authenticated page load (via AuthNavigation, not behind a click like
 * settings/ai/market/auth), so lazy-loading it would reintroduce exactly the
 * flash-of-English Phase 0 was built to kill, just for the header/tab-bar
 * chrome instead of the whole page. Its catalog is small (~40 keys), so the
 * bundle-size cost of bundling it everywhere is negligible.
 */
export const ALWAYS_LOADED: readonly Namespace[] = ['common', 'languages', 'navigation'];

/**
 * Which extra namespace(s) a route's OWN page content needs preloaded on the
 * server, beyond ALWAYS_LOADED — so the page's own copy doesn't wait on a
 * client-side fetch after hydration. Checked as a path-prefix match; extended
 * as each Phase 1 area gets its own namespace (stock, holdings, tools, …).
 *
 * `settings` is deliberately NOT mapped to any path here even though it's the
 * one namespace with real content today: the Settings modal opens from a
 * header button present on every route, behind a user click rather than on
 * initial render. Preloading it on every route would defeat the point of
 * per-namespace code splitting for a namespace nobody may open this visit;
 * i18next-resources-to-backend fetches it lazily the moment the modal's
 * useTranslation('settings') hook first renders, which for a ~4KB file is
 * effectively instant.
 */
export function namespacesForPath(pathname: string): Namespace[] {
  if (pathname.startsWith('/tools/economy')) return pathname.endsWith('/next') ? ['tools', 'economy', 'holdings'] : ['tools', 'economy'];
  // The chat page renders the chat itself on first paint.
  if (pathname.startsWith('/tools/ai-chat')) return pathname.endsWith('/next') ? ['tools', 'ai', 'holdings'] : ['tools', 'ai'];
  // The new tool pages (each served at its own address in the Paper and Night preview) also use the shared remake parts, whose copy lives in 'holdings'.
  if (pathname.startsWith('/tools/') && pathname.endsWith('/next')) return ['tools', 'holdings'];
  if (pathname.startsWith('/tools')) return ['tools'];
  // The new stock, fund and asset pages share Holdings' ledger help buttons.
  if (/^\/(stock|etf|asset)\/[^/]+\/next$/.test(pathname)) return ['stock', 'alerts', 'watchlist', 'holdings'];
  // The header's Alert and Watch buttons render on first paint: without these
  // two the server HTML said "triggerButtonLabel" and "watchlistWatch". The
  // CDN-cached copy (app/cached-stock) bundles the same set by hand.
  if (pathname.startsWith('/stock') || pathname.startsWith('/asset') || pathname.startsWith('/etf')) return ['stock', 'alerts', 'watchlist'];
  if (pathname.startsWith('/holdings')) return ['holdings', 'billing']; // billing: the signed-out preview's badge
  // /notifications: the Following chip renders Feed rows, whose copy lives in 'user'.
  if (pathname.startsWith('/users') || pathname.startsWith('/notifications')) return ['user'];
  // Theme drill-down reuses the screener table, whose column labels live in
  // 'tools' (screener-columns.tsx) — checked before the general /discover
  // match below so it gets both, not just 'discover'.
  if (pathname.startsWith('/discover/ideas') || pathname.startsWith('/discover/indexes')) return ['discover', 'tools'];
  // Home's "From who you follow" renders Feed rows, whose copy lives in 'user'.
  // The new Home's headline and ledger are the Holdings page's own parts.
  if (pathname === '/dashboard/next') return ['discover', 'user', 'year', 'holdings'];
  if (pathname.startsWith('/dashboard')) return ['discover', 'user', 'year'];
  if (pathname.startsWith('/2026')) return ['year'];
  // Discover's header shows the command palette's search placeholder on first
  // paint (DiscoverHeader); without it the server HTML said "searchPlaceholder".
  if (pathname === '/discover') return ['discover', 'command-palette'];
  // The new Discover (served at /discover in the Paper and Night preview) also uses the shared remake parts, whose copy lives in 'holdings'.
  if (pathname === '/discover/next') return ['discover', 'command-palette', 'holdings'];
  // Bull's Weekly Pick lives in Discover's catalog: the same card renders there.
  if (pathname.startsWith('/discover') || pathname.startsWith('/picks')) return ['discover'];
  // The new Academy (served at /academy in the Paper and Night preview) also uses the shared remake parts, whose copy lives in 'holdings'.
  if (pathname === '/academy/next' || /^\/academy(\/[^/]+){1,2}\/next$/.test(pathname)) return ['academy', 'holdings'];
  if (pathname.startsWith('/academy')) return ['academy'];
  // /get-started/trial shows the TrialTimeline, whose copy lives in billing.
  if (pathname.startsWith('/upgrade') || pathname.startsWith('/pricing') || pathname.startsWith('/get-started/trial')) return ['billing'];
  if (pathname.startsWith('/watchlist')) return pathname.endsWith('/next') ? ['watchlist', 'billing', 'holdings'] : ['watchlist', 'billing'];
  // The invite landing renders its copy on the server, from 'auth'. /login
  // and /register (incl. the in-page forgot-password view) render 'auth' on
  // first paint, so without it the server emits raw keys and hydration fails.
  if (pathname.startsWith('/invite') || pathname.startsWith('/login') || pathname.startsWith('/register')) return ['auth'];
  return [];
}
