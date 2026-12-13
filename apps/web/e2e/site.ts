// What the browser tests share: the site's own list of public pages, read from the sitemap the
// build wrote (public/sitemap.xml, by `npm run content`), so a new page is tested without
// anyone adding it here.
import { readFileSync } from 'node:fs';

// A fixed file of this repository's build, not outside input.
// eslint-disable-next-line security/detect-non-literal-fs-filename
const xml = readFileSync(new URL('../public/sitemap.xml', import.meta.url), 'utf8');

/** Every page the sitemap lists, as a path on whatever host the tests run against. */
export const SITEMAP_PATHS = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
  (m) => new URL(m[1] ?? '/').pathname,
);

/** A free lesson: a path four segments deep, /courses/<book>/<chapter>/<lesson>. */
export function isLesson(path: string): boolean {
  return path.split('/').filter(Boolean).length === 4;
}

/** Pages outside the sitemap that guests can still open: signed-in screens show a prompt. */
export const UNLISTED_PAGES = ['/account', '/review', '/challenge'];
