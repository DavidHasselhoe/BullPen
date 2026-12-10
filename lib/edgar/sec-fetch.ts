/**
 * Every request to sec.gov goes through here. SEC's fair-access policy
 * (https://www.sec.gov/os/webmaster-faq#developers) requires a descriptive
 * User-Agent naming the requester: SEC_EDGAR_USER_AGENT should be
 * "<app name> <contact email>". No auth, no API key.
 */
export function secFetch(url: string): Promise<Response> {
  const userAgent = process.env.SEC_EDGAR_USER_AGENT || 'BullPen contact@bullpeninvest.com';
  return fetch(url, { headers: { 'User-Agent': userAgent, Accept: 'application/json, text/html, */*' } });
}
