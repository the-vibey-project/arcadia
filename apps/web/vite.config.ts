import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig } from 'vite';
import vinext from 'vinext';
import { cloudflare } from '@cloudflare/vite-plugin';
import { staticAssetsAdapter } from '@vinext/cloudflare/cache/static-assets-adapter';
import { assertPrerendered } from './lib/prerender-check';
import { assertGuarded, assertSeo, type SeoGuard } from './lib/seo-check';
import { NOT_FOUND_PAGE_PATH, SITE_ROUTES_PATH, siteRoutes } from './lib/missing-page';

/** arcadia.config.ts as `npm run content` checked and resolved it (scripts/build-content.ts). */
function checkedSite(): { storage: { privateFiles: 'worker' | 'r2' } } {
  try {
    return JSON.parse(readFileSync(join(import.meta.dirname, '.content/site.json'), 'utf8')) as {
      storage: { privateFiles: 'worker' | 'r2' };
    };
  } catch {
    throw new Error('apps/web/.content/site.json is missing: run `npm run content` first');
  }
}

// vinext prerenders every page into dist/server/prerendered-routes, then the static-assets
// adapter copies each one into dist/client/_vinext/static-cache, where the Worker serves
// it from ASSETS. The originals are left beside the Worker, and Wrangler's default module
// rules attach every .html there as a text module: each page would be uploaded twice, and
// every free lesson's text would count against the Worker's 3 MiB limit. Once copied, the
// Worker never reads them, so they are removed here, inside the same `vite build` that
// `vinext-cloudflare deploy` runs before it uploads.
function pagesInAssetsOnly() {
  const adapter = staticAssetsAdapter();
  return {
    ...adapter,
    output: {
      finalizePrerenderOutput(dirs: { root: string; clientOutDir: string; serverDir?: string }) {
        const serverDir = dirs.serverDir ?? join(dirs.root, 'dist', 'server');
        // Fails the build (and so every deploy) when any page could not be prerendered.
        const manifest = JSON.parse(
          readFileSync(join(serverDir, 'vinext-prerender.json'), 'utf8'),
        ) as unknown;
        assertPrerendered(manifest);
        // Fails the build when a page lost its title, description, or canonical or noindex.
        const routesDir = join(serverDir, 'prerendered-routes');
        const pages = readdirSync(routesDir, { recursive: true, withFileTypes: true })
          .filter((e) => e.isFile() && e.name.endsWith('.html'))
          .map((e) => {
            const file = join(e.parentPath, e.name);
            return {
              route: `/${relative(routesDir, file).replace(/(^|\/)?index\.html$|\.html$/, '')}`,
              html: readFileSync(file, 'utf8'),
            };
          });
        assertSeo(pages);
        // And the spec's built-site checks: what must stay private does. The content build
        // writes the list beside the catalog (scripts/build-content.ts).
        assertGuarded(
          pages,
          JSON.parse(readFileSync(join(dirs.root, '.content/seo-guard.json'), 'utf8')) as SeoGuard,
        );
        adapter.output.finalizePrerenderOutput(dirs);
        // What the Worker needs to answer a missing page without rendering it (lib/missing-page.ts):
        // every address the site serves, and the prerendered not-found page itself.
        const vinextDir = join(dirs.clientOutDir, '_vinext');
        mkdirSync(vinextDir, { recursive: true });
        const { routes } = manifest as { routes: { route: string; status: string }[] };
        const routeList = siteRoutes({
          pages: pages.map((p) => p.route),
          dynamicRoutes: routes.filter((r) => r.status !== 'rendered').map((r) => r.route),
          publicEntries: readdirSync(dirs.clientOutDir, { withFileTypes: true }).map((e) => ({
            name: e.name,
            dir: e.isDirectory(),
          })),
        });
        writeFileSync(join(dirs.clientOutDir, SITE_ROUTES_PATH), JSON.stringify(routeList));
        copyFileSync(join(routesDir, '404.html'), join(dirs.clientOutDir, NOT_FOUND_PAGE_PATH));
        rmSync(routesDir, { recursive: true, force: true });
      },
    },
  };
}

export default defineConfig({
  // Which site this build is for, fixed at compile time: `vinext-cloudflare deploy --env preview`
  // sets CLOUDFLARE_ENV for the whole build. Cloudflare bindings (env.SITE_ENV) do not exist
  // while pages prerender, and reading them there turns every page dynamic.
  define: {
    __PREVIEW_BUILD__: JSON.stringify(process.env.CLOUDFLARE_ENV === 'preview'),
    // Where private files are read from (lib/private-files.ts): `worker` bundles them, `r2`
    // leaves them in the bucket. From arcadia.config.ts, as `npm run content` checked it.
    __PRIVATE_FILES__: JSON.stringify(checkedSite().storage.privateFiles),
    // Production only: a preview build never counts visits, whatever its environment holds.
    __WEB_ANALYTICS_TOKEN__: JSON.stringify(
      process.env.CLOUDFLARE_ENV === 'preview' ? '' : (process.env.WEB_ANALYTICS_TOKEN ?? ''),
    ),
  },
  plugins: [
    vinext({
      cache: { cdn: pagesInAssetsOnly() },
      prerender: { routes: '*' },
    }),
    cloudflare({
      viteEnvironment: {
        name: 'rsc',
        childEnvironments: ['ssr'],
      },
    }),
  ],
});
