// A build gate beside the prerender check: every prerendered page names a title and a
// description, and either a canonical URL or noindex (SEO spec). A page that loses its metadata
// fails the build, deploys included, instead of quietly dropping out of search.
import { describe, expect, it } from 'vitest';
import { assertGuarded, assertSeo } from '../lib/seo-check';

const title = '<title>T · Arcadia</title>';
const description = '<meta name="description" content="D"/>';
const canonical = '<link rel="canonical" href="https://x/a"/>';
const noindex = '<meta name="robots" content="noindex, follow"/>';

describe('assertSeo', () => {
  it('passes a page with a title, description and canonical', () => {
    expect(() => {
      assertSeo([{ route: '/a', html: title + description + canonical }]);
    }).not.toThrow();
  });

  it('passes a noindex page without a canonical', () => {
    expect(() => {
      assertSeo([{ route: '/account', html: title + description + noindex }]);
    }).not.toThrow();
  });

  it('names every page that lacks one, up to ten', () => {
    const bad = Array.from({ length: 12 }, (_, i) => ({ route: `/p${String(i)}`, html: title }));
    let message = '';
    try {
      assertSeo([{ route: '/a', html: title + description + canonical }, ...bad]);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('12 pages');
    expect(message).toContain('/p0: description, canonical or noindex');
    expect(message).toContain('…and 2 more');
    expect(message).not.toContain('/p11');
  });

  it('counts an empty title or description as missing', () => {
    expect(() => {
      assertSeo([
        { route: '/e', html: '<title></title><meta name="description" content=""/>' + canonical },
      ]);
    }).toThrow('/e: title, description');
  });

  it('names a single page in the singular', () => {
    expect(() => {
      assertSeo([{ route: '/a', html: '' }]);
    }).toThrow(/1 page is missing/);
  });

  it('refuses an empty build', () => {
    expect(() => {
      assertSeo([]);
    }).toThrow(/no page/);
  });
});

describe('assertGuarded', () => {
  const guard = { noindex: ['/locked'], secrets: ["God's grace is not earned"] };
  const page = (route: string, extra = '') => ({ route, html: title + description + extra });

  it('passes when every guarded page is noindex and no secret appears', () => {
    expect(() => {
      assertGuarded([page('/locked', noindex), page('/free', canonical)], guard);
    }).not.toThrow();
  });

  it('names a guarded page that lost its noindex', () => {
    expect(() => {
      assertGuarded([page('/locked', canonical)], guard);
    }).toThrow('/locked: must be noindex');
  });

  it('names a guarded page that was not prerendered, so a wrong path cannot pass unseen', () => {
    expect(() => {
      assertGuarded([page('/free', canonical)], guard);
    }).toThrow('/locked: not prerendered');
  });

  it('names a page that carries a locked summary, HTML-escaped or not', () => {
    const leaked = '<meta name="description" content="God&#x27;s grace is not earned, ever."/>';
    expect(() => {
      assertGuarded([page('/locked', noindex), page('/free', leaked)], guard);
    }).toThrow('/free: carries premium text');
  });
});
