// A build gate: every page must prerender. vinext reports a page it cannot prerender as an
// error in its summary but still finishes the build, and the Worker then renders that page on
// every request, against the free plan's 10 ms of CPU. On 2026-12-11 one bad import turned all
// 538 pages dynamic and the build still exited 0. vite.config.ts runs this on vinext's route
// index (dist/server/vinext-prerender.json) as soon as prerendering ends, in every build,
// deploys included.

interface IndexedRoute {
  readonly route: string;
  readonly status: string;
  readonly error?: string;
}

const SHOWN = 10;

function routesOf(index: unknown): readonly IndexedRoute[] {
  const routes = (index as { routes?: unknown } | null)?.routes;
  if (!Array.isArray(routes)) throw new Error('[prerender check] cannot read the prerender index');
  return routes as IndexedRoute[];
}

export function assertPrerendered(index: unknown): void {
  const routes = routesOf(index);
  const failed = routes.filter((r) => r.status === 'error');
  if (failed.length > 0) {
    const lines = failed.slice(0, SHOWN).map((r) => `  ${r.route}: ${r.error ?? 'unknown error'}`);
    if (failed.length > SHOWN) lines.push(`  …and ${String(failed.length - SHOWN)} more`);
    const pages = failed.length === 1 ? '1 page' : `${String(failed.length)} pages`;
    throw new Error(
      `[prerender check] ${pages} could not be prerendered and would run on every request:\n${lines.join('\n')}`,
    );
  }
  if (!routes.some((r) => r.status === 'rendered')) {
    throw new Error('[prerender check] no page was prerendered');
  }
}
