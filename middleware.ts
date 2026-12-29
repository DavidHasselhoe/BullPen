// Next.js Middleware
// Runs on page requests (locale, Supabase session refresh, attribution cookies)
// and on API requests that carry an Origin header (the CSRF check). Security
// headers are in next.config.ts.

import { NextResponse } from 'next/server';
import type { NextFetchEvent, NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { isSupportedLanguage, isValidLocale } from './lib/i18n/language-names';
import { LOOK_COOKIE, NEW_LOOK_DEFAULT, isNewLook } from './lib/look';

const LOCALE_COOKIE = 'bp_lang';
const LOCALE_HEADER = 'x-bp-locale';
const PATHNAME_HEADER = 'x-bp-pathname';
const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year
/** Pages remade in Paper and Night: each is built beside the old one as <page>/next and served at <page> in the preview. */
const REMADE_PAGES = ['/', '/holdings', '/dashboard', '/stock/[ticker]', '/watchlist', '/discover', '/etf/[ticker]', '/tools', '/tools/screener', '/tools/compare', '/tools/compare/[pair]', '/tools/calendar', '/tools/heatmap', '/tools/deep-dive', '/tools/deep-dive/[ticker]', '/tools/portfolio-builder', '/tools/economy', '/tools/economy/[kind]', '/tools/buy-here', '/tools/dividend', '/tools/alerts', '/tools/ai-chat', '/tools/market-mood', '/asset/[slug]', '/academy', '/academy/[course]', '/academy/[course]/[lesson]', '/academy/leaderboard', '/upgrade'];
const isRemade = (path: string) =>
  REMADE_PAGES.some((p) => p === path
    || (p === '/stock/[ticker]' && /^\/stock\/[A-Za-z0-9.\-]{1,15}$/.test(path))
    || (p === '/etf/[ticker]' && /^\/etf\/[A-Za-z0-9.\-]{1,15}$/.test(path))
    || (p === '/asset/[slug]' && /^\/asset\/[A-Za-z0-9.\-]{1,20}$/.test(path))
    || (p === '/tools/deep-dive/[ticker]' && /^\/tools\/deep-dive\/(?!next$)[A-Za-z0-9.\-]{1,15}$/.test(path))
    || (p === '/tools/economy/[kind]' && /^\/tools\/economy\/(?!next$)[a-z-]{1,30}$/.test(path))
    || (p === '/tools/compare/[pair]' && /^\/tools\/compare\/(?!next$)[^/]{1,60}$/.test(path))
    // A course page; leaderboard and the remake's own address are not courses.
    || (p === '/academy/[course]' && /^\/academy\/(?!leaderboard$|next$)[a-z0-9-]{1,60}$/.test(path))
    // A lesson, or the course's final quiz (/quiz).
    || (p === '/academy/[course]/[lesson]' && /^\/academy\/(?!leaderboard\/)[a-z0-9-]{1,60}\/(?!next$)[a-z0-9-]{1,80}$/.test(path)));

// `${userId}:${utcDay}` already stamped by this instance, so a signed-in
// visitor costs one touch_active_day() call per instance per day, not one
// per page load. ponytail: per-instance memory, so a cold start re-stamps
// (harmless: the insert ignores duplicates). Cleared each day to stay small.
const stampedToday = new Set<string>();
let stampedDay = '';

/**
 * Resolves the request's locale without a DB round-trip: the `bp_lang`
 * cookie (written from `users.settings.language`, the canonical source, on
 * every settings save and on post-auth reconciliation — see
 * components/i18n/LanguageProvider.tsx) if present, else a same-request
 * Accept-Language guess, else 'en'. Supabase is never queried here — that
 * would add a DB call to every single request just to render `<html lang>`.
 */
function resolveLocale(request: NextRequest): string {
  // isValidLocale (not isSupportedLanguage) so the dev-only 'qa' pseudo-locale
  // cookie works for the un-extracted-string sweep (see lib/i18n/language-names.ts) —
  // real users only ever have a SUPPORTED_LANGUAGES value here since that's
  // all the Settings dropdown can write.
  const cookieLocale = request.cookies.get(LOCALE_COOKIE)?.value;
  if (cookieLocale && isValidLocale(cookieLocale)) return cookieLocale;

  const acceptLanguage = request.headers.get('accept-language');
  if (acceptLanguage) {
    const primary = acceptLanguage.split(',')[0]?.split('-')[0]?.trim().toLowerCase();
    if (primary && isSupportedLanguage(primary)) return primary;
  }

  return 'en';
}

export async function middleware(request: NextRequest, event: NextFetchEvent) {
  // API routes authenticate themselves per-request (getSessionForApiRoute →
  // cookie-based getSession(), no network call) and don't rely on middleware
  // to refresh the session cookie. Skipping the network round-trip to
  // Supabase's auth server here removes ~50-150ms of TTFB from every single
  // API call. Pages/Server Components still get the refresh below, since they
  // read the session from the cookie without re-verifying it themselves.
  const isApiRoute = request.nextUrl.pathname.startsWith('/api/');

  // Locale resolution (pages only — API routes have no <html lang> to serve
  // and don't need the header). Forwarded via a request header so
  // app/layout.tsx can read it with headers() without re-parsing cookies.
  let locale: string | null = null;
  let requestHadLocaleCookie = true;
  if (!isApiRoute) {
    requestHadLocaleCookie = request.cookies.has(LOCALE_COOKIE);
    locale = resolveLocale(request);
  }

  const requestHeaders = new Headers(request.headers);
  if (locale) {
    requestHeaders.set(LOCALE_HEADER, locale);
    // Next.js Server Components have no direct access to the request path;
    // app/layout.tsx (a Server Component) needs it to preload the right
    // namespace via namespacesForPath() — see lib/i18n/server.ts.
    requestHeaders.set(PATHNAME_HEADER, request.nextUrl.pathname);
  }

  // No Supabase auth cookie (logged-out visitors, crawlers): nothing to refresh.
  const hasSession = request.cookies.getAll().some((c) => c.name.startsWith('sb-'));

  // The CDN-cached stock page is an internal rewrite target only; a direct
  // URL would be a second copy of every stock page for crawlers to find.
  const cachedStock = request.nextUrl.pathname.match(/^\/cached-stock\/([^/]+(?:\/[^/]+)?)$/);
  if (cachedStock) {
    return NextResponse.redirect(new URL(`/stock/${cachedStock[1]}`, request.url), 308);
  }
  // Same for the CDN-cached content pages (app/cached-page).
  if (request.nextUrl.pathname.startsWith('/cached-page/')) {
    return NextResponse.redirect(new URL(request.nextUrl.pathname.slice('/cached-page'.length), request.url), 308);
  }

  // The Paper and Night preview (DESIGN.md section 8). /next/<path> turns it on
  // and lands on <path>, /next/off/<path> turns it off, and a remade page's own
  // address (/holdings/next) turns it on and lands on the page. app/layout.tsx
  // reads the cookie. The rule and the switch itself are in lib/look.ts.
  const path = request.nextUrl.pathname;
  const remade = path.endsWith('/next') && isRemade(path.slice(0, -5)) ? path.slice(0, -5) : undefined;
  const lookEntry = remade ? ['', remade] : path.match(/^\/next(\/.*)?$/);
  if (lookEntry && !isApiRoute) {
    const off = /^\/off(\/|$)/.test(lookEntry[1] ?? '');
    let target = new URL((off ? lookEntry[1]!.slice(4) : lookEntry[1]) || '/', request.url);
    // /next//evil.com would otherwise leave the site.
    if (target.origin !== request.nextUrl.origin) target = new URL('/', request.url);
    target.search = request.nextUrl.search;
    const redirect = NextResponse.redirect(target, 307);
    // 'old' only means something once the new look is the default; before that,
    // a saved 'old' would keep that visitor back at the switch.
    if (off && !NEW_LOOK_DEFAULT) redirect.cookies.delete(LOOK_COOKIE);
    else redirect.cookies.set(LOOK_COOKIE, off ? 'old' : 'next', { maxAge: 60 * 60 * 24 * 365, httpOnly: true, sameSite: 'lax', path: '/' });
    return redirect;
  }
  const lookNext = isNewLook(request.cookies.get(LOOK_COOKIE)?.value);

  // Signed-out English visitors (crawlers, first visits) get the stock page and
  // its subpages from the CDN instead of a fresh render: see app/cached-stock.
  // Signed-in or non-English requests keep the per-request page.
  const stockPage = request.nextUrl.pathname.match(/^\/stock\/([A-Za-z0-9.\-]{1,15})(\/(?:dividends|congress-trades|fund-holders))?$/);
  // The CDN copy is in the default look, so a visitor on the other one renders fresh.
  const serveCached = request.method === 'GET' && !hasSession && locale === 'en' && lookNext === NEW_LOOK_DEFAULT;

  // The public content pages, the same way: see app/cached-page, whose ROUTES
  // list these paths. Only without a query string: the cached copy cannot read one.
  const contentPage = !request.nextUrl.search && /^\/(?:stocks(?:\/[^/]+)?|glossary(?:\/[^/]+)?|tools\/compare\/[^/]+|discover\/(?:politicians|institutions)(?:\/[^/]+)?|discover\/indexes\/[^/]+|2026(?:\/[^/]+)?)$/.test(request.nextUrl.pathname);

  const response = stockPage && serveCached
    ? // Upper-cased so /stock/aapl and /stock/AAPL share one cache entry.
      NextResponse.rewrite(new URL(`/cached-stock/${stockPage[1].toUpperCase()}${stockPage[2] ?? ''}${request.nextUrl.search}`, request.url), {
        request: { headers: requestHeaders },
      })
    : contentPage && serveCached
    ? NextResponse.rewrite(new URL(`/cached-page${request.nextUrl.pathname}`, request.url), {
        request: { headers: requestHeaders },
      })
    : lookNext && isRemade(path)
    ? (() => {
        // The remade page preloads its own namespaces (lib/i18n/namespaces.ts), not the old page's.
        const page = `${path === '/' ? '' : path}/next`;
        if (locale) requestHeaders.set(PATHNAME_HEADER, page);
        return NextResponse.rewrite(new URL(`${page}${request.nextUrl.search}`, request.url), {
          request: { headers: requestHeaders },
        });
      })()
    : NextResponse.next({
        request: { headers: requestHeaders },
      });

  // First request with no saved preference: seed the cookie so subsequent
  // requests (and the client-side i18next instance) agree with what the
  // server just rendered, instead of re-guessing from Accept-Language every
  // time. Once Settings saves a real preference this is overwritten from
  // users.settings.language — see components/i18n/LanguageProvider.tsx.
  if (locale && !requestHadLocaleCookie) {
    response.cookies.set(LOCALE_COOKIE, locale, {
      maxAge: LOCALE_COOKIE_MAX_AGE,
      httpOnly: false, // read by client-side i18next init — see lib/i18n/config.ts
      sameSite: 'lax',
      path: '/',
    });
  }

  // CSRF defense-in-depth: the Supabase session cookie is SameSite=Lax
  // (required so the browser client can read it — see @supabase/ssr's
  // DEFAULT_COOKIE_OPTIONS), which already blocks the classic cross-site
  // form-post/fetch CSRF case, but nothing else backstops it. Browsers set
  // Origin on every same-origin AND cross-origin POST/PUT/PATCH/DELETE, so a
  // mismatch here is either a forged cross-site request or a non-browser
  // caller spoofing the header — legitimate non-browser callers (Stripe
  // webhooks, GitHub Actions crons) don't send an Origin header at all, so
  // this only blocks requests that DO send one and it doesn't match.
  const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
  // The one-click unsubscribe target is POSTed by mail providers (RFC 8058),
  // some with their own Origin; it carries a signed token, not a cookie, so
  // there is no session to forge.
  const ONE_CLICK_UNSUBSCRIBE = new Set(['/api/email/unsubscribe', '/api/subscribe/unsubscribe']);
  if (isApiRoute && MUTATING_METHODS.has(request.method) && !ONE_CLICK_UNSUBSCRIBE.has(request.nextUrl.pathname)) {
    const origin = request.headers.get('origin');
    if (origin && origin !== request.nextUrl.origin) {
      return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
    }
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!isApiRoute && hasSession && supabaseUrl && supabaseAnonKey) {
    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    });
    // Refresh the session (an expired token is refreshed inside, which rewrites
    // the cookies) so Server Actions and Server Components see it. getClaims
    // verifies the JWT locally against the project's cached ES256 key, where
    // getUser() was a round trip to Supabase Auth on every signed-in page view.
    // A token without an asymmetric key falls back to getUser() on its own.
    const { data } = await supabase.auth.getClaims();
    const userId = data?.claims.sub;

    // Return-visit tracking (user_active_days, migration 182): server-side,
    // so it counts every account whether or not it accepted analytics cookies.
    // Runs after the response; a failure only loses that day's stamp.
    if (userId) {
      const day = new Date().toISOString().slice(0, 10);
      if (day !== stampedDay) { stampedToday.clear(); stampedDay = day; }
      const key = `${userId}:${day}`;
      if (!stampedToday.has(key)) {
        stampedToday.add(key);
        event.waitUntil(Promise.resolve(supabase.rpc('touch_active_day')).then(
          ({ error }) => { if (error) stampedToday.delete(key); },
          () => { stampedToday.delete(key); },
        ));
      }
    }
  }

  // Attribution: first-touch cookie for the shareable-card growth loop.
  // Only set if absent, so a user who visits several shared links before
  // signing up gets credited to whichever one they saw first.
  const shareMatch = request.nextUrl.pathname.match(/^\/share\/([A-Za-z0-9_-]{6,12})$/);
  if (shareMatch && !request.cookies.has('bp_ref')) {
    response.cookies.set('bp_ref', shareMatch[1], {
      maxAge: 60 * 60 * 24 * 30,
      httpOnly: false, // read by client-side signUp()/callback code — see lib/auth/share-attribution.ts
      sameSite: 'lax',
      path: '/',
    });
  }

  // Personal invite links (/invite/<code>) set their first-touch bp_inv cookie
  // from the page itself (InviteLanding), which only renders for a code that
  // belongs to an account. Set here, any 10 hex characters claimed the cookie
  // for 30 days, so a mistyped link blocked the real one opened later.

  return response;
}

export const config = {
  matcher: [
    // Pages: everything except API routes and static files.
    '/((?!api/|_next/static|_next/image|favicon.ico|sw\\.js|manifest\\.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)).*)',
    // API: only requests with an Origin header, which is all the CSRF check
    // needs. Browsers send Origin on every POST/PUT/PATCH/DELETE but not on
    // the app's own same-origin GETs, so the GET calls behind each page view
    // (quotes, sparklines, the notification count) skip middleware.
    { source: '/api/:path*', has: [{ type: 'header', key: 'origin' }] },
  ],
};
