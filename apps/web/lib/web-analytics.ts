// Cloudflare Web Analytics (M6): a cookieless page-view beacon, production only. Its token is
// fixed at build time (WEB_ANALYTICS_TOKEN, a GitHub variable on the production deploy) because
// pages are prerendered; it is public by design, since every page's HTML carries it.
export const BEACON_SRC = 'https://static.cloudflareinsights.com/beacon.min.js';

/** The beacon's data-cf-beacon value, or null where there is no token (no beacon at all). */
export function beaconConfig(token: string): string | null {
  const trimmed = token.trim();
  return trimmed === '' ? null : JSON.stringify({ token: trimmed });
}
