// Missing pages answered without rendering (ADR 0001, "CPU per route"): vinext rendered the
// not-found page on every request, 38-55 ms of CPU against the free plan's 10 ms, and bots
// probing for missing addresses paid it every time. Every page here is prerendered except the
// dynamic routes, so the build can list everything the site serves (`siteRoutes`), and the
// Worker answers anything outside that list with the prerendered not-found page. Whatever vinext
// treats specially (client navigation, addresses it normalises, other methods) still goes to it,
// and so does everything when a build file cannot be read.

/** Where the build leaves the route list and the not-found page among the Worker's assets. */
export const SITE_ROUTES_PATH = '/_vinext/site-routes.json';
export const NOT_FOUND_PAGE_PATH = '/_vinext/not-found.html';

export interface SiteRoutes {
  /** Prerendered pages, static routes and the files at the top of the assets. */
  readonly exact: readonly string[];
  /** Folders of assets and dynamic routes, each ending in `/`. */
  readonly prefixes: readonly string[];
}

/** Build side: `dynamicRoutes` are vinext's patterns it did not prerender (`/verify/:id`). */
export function siteRoutes(input: {
  readonly pages: readonly string[];
  readonly dynamicRoutes: readonly string[];
  readonly publicEntries: readonly { readonly name: string; readonly dir: boolean }[];
}): SiteRoutes {
  const exact = new Set(input.pages);
  const prefixes = new Set<string>();
  for (const route of input.dynamicRoutes) {
    const cut = route.indexOf('/:');
    if (cut === -1) exact.add(route);
    else prefixes.add(`${route.slice(0, cut)}/`);
  }
  for (const entry of input.publicEntries) {
    if (entry.dir) prefixes.add(`/${entry.name}/`);
    else exact.add(`/${entry.name}`);
  }
  return { exact: [...exact].sort(), prefixes: [...prefixes].sort() };
}

export interface RouteIndex {
  readonly exact: ReadonlySet<string>;
  readonly prefixes: readonly string[];
}

export const routeIndex = (routes: SiteRoutes): RouteIndex => ({
  exact: new Set(routes.exact),
  prefixes: routes.prefixes,
});

/** Plain characters, no empty segment, no trailing slash: an address vinext would not rewrite. */
const PLAIN_CHARS = /^[A-Za-z0-9._~/-]+$/;
const isPlainPath = (path: string) =>
  path.length > 1 && !path.endsWith('/') && !path.includes('//') && PLAIN_CHARS.test(path);

export function isMissingPage(request: Request, index: RouteIndex): boolean {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  if (request.headers.get('RSC') === '1') return false;
  const { pathname } = new URL(request.url);
  if (!isPlainPath(pathname) || index.exact.has(pathname)) return false;
  return !index.prefixes.some((prefix) => pathname.startsWith(prefix));
}

/** The Worker's `ASSETS` binding, as far as this needs it. */
export interface Assets {
  fetch(input: string): Promise<Response>;
}

const ASSET_ORIGIN = 'https://assets.invalid';

/**
 * Answers a missing page from the assets, or returns null to leave the request to vinext. The
 * route list is read once per Worker instance; a failure to read it leaves everything to vinext.
 */
export function missingPages(assets: Assets): (request: Request) => Promise<Response | null> {
  let index: Promise<RouteIndex | null> | undefined;
  const load = () =>
    (index ??= assets
      .fetch(`${ASSET_ORIGIN}${SITE_ROUTES_PATH}`)
      .then(async (r) => (r.ok ? routeIndex(await r.json<SiteRoutes>()) : null))
      .catch(() => null));

  return async (request) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') return null;
    const known = await load();
    if (!known || !isMissingPage(request, known)) return null;
    const page = await assets.fetch(`${ASSET_ORIGIN}${NOT_FOUND_PAGE_PATH}`).catch(() => null);
    if (!page?.ok) return null;
    const head = request.method === 'HEAD';
    if (head) await page.body?.cancel();
    return new Response(head ? null : page.body, {
      status: 404,
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store' },
    });
  };
}
