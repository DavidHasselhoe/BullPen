/**
 * Deletes a closed account's PostHog person, with its events and recordings.
 * The browser identifies people by account UUID (syncIdentity in
 * PostHogProvider.tsx), so that is the distinct id. PostHog removes the events
 * later, in its own off-peak batch.
 *
 * Needs POSTHOG_PERSONAL_API_KEY (scope person:write). The public phc_ key can
 * only send events. Best-effort: never throws, so it can't block a deletion,
 * but every miss is logged with the id so it can be deleted by hand.
 */

/** BullPen's PostHog project, US region. */
const DELETE_URL = 'https://us.posthog.com/api/projects/546897/persons/bulk_delete/';

export async function deletePostHogPerson(userId: string): Promise<boolean> {
  const key = process.env.POSTHOG_PERSONAL_API_KEY;
  try {
    if (!key) throw new Error('POSTHOG_PERSONAL_API_KEY is not set');
    const res = await fetch(DELETE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ distinct_ids: [userId], delete_events: true, delete_recordings: true }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return true;
  } catch (err) {
    console.error(`[deletePostHogPerson] ${userId} not deleted from PostHog:`, err instanceof Error ? err.message : err);
    return false;
  }
}
