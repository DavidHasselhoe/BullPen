/**
 * Instagram (Instagram Platform API, "Business Login for Instagram") publishing client.
 *
 * Plain fetch() calls, no SDK — matches lib/discord/post-message.ts's
 * precedent for external-platform publishing rather than adding a new
 * dependency for what's a handful of REST calls.
 *
 * Deliberately uses the Facebook-Page-free auth path (graph.instagram.com +
 * an Instagram-scoped user id from Instagram Login) rather than the older
 * Graph API path that publishes through a linked Facebook Page — this
 * pipeline only ever needs to publish, never ads/Business Manager features,
 * so the lighter path is a strict win. See docs/instagram-setup.md for the
 * one-time OAuth setup and app/api/instagram/oauth/callback/route.ts for the
 * helper that turns an authorization code into these env vars.
 *
 * Carousel publish is a 3-step async flow (Meta's own design, not ours):
 *   1. One "item container" per image (POST .../media, is_carousel_item=true)
 *   2. One "carousel container" referencing all the item containers as children
 *   3. Poll the carousel container until Meta finishes processing it, then
 *      POST .../media_publish with its id to actually go live.
 *
 * Lazy config + isInstagramConfigured() mirrors lib/snaptrade/client.ts's
 * established pattern for optional third-party integrations in this repo.
 * Unlike that client, publishCarousel() does NOT throw when unconfigured —
 * it returns a dry-run result instead, so the rest of the pipeline
 * (generation, rendering, staging, review) is fully testable before real
 * Meta credentials exist.
 */

const GRAPH_API_BASE = 'https://graph.instagram.com/v21.0';

export function isInstagramConfigured(): boolean {
  return !!(process.env.INSTAGRAM_ACCESS_TOKEN && process.env.INSTAGRAM_USER_ID);
}

interface InstagramConfig {
  accessToken: string;
  userId: string;
}

function getConfig(): InstagramConfig {
  const accessToken = process.env.INSTAGRAM_ACCESS_TOKEN;
  const userId = process.env.INSTAGRAM_USER_ID;
  if (!accessToken || !userId) {
    throw new Error(
      'Instagram not configured. Add INSTAGRAM_ACCESS_TOKEN and INSTAGRAM_USER_ID to your environment — see docs/instagram-setup.md.'
    );
  }
  return { accessToken, userId };
}

interface GraphApiError {
  error?: { message?: string; type?: string; code?: number };
}

async function graphPost(path: string, body: Record<string, string>, accessToken: string): Promise<Record<string, unknown>> {
  const res = await fetch(`${GRAPH_API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, access_token: accessToken }),
  });
  const json = (await res.json()) as Record<string, unknown> & GraphApiError;
  if (!res.ok || json.error) {
    throw new Error(`Instagram Graph API error (${path}): ${json.error?.message ?? res.status}`);
  }
  return json;
}

async function graphGet(path: string, accessToken: string): Promise<Record<string, unknown>> {
  const url = `${GRAPH_API_BASE}${path}${path.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(accessToken)}`;
  const res = await fetch(url);
  const json = (await res.json()) as Record<string, unknown> & GraphApiError;
  if (!res.ok || json.error) {
    throw new Error(`Instagram Graph API error (${path}): ${json.error?.message ?? res.status}`);
  }
  return json;
}

/** Read-only Graph call as the configured account (`/me/...`). Throws when unconfigured. */
export async function instagramGet(path: string): Promise<Record<string, unknown>> {
  return graphGet(path, getConfig().accessToken);
}

/** Meta's timestamps end in "+0000", which Date.parse doesn't accept everywhere. */
export function parseMetaTime(ts: string): number {
  return Date.parse(ts.replace(/([+-]\d\d)(\d\d)$/, '$1:$2'));
}

/**
 * How long Meta gets to process one post's media. Was 30s per container, which
 * failed the W49 2026 picks scoreboard on a slide we render in about a second:
 * the wait was Meta's. Every caller runs with maxDuration 300, so this leaves
 * room for the content generation before it and publishWhenAvailable after.
 */
const PROCESSING_MS = 180_000;

/**
 * Meta processes a media container asynchronously after creation. Polls until
 * `deadline` (epoch ms), then throws rather than hanging the caller forever.
 * A deadline, not a duration, so a carousel's slides share one budget.
 */
async function waitForContainerReady(containerId: string, accessToken: string, deadline: number, pollMs = 3000): Promise<void> {
  for (;;) {
    const status = await graphGet(`/${containerId}?fields=status_code`, accessToken);
    if (status.status_code === 'FINISHED') return;
    if (status.status_code === 'ERROR') {
      throw new Error(`Instagram media container ${containerId} failed processing`);
    }
    if (Date.now() > deadline) {
      throw new Error(`Instagram media container ${containerId} did not finish processing in time (still ${status.status_code})`);
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

/**
 * media_publish can still answer "Media ID is not available" for a few
 * seconds after the container reports FINISHED (Meta's error 9007 / 2207027,
 * "not ready for publishing, please wait"). That one try is what failed the
 * W45 2026 picks scoreboard. Retrying is safe: a creation_id can be published
 * only once, so a retry never posts twice. Waits 5s, 10s, 20s, then gives up.
 */
async function publishWhenAvailable(userId: string, containerId: string, accessToken: string): Promise<Record<string, unknown>> {
  for (const waitMs of [5_000, 10_000, 20_000, 0]) {
    try {
      return await graphPost(`/${userId}/media_publish`, { creation_id: containerId }, accessToken);
    } catch (err) {
      const notReady = err instanceof Error && /media id is not available|not ready for publishing/i.test(err.message);
      if (!notReady || waitMs === 0) throw err;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
  throw new Error('unreachable');
}

export interface PublishCarouselParams {
  /** Publicly fetchable image URLs, in carousel display order. */
  imageUrls: string[];
  /** Parallel to imageUrls — alt text per slide (Meta's accessibility +
   *  content-understanding field, see altTextForSlide in render/slides.tsx).
   *  Optional per-entry since not every content type supplies it yet. */
  altTexts?: (string | undefined)[];
  caption: string;
}

export interface PublishCarouselResult {
  dryRun: boolean;
  mediaId?: string;
  permalink?: string;
}

export async function publishCarousel(params: PublishCarouselParams): Promise<PublishCarouselResult> {
  if (!isInstagramConfigured()) {
    return { dryRun: true };
  }
  const { accessToken, userId } = getConfig();

  const childIds: string[] = [];
  for (let i = 0; i < params.imageUrls.length; i++) {
    const altText = params.altTexts?.[i];
    const body = {
      image_url: params.imageUrls[i],
      is_carousel_item: 'true',
      ...(altText ? { alt_text: altText } : {}),
    };
    const item = await graphPost(`/${userId}/media`, body, accessToken);
    childIds.push(item.id as string);
  }

  // Meta downloads each slide in the background. Creating the carousel before
  // every child is FINISHED fails with "Only photo or video can be accepted as
  // media type", which is what stopped the W42 2026 calendar post: its 24-logo
  // list slide renders slowly cold, where the 3-7 company weeks never noticed.
  const deadline = Date.now() + PROCESSING_MS;
  for (let i = 0; i < childIds.length; i++) {
    try {
      await waitForContainerReady(childIds[i], accessToken, deadline);
    } catch (err) {
      throw new Error(`Slide ${i + 1} (${params.imageUrls[i]}): ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const carousel = await graphPost(
    `/${userId}/media`,
    { media_type: 'CAROUSEL', children: childIds.join(','), caption: params.caption },
    accessToken
  );
  const containerId = carousel.id as string;

  await waitForContainerReady(containerId, accessToken, deadline);

  const published = await publishWhenAvailable(userId, containerId, accessToken);
  const mediaId = published.id as string;

  const permalinkRes = await graphGet(`/${mediaId}?fields=permalink`, accessToken);
  const permalink = permalinkRes.permalink as string | undefined;

  return { dryRun: false, mediaId, permalink };
}

export interface PublishReelParams {
  /** Public MP4 URL; Meta fetches it itself. */
  videoUrl: string;
  caption: string;
  /** Which frame becomes the cover, in ms. */
  thumbOffsetMs?: number;
}

/**
 * One container (media_type REELS) → wait for Meta to fetch and transcode the
 * video → media_publish. Video takes longer than images, so the wait is up to
 * 3 minutes, polled every 10s; publish-by-id's 300s maxDuration covers it.
 */
export async function publishReel(params: PublishReelParams): Promise<PublishCarouselResult> {
  if (!isInstagramConfigured()) return { dryRun: true };
  const { accessToken, userId } = getConfig();

  const container = await graphPost(
    `/${userId}/media`,
    {
      media_type: 'REELS',
      video_url: params.videoUrl,
      caption: params.caption,
      share_to_feed: 'true',
      ...(params.thumbOffsetMs != null ? { thumb_offset: String(params.thumbOffsetMs) } : {}),
    },
    accessToken
  );
  const containerId = container.id as string;
  await waitForContainerReady(containerId, accessToken, Date.now() + PROCESSING_MS, 10_000);

  const published = await publishWhenAvailable(userId, containerId, accessToken);
  const mediaId = published.id as string;
  const permalinkRes = await graphGet(`/${mediaId}?fields=permalink`, accessToken);
  return { dryRun: false, mediaId, permalink: permalinkRes.permalink as string | undefined };
}

/**
 * The newest Reel on the account published at or after `sinceIso`, if any:
 * how the fallback publish tells that David already posted a handed-off Reel
 * by hand (with a trending sound, which the API can't attach).
 * ponytail: any Reel after the handoff counts as that one; match on the
 * caption if two Reels are ever handed off within the same window.
 */
export async function findReelPostedSince(sinceIso: string): Promise<{ mediaId: string; permalink: string | null } | null> {
  if (!isInstagramConfigured()) return null;
  const { accessToken, userId } = getConfig();
  const res = await graphGet(`/${userId}/media?fields=id,media_product_type,timestamp,permalink&limit=10`, accessToken);
  // A minute of slack for the gap between this machine's clock and Meta's.
  const since = Date.parse(sinceIso) - 60_000;
  const items = (res.data ?? []) as { id: string; media_product_type?: string; timestamp?: string; permalink?: string }[];
  const hit = items.find((m) => m.media_product_type === 'REELS' && m.timestamp && parseMetaTime(m.timestamp) >= since);
  return hit ? { mediaId: hit.id, permalink: hit.permalink ?? null } : null;
}
