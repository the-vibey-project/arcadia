// A build gate beside the prerender check (lib/prerender-check.ts): every prerendered page names
// a title and a description, and either its canonical URL or noindex (docs/superpowers/specs/
// 2026-12-12-seo-leo-design.md). vite.config.ts runs it on dist/server/prerendered-routes before
// those files are removed, in every build, deploys included, so a page that loses its metadata
// fails the build instead of quietly dropping out of search.

export interface RenderedPage {
  readonly route: string;
  readonly html: string;
}

const SHOWN = 10;
const TITLE = /<title>[^<]*[^<\s][^<]*<\/title>/;
const DESCRIPTION = /<meta name="description" content="[^"]*[^"\s][^"]*"/;
const CANONICAL = /<link rel="canonical" href="https?:\/\/[^"]+"/;
const NOINDEX = /<meta name="robots" content="[^"]*noindex/;

function missing(html: string): string[] {
  const gaps: string[] = [];
  if (!TITLE.test(html)) gaps.push('title');
  if (!DESCRIPTION.test(html)) gaps.push('description');
  if (!CANONICAL.test(html) && !NOINDEX.test(html)) gaps.push('canonical or noindex');
  return gaps;
}

export function assertSeo(pages: readonly RenderedPage[]): void {
  if (pages.length === 0) throw new Error('[seo check] no page was prerendered');
  const failed = pages.flatMap((p) => {
    const gaps = missing(p.html);
    return gaps.length > 0 ? [`  ${p.route}: ${gaps.join(', ')}`] : [];
  });
  if (failed.length === 0) return;
  const lines = failed.slice(0, SHOWN);
  if (failed.length > SHOWN) lines.push(`  …and ${String(failed.length - SHOWN)} more`);
  const count = failed.length === 1 ? '1 page is' : `${String(failed.length)} pages are`;
  throw new Error(`[seo check] ${count} missing search tags:\n${lines.join('\n')}`);
}

/** Pages that must stay out of search, and locked text no page may carry (from the content build). */
export interface SeoGuard {
  readonly noindex: readonly string[];
  readonly secrets: readonly string[];
}

const decode = (html: string) =>
  html
    .replaceAll('&#x27;', "'")
    .replaceAll('&#39;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');

/**
 * The spec's built-site checks, on the same prerendered HTML: every locked lesson and session, the
 * demo course and the app screens carry noindex, and no page carries a locked lesson's summary.
 * A guarded path with no prerendered page fails too, so a path that stops matching cannot turn
 * this check into one that passes on nothing.
 */
export function assertGuarded(pages: readonly RenderedPage[], guard: SeoGuard): void {
  const byRoute = new Map(pages.map((p) => [p.route, p.html]));
  const failed: string[] = [];
  for (const route of guard.noindex) {
    const html = byRoute.get(route);
    if (html === undefined) failed.push(`  ${route}: not prerendered`);
    else if (!NOINDEX.test(html)) failed.push(`  ${route}: must be noindex`);
  }
  for (const p of pages) {
    const text = decode(p.html);
    if (guard.secrets.some((s) => text.includes(s)))
      failed.push(`  ${p.route}: carries premium text`);
  }
  if (failed.length === 0) return;
  const lines = failed.slice(0, SHOWN);
  if (failed.length > SHOWN) lines.push(`  …and ${String(failed.length - SHOWN)} more`);
  throw new Error(`[seo check] the private side would show:\n${lines.join('\n')}`);
}
