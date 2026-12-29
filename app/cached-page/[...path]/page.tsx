/**
 * Public content pages for signed-out English visitors, served from Vercel's
 * CDN. The same arrangement as app/cached-stock: middleware.ts rewrites the
 * paths in ROUTES here for a GET with no session cookie, no query string and an
 * English locale, and redirects any direct request back.
 *
 * Why: the root layout reads headers() and cookies(), so every page renders per
 * request. In production on 2026-11-30 the glossary, compare, politician, fund,
 * index and sector pages all answered `private, no-store` and a CDN MISS on
 * every hit, crawlers included: a full render and its database reads each
 * time. Their data changes daily at most, so one render per hour serves them.
 *
 * force-static empties headers() and cookies(), which is exactly a signed-out
 * English request: pages fall back to 'en' and no session. It also hides the
 * path from the root layout, so the namespaces namespacesForPath would preload
 * are bundled here.
 *
 * Not here: the economy pages (a release must show within minutes, not an
 * hour) and the Academy (its layout wraps pages in UI this route would skip).
 */

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NamespaceBundle } from '@/components/i18n/NamespaceBundle';
import { namespacesForPath } from '@/lib/i18n/namespaces';
import { NEW_LOOK_DEFAULT } from '@/lib/look';
import ComparePairNextLayout from '@/app/tools/compare/[pair]/next/layout';

export const dynamic = 'force-static';
export const revalidate = 3600;

/** Empty: every page renders on its first visit, then from the CDN. */
export function generateStaticParams() {
  return [];
}

type PageModule = {
  default: (props: { params: Promise<Record<string, string>> }) => React.ReactNode | Promise<React.ReactNode>;
  generateMetadata?: (props: { params: Promise<Record<string, string>> }) => Promise<Metadata>;
  metadata?: Metadata;
};

/**
 * The paths served here. middleware.ts rewrites the same set (its contentPage
 * regex): change both together. `next`: a page with its own remade route; the
 * others get the new look from CSS alone.
 */
const ROUTES: Array<{ re: RegExp; load: () => Promise<unknown>; params: (m: RegExpMatchArray) => Record<string, string>; next?: { load: () => Promise<unknown>; Layout: typeof ComparePairNextLayout } }> = [
  { re: /^\/stocks$/, load: () => import('@/app/stocks/page'), params: () => ({}) },
  { re: /^\/stocks\/([^/]+)$/, load: () => import('@/app/stocks/[sector]/page'), params: (m) => ({ sector: m[1] }) },
  { re: /^\/glossary$/, load: () => import('@/app/glossary/page'), params: () => ({}) },
  { re: /^\/glossary\/([^/]+)$/, load: () => import('@/app/glossary/[term]/page'), params: (m) => ({ term: m[1] }) },
  { re: /^\/tools\/compare\/([^/]+)$/, load: () => import('@/app/tools/compare/[pair]/page'), params: (m) => ({ pair: m[1] }), next: { load: () => import('@/app/tools/compare/[pair]/next/page'), Layout: ComparePairNextLayout } },
  { re: /^\/discover\/politicians$/, load: () => import('@/app/discover/politicians/page'), params: () => ({}) },
  { re: /^\/discover\/politicians\/([^/]+)$/, load: () => import('@/app/discover/politicians/[slug]/page'), params: (m) => ({ slug: m[1] }) },
  { re: /^\/discover\/institutions$/, load: () => import('@/app/discover/institutions/page'), params: () => ({}) },
  { re: /^\/discover\/institutions\/([^/]+)$/, load: () => import('@/app/discover/institutions/[fund-slug]/page'), params: (m) => ({ 'fund-slug': m[1] }) },
  { re: /^\/2026$/, load: () => import('@/app/2026/page'), params: () => ({}) },
  { re: /^\/2026\/([^/]+)$/, load: () => import('@/app/2026/[picks]/page'), params: (m) => ({ picks: m[1] }) },
  { re: /^\/discover\/indexes\/([^/]+)$/, load: () => import('@/app/discover/indexes/[id]/page'), params: (m) => ({ id: m[1] }) },
];

type Props = { params: Promise<{ path: string[] }> };

async function resolve(props: Props) {
  const path = `/${(await props.params).path.map(decodeURIComponent).join('/')}`;
  for (const r of ROUTES) {
    const m = path.match(r.re);
    const next = NEW_LOOK_DEFAULT ? r.next : undefined;
    if (m) return { path: next ? `${path}/next` : path, mod: (await (next ?? r).load()) as PageModule, Layout: next?.Layout, params: Promise.resolve(r.params(m)) };
  }
  return null;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const hit = await resolve(props);
  if (!hit) return {};
  return hit.mod.generateMetadata ? hit.mod.generateMetadata({ params: hit.params }) : (hit.mod.metadata ?? {});
}

export default async function CachedPage(props: Props) {
  const hit = await resolve(props);
  if (!hit) notFound();
  const Page = hit.mod.default;
  const page = <Page params={hit.params} />;
  const bundles = await Promise.all(
    namespacesForPath(hit.path).map(async (ns) => ({ ns, resources: ((await import(`@/lib/i18n/locales/en/${ns}.json`)) as { default: Record<string, unknown> }).default })),
  );
  return bundles.reduceRight<React.ReactNode>(
    (children, b) => <NamespaceBundle key={b.ns} locale="en" ns={b.ns} resources={b.resources}>{children}</NamespaceBundle>,
    hit.Layout ? <hit.Layout>{page}</hit.Layout> : page,
  );
}
