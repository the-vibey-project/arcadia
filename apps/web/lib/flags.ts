// Feature flags, fixed when the site is built: pages are prerendered, so a flag read at
// request time could disagree with the page a learner already has. Each comes from a build
// environment variable through `define` in vite.config.ts; in a deploy, from the GitHub
// variable of the same name. Anything but the exact value "on" leaves a flag off.

/** The Founding Member lifetime pass: its pricing card, its checkout and its legal lines. */
export const FOUNDING_MEMBER = __FOUNDING_MEMBER__;

/** The Cloudflare Web Analytics token (lib/web-analytics.ts); empty means no beacon. */
export const WEB_ANALYTICS_TOKEN = __WEB_ANALYTICS_TOKEN__;
