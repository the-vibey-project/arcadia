import { describe, expect, it } from 'vitest';
import { SECURITY_HEADERS, withSecurityHeaders } from '../lib/security-headers';

describe('withSecurityHeaders', () => {
  it('adds every header to a page, keeping its status, body and own headers', async () => {
    const page = new Response('<p>hi</p>', {
      status: 404,
      headers: { 'content-type': 'text/html', 'cache-control': 'no-store' },
    });
    const out = withSecurityHeaders(page);
    expect(out.status).toBe(404);
    expect(await out.text()).toBe('<p>hi</p>');
    expect(out.headers.get('cache-control')).toBe('no-store');
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      expect(out.headers.get(name)).toBe(value);
    }
  });

  it('works on responses whose headers are immutable, such as redirects', () => {
    const out = withSecurityHeaders(Response.redirect('https://example.com/pricing', 303));
    expect(out.status).toBe(303);
    expect(out.headers.get('location')).toBe('https://example.com/pricing');
    expect(out.headers.get('x-frame-options')).toBe('DENY');
  });

  it('leaves a header the route set itself alone', () => {
    const own = new Response(null, { headers: { 'referrer-policy': 'no-referrer' } });
    expect(withSecurityHeaders(own).headers.get('referrer-policy')).toBe('no-referrer');
  });

  it('never blocks the site’s own scripts, Turnstile, R2 audio or Pyodide', () => {
    const csp = SECURITY_HEADERS['content-security-policy'];
    expect(csp).not.toMatch(/default-src|script-src|connect-src|media-src/);
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it('asks search engines to skip every site but production', () => {
    const page = () => new Response('<p>hi</p>');
    expect(withSecurityHeaders(page(), 'preview').headers.get('x-robots-tag')).toBe(
      'noindex, nofollow',
    );
    expect(withSecurityHeaders(page(), 'development').headers.get('x-robots-tag')).toBe(
      'noindex, nofollow',
    );
    expect(withSecurityHeaders(page(), undefined).headers.get('x-robots-tag')).toBe(
      'noindex, nofollow',
    );
    expect(withSecurityHeaders(page(), 'production').headers.get('x-robots-tag')).toBeNull();
  });

  it('keeps a route’s own robots header, as the podcast feeds set', () => {
    const feed = new Response('<rss/>', { headers: { 'x-robots-tag': 'noindex' } });
    expect(withSecurityHeaders(feed, 'production').headers.get('x-robots-tag')).toBe('noindex');
  });
});
