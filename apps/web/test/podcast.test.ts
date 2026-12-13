import { describe, expect, it } from 'vitest';
import type { PodcastAccessInterface, PodcastCheck } from '@arcadia/application';
import type { Entitlement } from '@arcadia/domain';
import { ActionTokenSigner } from '@arcadia/platform';
import {
  ActionPodcastTokens,
  episodeTarget,
  feedOrigin,
  feedResponse,
  podcastLinks,
  type PodcastFile,
} from '../lib/podcast';
import { appLinks } from '../lib/podcast-apps';

const PRO: Entitlement = { plan: 'founding_lifetime', activeThrough: null };
const FILE: PodcastFile = {
  contract: 'arcadia.podcast/v1',
  books: [
    {
      slug: 'bk',
      title: 'Book',
      etag: 'abc123',
      template:
        '<rss><link>@@ORIGIN@@/courses/bk</link><url>@@ORIGIN@@/api/podcast/bk/@@TOKEN@@/one/a.m4a</url></rss>',
      lessons: ['bk/one/a'],
    },
  ],
};

const fake = (answer: PodcastCheck, pro = true) => {
  const asked: string[] = [];
  const access: PodcastAccessInterface = {
    check: (token) => {
      asked.push(token);
      return Promise.resolve(answer);
    },
    link: (userId) => Promise.resolve({ pro, token: pro ? `tok-${userId}` : null }),
    reset: () => Promise.resolve(),
  };
  return { access, asked };
};
const OK: PodcastCheck = { status: 'ok', userId: 'u1', entitlement: PRO };

describe('ActionPodcastTokens', () => {
  it('reads back what it issued, and issues the same link every time', async () => {
    const tokens = new ActionPodcastTokens('s'.repeat(32), () => 1_800_000_000);
    const a = await tokens.issue('u1', 3);
    expect(await tokens.issue('u1', 3)).toBe(a);
    expect(await tokens.read(a)).toEqual({ userId: 'u1', version: 3 });
  });

  it('reads nothing from junk or from another action’s token', async () => {
    const tokens = new ActionPodcastTokens('s'.repeat(32), () => 1_800_000_000);
    expect(await tokens.read('junk')).toBeNull();
    const other = await new ActionTokenSigner('s'.repeat(32), () => 1_800_000_000).issue(
      'unsubscribe',
      { ttlSeconds: 60, payload: { sub: 'u1' } },
    );
    expect(await tokens.read(other)).toBeNull();
  });
});

describe('feedResponse', () => {
  it('answers 404 for a path without .xml or an unknown course, without checking the token', async () => {
    const { access, asked } = fake(OK);
    expect((await feedResponse('bk', 'tok', 'https://x.test', access, FILE, null)).status).toBe(
      404,
    );
    expect(
      (await feedResponse('nope', 'tok.xml', 'https://x.test', access, FILE, null)).status,
    ).toBe(404);
    expect(asked).toEqual([]);
  });

  it('answers 404 for a token it cannot read and 403 for a link that no longer works', async () => {
    expect(
      (
        await feedResponse(
          'bk',
          't.xml',
          'https://x.test',
          fake({ status: 'not_found' }).access,
          FILE,
          null,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await feedResponse(
          'bk',
          't.xml',
          'https://x.test',
          fake({ status: 'forbidden' }).access,
          FILE,
          null,
        )
      ).status,
    ).toBe(403);
  });

  it('serves the feed with the token and the site filled in, never cached, never indexed', async () => {
    const { access, asked } = fake(OK);
    const res = await feedResponse('bk', 'tok.xml', 'https://x.test', access, FILE, null);
    expect(asked).toEqual(['tok']);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(
      '<rss><link>https://x.test/courses/bk</link><url>https://x.test/api/podcast/bk/tok/one/a.m4a</url></rss>',
    );
    expect(res.headers.get('content-type')).toBe('application/rss+xml; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(res.headers.get('x-robots-tag')).toBe('noindex');
    expect(res.headers.get('etag')).toBe('"abc123"');
  });

  it('answers 304 to an app that has this version, but only after the checks', async () => {
    expect(
      (await feedResponse('bk', 't.xml', 'https://x.test', fake(OK).access, FILE, '"abc123"'))
        .status,
    ).toBe(304);
    expect(
      (
        await feedResponse(
          'bk',
          't.xml',
          'https://x.test',
          fake({ status: 'forbidden' }).access,
          FILE,
          '"abc123"',
        )
      ).status,
    ).toBe(403);
  });
});

describe('conditional GET', () => {
  const status = async (ifNoneMatch: string | null) =>
    (await feedResponse('bk', 't.xml', 'https://x.test', fake(OK).access, FILE, ifNoneMatch))
      .status;

  it('matches the tag Cloudflare weakened when it compressed the feed', async () => {
    expect(await status('W/"abc123"')).toBe(304);
  });

  it('matches the tag anywhere in a list, and * for any version', async () => {
    expect(await status('"old", W/"abc123"')).toBe(304);
    expect(await status('*')).toBe(304);
  });

  it('sends the feed for any other tag, or none', async () => {
    expect(await status('"old"')).toBe(200);
    expect(await status('W/"abc1234"')).toBe(200);
    expect(await status('abc123')).toBe(200);
    expect(await status('')).toBe(200);
    expect(await status(null)).toBe(200);
  });
});

describe('feedOrigin', () => {
  it('always gives feeds an https address, so a token never travels in the clear', () => {
    expect(feedOrigin('http://learn.example/api/podcast')).toBe('https://learn.example');
    expect(feedOrigin('https://learn.example/api/podcast')).toBe('https://learn.example');
  });

  it('keeps http for local development', () => {
    expect(feedOrigin('http://localhost:8787/api/podcast')).toBe('http://localhost:8787');
    expect(feedOrigin('http://127.0.0.1:8787/x')).toBe('http://127.0.0.1:8787');
  });
});

describe('episodeTarget', () => {
  it('finds only this course’s narrated lessons, and only for a working link', async () => {
    expect(await episodeTarget('bk', 't', 'one', 'a', fake(OK).access, FILE)).toEqual({
      status: 404,
    });
    expect(await episodeTarget('bk', 't', 'one', 'zz.m4a', fake(OK).access, FILE)).toEqual({
      status: 404,
    });
    expect(await episodeTarget('other', 't', 'one', 'a.m4a', fake(OK).access, FILE)).toEqual({
      status: 404,
    });
    expect(
      await episodeTarget('bk', 't', 'one', 'a.m4a', fake({ status: 'not_found' }).access, FILE),
    ).toEqual({ status: 404 });
    expect(
      await episodeTarget('bk', 't', 'one', 'a.m4a', fake({ status: 'forbidden' }).access, FILE),
    ).toEqual({ status: 403 });
    expect(await episodeTarget('bk', 't', 'one', 'a.m4a', fake(OK).access, FILE)).toEqual({
      status: 'ok',
      lessonId: 'bk/one/a',
      entitlement: PRO,
    });
  });
});

describe('podcastLinks and appLinks', () => {
  it('gives a Pro member one feed per course, and anyone else none', async () => {
    expect(await podcastLinks('u1', 'https://x.test', fake(OK).access, FILE)).toEqual({
      pro: true,
      feeds: [{ book: 'bk', title: 'Book', url: 'https://x.test/api/podcast/bk/tok-u1.xml' }],
    });
    expect(await podcastLinks('u1', 'https://x.test', fake(OK, false).access, FILE)).toEqual({
      pro: false,
      feeds: [],
    });
  });

  it('builds Apple Podcasts and Overcast links to a feed', () => {
    expect(appLinks('https://x.test/api/podcast/bk/t.xml')).toEqual({
      apple: 'podcast://x.test/api/podcast/bk/t.xml',
      overcast:
        'overcast://x-callback-url/add?url=https%3A%2F%2Fx.test%2Fapi%2Fpodcast%2Fbk%2Ft.xml',
    });
  });
});
