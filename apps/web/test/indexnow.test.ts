// After a production deploy, the sitemap's URLs go to IndexNow (Bing, Yandex and others share
// it) so changed pages are recrawled soon (SEO spec). An IndexNow outage never fails a deploy,
// and the key, a GitHub variable, never becomes a path outside public/.
import { describe, expect, it } from 'vitest';
import {
  indexNowKeyFile,
  indexNowRequest,
  keyFileToWrite,
  sendIndexNow,
  sitemapUrls,
} from '../scripts/indexnow';

const SITEMAP = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>https://learn.example/</loc></url>
<url><loc>https://learn.example/courses/a&amp;b</loc><lastmod>2026-12-12</lastmod></url>
</urlset>
`;
const KEY = '0123456789abcdef0123456789abcdef';

describe('indexNowRequest', () => {
  it('posts the host, key, key location and URLs to IndexNow', () => {
    expect(
      indexNowRequest('https://learn.example', 'k1234567', ['https://learn.example/']),
    ).toEqual({
      url: 'https://api.indexnow.org/indexnow',
      body: JSON.stringify({
        host: 'learn.example',
        key: 'k1234567',
        keyLocation: 'https://learn.example/k1234567.txt',
        urlList: ['https://learn.example/'],
      }),
    });
  });
});

describe('sitemapUrls', () => {
  it('reads every loc, unescaped', () => {
    expect(sitemapUrls(SITEMAP)).toEqual([
      'https://learn.example/',
      'https://learn.example/courses/a&b',
    ]);
  });
});

describe('indexNowKeyFile', () => {
  it('names the key file after a key of 8 to 128 letters, digits and dashes', () => {
    expect(indexNowKeyFile(KEY)).toBe(`${KEY}.txt`);
  });

  it('refuses a key that could leave public/ or is too short', () => {
    for (const bad of ['../../etc/passwd', 'a/b', 'short', 'x'.repeat(129), 'key with space']) {
      expect(() => indexNowKeyFile(bad), bad).toThrow('INDEXNOW_KEY');
    }
  });
});

describe('sendIndexNow', () => {
  const posted: { url: string; body: string }[] = [];
  const post = (status: number) => async (url: string, body: string) => {
    posted.push({ url, body });
    return Promise.resolve({ status });
  };

  it('sends nothing without a key', async () => {
    expect(
      await sendIndexNow({ origin: 'https://learn.example', sitemap: SITEMAP, post: post(200) }),
    ).toBe('indexnow: no INDEXNOW_KEY, nothing sent');
    expect(posted).toEqual([]);
  });

  it('sends every sitemap URL and reports the count', async () => {
    const message = await sendIndexNow({
      origin: 'https://learn.example',
      key: KEY,
      sitemap: SITEMAP,
      post: post(202),
    });
    expect(message).toBe('indexnow: 2 URL(s) sent (202)');
    expect(JSON.parse(posted.at(-1)?.body ?? '{}')).toMatchObject({
      key: KEY,
      host: 'learn.example',
    });
  });

  it('warns, never fails, when IndexNow refuses or cannot be reached', async () => {
    expect(
      await sendIndexNow({
        origin: 'https://learn.example',
        key: KEY,
        sitemap: SITEMAP,
        post: post(500),
      }),
    ).toBe('::warning::indexnow answered 500; the deploy stands');
    const down = () => Promise.reject(new Error('connect ECONNREFUSED'));
    expect(
      await sendIndexNow({
        origin: 'https://learn.example',
        key: KEY,
        sitemap: SITEMAP,
        post: down,
      }),
    ).toBe('::warning::indexnow could not be reached (connect ECONNREFUSED); the deploy stands');
  });

  it('warns about a bad key instead of sending it', async () => {
    expect(
      await sendIndexNow({
        origin: 'https://learn.example',
        key: 'a/b',
        sitemap: SITEMAP,
        post: post(200),
      }),
    ).toMatch(/^::warning::.*INDEXNOW_KEY/);
  });
});

describe('keyFileToWrite', () => {
  it('writes nothing without a key, and the key file for a good one', () => {
    expect(keyFileToWrite(undefined)).toEqual({});
    expect(keyFileToWrite('')).toEqual({});
    expect(keyFileToWrite(KEY)).toEqual({ file: `${KEY}.txt` });
  });

  it('warns and writes nothing for a bad key, so the deploy goes on', () => {
    expect(keyFileToWrite('../x')).toEqual({
      warning:
        '::warning::INDEXNOW_KEY must be 8 to 128 letters, digits or dashes; no key file written',
    });
  });
});
