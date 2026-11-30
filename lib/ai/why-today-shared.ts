/** Client-safe half of lib/ai/why-today.ts (that one holds the Anthropic client). */

/** Home explains only moves at least this large (percent). Smaller ones are
 *  usually noise, and each explanation is a paid web search. */
export const WHY_TODAY_MIN_MOVE = 2;

/** One ticker's answer from /api/ai/why-today/inline. */
export type InlineWhy =
  | { status: 'ready'; text: string; changePct: number }
  | { status: 'pending' }
  | { status: 'skipped' };

/**
 * "• one\n• two" → ["one", "two"]; text without bullets stays one item.
 * Drops the prompt's "No company news today." lead-in: the reason that follows
 * says it already. The stored answer keeps it, since the landing card and the
 * free teaser read it as "no catalyst".
 * ponytail: English only; other languages write it in their own words.
 */
export function whyBullets(text: string): string[] {
  text = text.replace(/^\s*no company news today\.\s+(?=\S)/i, '');
  const items = text.split(/\n+/).map((l) => l.replace(/^\s*[•\-*]\s*/, '').trim()).filter(Boolean);
  return items.length > 0 ? items : [text.trim()];
}
