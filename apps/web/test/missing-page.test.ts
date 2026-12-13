// A missing page used to cost 38-55 ms of CPU on every request, because vinext rendered the
// not-found page each time (ADR 0001). The Worker now answers it from the prerendered copy when
// the address cannot be anything the site serves, and leaves every other request to vinext.
import { describe, expect, it } from 'vitest';
import {
  NOT_FOUND_PAGE_PATH,
  SITE_ROUTES_PATH,
  isMissingPage,
  missingPages,
  routeIndex,
  siteRoutes,
} from '../lib/missing-page';

const routes = siteRoutes({
  pages: ['/', '/pricing', '/courses/own', '/404'],
  dynamicRoutes: ['/api/health', '/verify/:id', '/api/auth/:all+'],
  publicEntries: [
    { name: 'robots.txt', dir: false },
    { name: 'og', dir: true },
    { name: '_vinext', dir: true },
  ],
});
const index = routeIndex(routes);
const get = (path: string, init: RequestInit = {}) =>
  new Request(`https://learn.example${path}`, init);

describe('siteRoutes', () => {
  it('lists every page, static route and top-level file, and a prefix per folder or parameter', () => {
    expect(routes).toEqual({
      exact: ['/', '/404', '/api/health', '/courses/own', '/pricing', '/robots.txt'],
      prefixes: ['/_vinext/', '/api/auth/', '/og/', '/verify/'],
    });
  });
});

describe('isMissingPage', () => {
  it('knows an address no page, route or file answers', () => {
    for (const path of ['/no-such-page', '/courses/own/nope', '/wp-login.php', '/favicon.ico']) {
      expect(isMissingPage(get(path), index), path).toBe(true);
    }
    expect(isMissingPage(get('/gone', { method: 'HEAD' }), index)).toBe(true);
  });

  it('leaves pages, files, folders and dynamic routes to vinext', () => {
    for (const path of ['/pricing', '/robots.txt', '/og/own.png', '/verify/abc', '/api/auth/x']) {
      expect(isMissingPage(get(path), index), path).toBe(false);
    }
  });

  it('leaves anything vinext normalises or treats differently to vinext', () => {
    expect(isMissingPage(get('/'), index)).toBe(false);
    expect(isMissingPage(get('/pricing/'), index)).toBe(false);
    expect(isMissingPage(get('/caf%C3%A9'), index)).toBe(false);
    expect(isMissingPage(get('//pricing'), index)).toBe(false);
    expect(isMissingPage(get('/gone', { method: 'POST' }), index)).toBe(false);
    expect(isMissingPage(get('/gone', { headers: { RSC: '1' } }), index)).toBe(false);
  });
});

describe('missingPages', () => {
  const page = '<!DOCTYPE html><title>Not found</title>';
  const assets = (files: Record<string, string>) => {
    const asked: string[] = [];
    return {
      asked,
      fetch: (input: string) => {
        const path = new URL(input).pathname;
        asked.push(path);
        const body = files[path];
        return Promise.resolve(new Response(body ?? null, { status: body ? 200 : 404 }));
      },
    };
  };
  const site = { [SITE_ROUTES_PATH]: JSON.stringify(routes), [NOT_FOUND_PAGE_PATH]: page };

  it('answers a missing page with the prerendered copy, as a 404 nobody caches', async () => {
    const answer = await missingPages(assets(site))(get('/no-such-page'));
    expect(answer?.status).toBe(404);
    expect(answer?.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(answer?.headers.get('cache-control')).toBe('private, no-store');
    expect(await answer?.text()).toBe(page);
  });

  it('sends no body to a HEAD request', async () => {
    const answer = await missingPages(assets(site))(get('/gone', { method: 'HEAD' }));
    expect(answer?.status).toBe(404);
    expect(answer?.body).toBeNull();
  });

  it('reads the route list once per instance, and only for a request that could be missing', async () => {
    const files = assets(site);
    const answer = missingPages(files);
    await answer(get('/gone', { method: 'POST' }));
    expect(files.asked).toEqual([]);
    expect(await answer(get('/pricing'))).toBeNull();
    await answer(get('/one'));
    await answer(get('/two'));
    expect(files.asked.filter((p) => p === SITE_ROUTES_PATH)).toHaveLength(1);
  });

  it('leaves everything to vinext when a build file is missing or unreadable', async () => {
    expect(await missingPages(assets({}))(get('/gone'))).toBeNull();
    const noPage = { [SITE_ROUTES_PATH]: JSON.stringify(routes) };
    expect(await missingPages(assets(noPage))(get('/gone'))).toBeNull();
    const broken = { fetch: () => Promise.reject(new Error('offline')) };
    expect(await missingPages(broken)(get('/gone'))).toBeNull();
  });
});
