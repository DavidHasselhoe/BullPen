import Anthropic from '@anthropic-ai/sdk';

let client: Anthropic | null = null;

/**
 * The one Anthropic client. Built on first use, not at import: a tsx script
 * calls dotenv's config() after its static imports have run, so a client
 * made at module scope would bake in an undefined API key.
 */
export function getAnthropic(): Anthropic {
  return (client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }));
}
