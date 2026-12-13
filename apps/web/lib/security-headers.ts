// Headers on every response the Worker sends, pages and API alike.
// The CSP sets only what cannot break the site: no framing (clickjacking), no <base> or
// plugin tricks. A script-src policy would need per-request nonces for vinext's inline
// hydration scripts plus allowances for Turnstile, R2 audio and Pyodide's WebAssembly; that is
// its own change, to be tried in report-only mode first.
export const SECURITY_HEADERS = {
  'content-security-policy': "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  // Passkeys (publickey-credentials-*) are left allowed.
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'strict-transport-security': 'max-age=31536000',
} as const;

/**
 * The response with every security header it does not already set. Off production (`SITE_ENV`
 * preview or development) every response also asks search engines not to index or follow it, so
 * preview never competes with the real site in search results.
 */
export function withSecurityHeaders(response: Response, siteEnv?: string): Response {
  // A copy: responses from fetch, redirects and the assets binding have immutable headers.
  const out = new Response(response.body, response);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (!out.headers.has(name)) out.headers.set(name, value);
  }
  if (siteEnv !== 'production' && !out.headers.has('x-robots-tag')) {
    out.headers.set('x-robots-tag', 'noindex, nofollow');
  }
  return out;
}
