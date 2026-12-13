// One-tap "add to" links for a podcast feed, kept apart from lib/podcast.ts so the account card's
// browser code does not carry the token signer.

/** Apple Podcasts opens podcast:// URLs; Overcast takes the feed through its x-callback-url. */
export function appLinks(url: string): { apple: string; overcast: string } {
  return {
    apple: url.replace(/^https?:\/\//, 'podcast://'),
    overcast: `overcast://x-callback-url/add?url=${encodeURIComponent(url)}`,
  };
}
