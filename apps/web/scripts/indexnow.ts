// After each production deploy, tell IndexNow (shared by Bing, Yandex, Seznam and others) which
// URLs the site has, so changed pages are recrawled soon (docs/superpowers/specs/
// 2026-12-12-seo-leo-design.md). The key is the GitHub variable INDEXNOW_KEY, public by
// IndexNow's design: scripts/build-content.ts serves it as public/<key>.txt, and this script
// sends the sitemap's URLs with it. An IndexNow outage never fails a deploy: it warns and exits 0.
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PRODUCTION_HOST } from '../lib/site';

const ENDPOINT = 'https://api.indexnow.org/indexnow';
/** IndexNow's own rule for a key, which also keeps it from naming a path outside public/. */
const KEY = /^[A-Za-z0-9-]{8,128}$/;

/** The key's file name, or a throw naming INDEXNOW_KEY when the key is not one IndexNow takes. */
export function indexNowKeyFile(key: string): string {
  if (!KEY.test(key)) {
    throw new Error('INDEXNOW_KEY must be 8 to 128 letters, digits or dashes');
  }
  return `${key}.txt`;
}

/**
 * What the content build does with INDEXNOW_KEY: nothing when unset, the key file for a good key,
 * and only a warning for a bad one. A typo in a variable must not stop a production deploy; the
 * site simply goes without IndexNow until it is fixed (sendIndexNow sends nothing either).
 */
export function keyFileToWrite(key: string | undefined): { file?: string; warning?: string } {
  if (!key) return {};
  try {
    return { file: indexNowKeyFile(key) };
  } catch (error) {
    return { warning: `::warning::${(error as Error).message}; no key file written` };
  }
}

export function indexNowRequest(
  origin: string,
  key: string,
  urls: readonly string[],
): { url: string; body: string } {
  return {
    url: ENDPOINT,
    body: JSON.stringify({
      host: new URL(origin).host,
      key,
      keyLocation: `${origin}/${indexNowKeyFile(key)}`,
      urlList: urls,
    }),
  };
}

const unescape = (s: string) =>
  s
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&');

export function sitemapUrls(xml: string): string[] {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => unescape(m[1] as string));
}

export type Post = (url: string, body: string) => Promise<{ status: number }>;

/** What the deploy log says. Every failure is a warning: the deploy has already succeeded. */
export async function sendIndexNow(input: {
  readonly origin: string;
  readonly key?: string;
  readonly sitemap: string;
  readonly post: Post;
}): Promise<string> {
  if (!input.key) return 'indexnow: no INDEXNOW_KEY, nothing sent';
  const urls = sitemapUrls(input.sitemap);
  let request: { url: string; body: string };
  try {
    request = indexNowRequest(input.origin, input.key, urls);
  } catch (error) {
    return `::warning::${(error as Error).message}; nothing sent`;
  }
  try {
    const { status } = await input.post(request.url, request.body);
    return status >= 200 && status < 300
      ? `indexnow: ${String(urls.length)} URL(s) sent (${String(status)})`
      : `::warning::indexnow answered ${String(status)}; the deploy stands`;
  } catch (error) {
    return `::warning::indexnow could not be reached (${(error as Error).message}); the deploy stands`;
  }
}

/* v8 ignore start -- the command line: reads the built sitemap and posts it, tested above. */
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const web = join(dirname(fileURLToPath(import.meta.url)), '..');
  const message = await sendIndexNow({
    origin: `https://${PRODUCTION_HOST}`,
    key: process.env.INDEXNOW_KEY,
    sitemap: await readFile(join(web, 'public/sitemap.xml'), 'utf8'),
    post: async (url, body) => {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=utf-8' },
        body,
        signal: AbortSignal.timeout(20_000),
      });
      return { status: response.status };
    },
  });
  console.log(message);
}
/* v8 ignore stop */
